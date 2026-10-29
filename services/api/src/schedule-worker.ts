import type { QueuedJob, ScheduleJobStore } from '@kairos/db';
import type { SolveAccepted, SolveResult } from '@kairos/contracts';
import { PLANS } from './entitlements.js';

/**
 * #360's job worker: takes `queued` schedule jobs off `schedule_job` one at a time, hands each to
 * the solver (SSD §6.5: `POST /solve`, then `GET /solve/{job_id}`), and writes the outcome. The
 * API's `POST /v1/schedule-jobs` only queues, so no request waits on a solve (NFR-4).
 *
 * One worker per API process, like `sync-loop.ts`'s sweep; `claimNextQueued` is conditional on
 * the row still being `queued`, so a second instance would skip a job rather than run it twice.
 */

/** A `running` job older than this was left by a restart: a solve takes seconds (NFR-4). */
export const STALE_RUNNING_MS = 5 * 60_000;
/** Longer than the solver's own time budget and its retry, so only a hung call is cut off. */
const SOLVER_TIMEOUT_MS = 120_000;

export const INTERRUPTED_ERROR =
  'The job was interrupted before the solver answered. Submit it again.';
export const SOLVER_UNREACHABLE_ERROR = 'The solver could not be reached. Submit the job again.';

/** #724: a job without the priority queue goes ahead of the ones that have it once it has waited
 * this long, so it is never starved. One optimised solve takes about 40 s (#723). */
export const MAX_FREE_WAIT_MS = 2 * 60_000;

/**
 * #724, SSD §9.2: the next job to claim from `queued` (oldest first). A job whose creator's plan
 * has `priority_queue` goes first, and so does any job past `MAX_FREE_WAIT_MS`; among those, and
 * otherwise, first come, first served.
 */
export function nextJob(queued: QueuedJob[], now: number): QueuedJob {
  const first = (job: QueuedJob) =>
    job.plans.some((plan) => PLANS[plan].features.priority_queue) ||
    now - Date.parse(job.created_at) > MAX_FREE_WAIT_MS;
  return queued.find(first) ?? queued[0]!;
}

async function solveWith(solverUrl: string, spec: Record<string, unknown>): Promise<SolveResult> {
  const accepted = await fetch(new URL('/solve', solverUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(spec),
    signal: AbortSignal.timeout(SOLVER_TIMEOUT_MS),
  });
  if (!accepted.ok) throw new Error(`solver POST /solve answered ${accepted.status}`);
  const { job_id } = (await accepted.json()) as SolveAccepted;
  const result = await fetch(new URL(`/solve/${encodeURIComponent(job_id)}`, solverUrl), {
    signal: AbortSignal.timeout(SOLVER_TIMEOUT_MS),
  });
  if (!result.ok) throw new Error(`solver GET /solve/${job_id} answered ${result.status}`);
  return (await result.json()) as SolveResult;
}

/** Runs one job end to end. Never throws for a solver failure: the job is marked `failed`. */
async function runJob(
  store: ScheduleJobStore,
  solverUrl: string,
  job: { id: string; spec: Record<string, unknown> },
  onError: (error: unknown) => void,
): Promise<void> {
  let result: SolveResult;
  try {
    result = await solveWith(solverUrl, job.spec);
  } catch (error) {
    onError(error);
    await store.finishJob(job.id, {
      status: 'failed',
      solver_version: null,
      error: SOLVER_UNREACHABLE_ERROR,
      solutions: [],
    });
    return;
  }
  // The solver answers synchronously today, so its result is terminal; anything else would be a
  // solver that has gone asynchronous, which this worker would need to poll instead.
  const status =
    result.status === 'succeeded' || result.status === 'infeasible' ? result.status : 'failed';
  await store.finishJob(job.id, {
    status,
    solver_version: result.solver_version,
    error: status === 'succeeded' ? null : (result.error ?? 'The solver gave no reason.'),
    solutions: status === 'succeeded' ? result.solutions : [],
  });
}

/**
 * One pass: fail what a restart left `running`, then run every queued job, in `nextJob`'s order. A
 * failure to read or write the store propagates; a solver failure fails only its job.
 */
export async function runQueuedScheduleJobs(
  store: ScheduleJobStore,
  solverUrl: string,
  onError: (error: unknown) => void = () => {},
  now: () => number = Date.now,
): Promise<void> {
  const stale = new Date(now() - STALE_RUNNING_MS).toISOString();
  await store.failStaleRunning(stale, INTERRUPTED_ERROR);
  const next = (queued: QueuedJob[]) => nextJob(queued, now());
  for (let job = await store.claimNextQueued(next); job; job = await store.claimNextQueued(next)) {
    await runJob(store, solverUrl, job, onError);
  }
}

export interface ScheduleWorkerOptions {
  store: ScheduleJobStore;
  solverUrl: string;
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

export interface ScheduleWorker {
  /** Runs a pass now: a job was just queued. */
  wake(): void;
  stop(): void;
}

/**
 * Runs a pass when woken and every `intervalMs` (30 s by default), for a job queued while this
 * process was down. Polling every 2 s was most of Supabase's gateway traffic when idle (#807).
 * A wake or tick during a pass runs one more pass after it, so a job queued meanwhile isn't left.
 */
export function startScheduleWorker(options: ScheduleWorkerOptions): ScheduleWorker {
  let busy = false;
  let again = false;
  const pass = (): void => {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    runQueuedScheduleJobs(options.store, options.solverUrl, options.onError)
      .catch((error: unknown) => options.onError?.(error))
      .finally(() => {
        busy = false;
        if (again) {
          again = false;
          pass();
        }
      });
  };
  const timer = setInterval(pass, options.intervalMs ?? 30_000);
  return { wake: pass, stop: () => clearInterval(timer) };
}
