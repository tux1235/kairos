import type { ScheduleJobStore } from '@kairos/db';
import type { SolveAccepted, SolveResult } from '@kairos/contracts';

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
 * One pass: fail what a restart left `running`, then run every queued job, oldest first. A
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
  for (let job = await store.claimNextQueued(); job; job = await store.claimNextQueued()) {
    await runJob(store, solverUrl, job, onError);
  }
}

export interface ScheduleWorkerOptions {
  store: ScheduleJobStore;
  solverUrl: string;
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

/** Polls every `intervalMs` (2 s by default); a pass still running skips the next tick. */
export function startScheduleWorker(options: ScheduleWorkerOptions): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    runQueuedScheduleJobs(options.store, options.solverUrl, options.onError)
      .catch((error: unknown) => options.onError?.(error))
      .finally(() => {
        busy = false;
      });
  }, options.intervalMs ?? 2_000);
  return () => clearInterval(timer);
}
