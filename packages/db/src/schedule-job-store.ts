import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

/**
 * Mirrors `schedule_job` and `schedule_solution` (`0013_schedule_job.sql`, #360).
 *
 * `spec` and a solution's `assignments`/`explanation` are the solver contract's own shapes
 * (`SolveRequest`, `Solution`). This package does not depend on `@kairos/contracts`, so they are
 * carried as JSON here and typed where they are used (`services/api`).
 */
export type ScheduleJobStatus = 'queued' | 'running' | 'succeeded' | 'infeasible' | 'failed';

export interface ScheduleJob {
  id: string;
  status: ScheduleJobStatus;
  solver_version: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface ScheduleSolution {
  rank: number;
  score: number;
  assignments: unknown[];
  explanation: object;
}

export interface ScheduleJobDetail extends ScheduleJob {
  spec: Record<string, unknown>;
  /** Ranked, best first. Empty until the job has `succeeded`. */
  solutions: ScheduleSolution[];
}

/** What the worker writes when the solver has answered, or could not be reached. */
export interface ScheduleJobOutcome {
  status: 'succeeded' | 'infeasible' | 'failed';
  solver_version: string | null;
  error: string | null;
  solutions: ScheduleSolution[];
}

/**
 * A caller-scoped store (`createJob`, `listJobs`, `getJob`: RLS limits them to the caller's own
 * jobs) and the worker's service-role one (`claimNextQueued`, `finishJob`, `failStaleRunning`)
 * share one interface, the way `ConnectionStore` does: which rows a call sees is decided by the
 * token the store was made with, not by this file.
 */
export interface ScheduleJobStore {
  createJob(spec: Record<string, unknown>): Promise<ScheduleJob>;
  /** Newest first, without `spec` or solutions. */
  listJobs(): Promise<ScheduleJob[]>;
  /** `undefined` for no such job and for someone else's (RLS makes them one case). */
  getJob(id: string): Promise<ScheduleJobDetail | undefined>;

  /** Moves the oldest `queued` job to `running`. `undefined` when none is queued, or when
   * another worker claimed it first. */
  claimNextQueued(): Promise<{ id: string; spec: Record<string, unknown> } | undefined>;
  /** Writes the solutions, then the job's terminal status, in that order. */
  finishJob(id: string, outcome: ScheduleJobOutcome): Promise<void>;
  /** Fails every job `running` since before `startedBefore` — one a restart left behind.
   * Returns how many. */
  failStaleRunning(startedBefore: string, error: string): Promise<number>;
}

const JOB_COLUMNS = 'id, status, solver_version, error, created_at, started_at, finished_at';

// Rows are copied field by field, so a caller never gets a column it did not ask for.
function jobOf(row: ScheduleJob): ScheduleJob {
  const { id, status, solver_version, error, created_at, started_at, finished_at } = row;
  return { id, status, solver_version, error, created_at, started_at, finished_at };
}

function solutionOf(row: ScheduleSolution): ScheduleSolution {
  const { rank, score, assignments, explanation } = row;
  return { rank, score, assignments, explanation };
}

/** The dev-mode counterpart (no Supabase configured): every job in one process-local list. */
export function createInMemoryScheduleJobStore(): ScheduleJobStore {
  const jobs: (ScheduleJob & { spec: Record<string, unknown> })[] = [];
  const solutions = new Map<string, ScheduleSolution[]>();

  return {
    async createJob(spec) {
      const job = {
        id: randomUUID(),
        status: 'queued' as const,
        spec,
        solver_version: null,
        error: null,
        created_at: new Date().toISOString(),
        started_at: null,
        finished_at: null,
      };
      jobs.push(job);
      return jobOf(job);
    },

    async listJobs() {
      return [...jobs].reverse().map(jobOf);
    },

    async getJob(id) {
      const job = jobs.find((candidate) => candidate.id === id);
      if (job === undefined) return undefined;
      return { ...jobOf(job), spec: job.spec, solutions: solutions.get(id) ?? [] };
    },

    async claimNextQueued() {
      const job = jobs.find((candidate) => candidate.status === 'queued');
      if (job === undefined) return undefined;
      job.status = 'running';
      job.started_at = new Date().toISOString();
      return { id: job.id, spec: job.spec };
    },

    async finishJob(id, outcome) {
      const job = jobs.find((candidate) => candidate.id === id);
      if (job === undefined) return;
      solutions.set(
        id,
        [...outcome.solutions].sort((a, b) => a.rank - b.rank),
      );
      job.status = outcome.status;
      job.solver_version = outcome.solver_version;
      job.error = outcome.error;
      job.finished_at = new Date().toISOString();
    },

    async failStaleRunning(startedBefore, error) {
      const stale = jobs.filter(
        (job) =>
          job.status === 'running' &&
          job.started_at !== null &&
          Date.parse(job.started_at) < Date.parse(startedBefore),
      );
      for (const job of stale) {
        job.status = 'failed';
        job.error = error;
        job.finished_at = new Date().toISOString();
      }
      return stale.length;
    },
  };
}

/**
 * Supabase-backed, scoped to one access token — a user's for the API's routes, the service-role
 * key (passed again as `accessToken`, as `createSupabaseConnectionStore` does) for the worker.
 */
export function createSupabaseScheduleJobStore(
  url: string,
  key: string,
  accessToken: string,
): ScheduleJobStore {
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async createJob(spec) {
      // `created_by` and `status` are the columns' defaults (`auth.uid()`, `queued`).
      const { data, error } = await client
        .from('schedule_job')
        .insert({ spec })
        .select(JOB_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return jobOf(data as ScheduleJob);
    },

    async listJobs() {
      const { data, error } = await client
        .from('schedule_job')
        .select(JOB_COLUMNS)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data ?? []) as ScheduleJob[]).map(jobOf);
    },

    async getJob(id) {
      const { data: job, error } = await client
        .from('schedule_job')
        .select(`${JOB_COLUMNS}, spec`)
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!job) return undefined;
      const { data: rows, error: solutionsError } = await client
        .from('schedule_solution')
        .select('rank, score, assignments, explanation')
        .eq('job_id', id)
        .order('rank', { ascending: true });
      if (solutionsError) throw new Error(solutionsError.message);
      return {
        ...jobOf(job as ScheduleJob),
        spec: (job as { spec: Record<string, unknown> }).spec,
        solutions: ((rows ?? []) as ScheduleSolution[]).map(solutionOf),
      };
    },

    async claimNextQueued() {
      const { data: next, error } = await client
        .from('schedule_job')
        .select('id')
        .eq('status', 'queued')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!next) return undefined;
      // Conditional on still being `queued`: of two workers, one update matches and one doesn't.
      const { data: claimed, error: claimError } = await client
        .from('schedule_job')
        .update({ status: 'running', started_at: new Date().toISOString() })
        .eq('id', (next as { id: string }).id)
        .eq('status', 'queued')
        .select('id, spec');
      if (claimError) throw new Error(claimError.message);
      const row = (claimed ?? [])[0] as { id: string; spec: Record<string, unknown> } | undefined;
      return row && { id: row.id, spec: row.spec };
    },

    async finishJob(id, outcome) {
      if (outcome.solutions.length > 0) {
        const { error } = await client
          .from('schedule_solution')
          .insert(outcome.solutions.map((solution) => ({ job_id: id, ...solution })));
        if (error) throw new Error(error.message);
      }
      const { error } = await client
        .from('schedule_job')
        .update({
          status: outcome.status,
          solver_version: outcome.solver_version,
          error: outcome.error,
          finished_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw new Error(error.message);
    },

    async failStaleRunning(startedBefore, error) {
      const { data, error: updateError } = await client
        .from('schedule_job')
        .update({ status: 'failed', error, finished_at: new Date().toISOString() })
        .eq('status', 'running')
        .lt('started_at', startedBefore)
        .select('id');
      if (updateError) throw new Error(updateError.message);
      return (data ?? []).length;
    },
  };
}
