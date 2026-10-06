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

/** What the coordinator called the schedule, its sessions and its rooms, by the request's keys
 * (`published_schedule.names`, `0017`, #456). People's names are never part of it. */
export interface ScheduleNames {
  name: string;
  sessions: Record<string, string>;
  rooms: Record<string, string>;
}

/** One version of a job's published schedule, as its owner sees it. */
export interface PublishedSchedule {
  id: string;
  job_id: string;
  /** The rank of the solution published, among the job's. */
  rank: number;
  version: number;
  ics_feed_token: string;
  /** #503: what this version called the schedule (`names.name`, the feed's `X-WR-CALNAME`), or
   * `null` when it was left blank and the feed reads "Kairos schedule". */
  name: string | null;
  published_at: string;
  /** Set once the feed is withdrawn; the version is then no longer served. */
  revoked_at: string | null;
}

/** What a feed serves: one version, with the assignments of the solution it published. */
export interface PublishedFeed {
  job_id: string;
  version: number;
  published_at: string;
  names: ScheduleNames;
  assignments: unknown[];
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

  /** #456: the job's solution at `rank` as the job's next version, behind the job's live token or
   * a new one. `undefined` for no such job of the caller's, or no such rank. */
  publishSolution(
    jobId: string,
    rank: number,
    names: ScheduleNames,
  ): Promise<PublishedSchedule | undefined>;
  /** Every version of the job's published schedule, newest first. */
  listPublished(jobId: string): Promise<PublishedSchedule[]>;
  /** #503: each of the caller's live feeds, as its newest version, most recently published
   * first. */
  listLiveFeeds(): Promise<PublishedSchedule[]>;
  /** Withdraws the job's live feed. Returns how many versions it withdrew. */
  revokeFeed(jobId: string): Promise<number>;
  /** The feed behind a live token: its newest version, or `version`. Read signed out. */
  readFeed(token: string, version?: number): Promise<PublishedFeed | undefined>;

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

function publishedOf(
  row: Omit<PublishedSchedule, 'name'> & { names: ScheduleNames },
): PublishedSchedule {
  const { id, job_id, rank, version, ics_feed_token, published_at, revoked_at } = row;
  const name = row.names.name.trim() === '' ? null : row.names.name;
  return { id, job_id, rank, version, ics_feed_token, name, published_at, revoked_at };
}

/** The newest version of each job among `versions` (given newest first, so a tie on
 * `published_at` keeps that order), most recently published first. */
function newestPerJob(versions: PublishedSchedule[]): PublishedSchedule[] {
  const newest = new Map<string, PublishedSchedule>();
  for (const version of versions) {
    const kept = newest.get(version.job_id);
    if (kept === undefined || version.version > kept.version) newest.set(version.job_id, version);
  }
  return [...newest.values()].sort((a, b) => b.published_at.localeCompare(a.published_at));
}

/** 244 random bits, the same form `0017`'s `publish_schedule` makes. */
function newFeedToken(): string {
  return `${randomUUID()}${randomUUID()}`.replace(/-/g, '');
}

/** PostgREST's answer to `0017`'s `P0002`: no such job of the caller's, or no such rank. */
const NO_SUCH_SOLUTION = 'P0002';

interface PublishedRow {
  id: string;
  job_id: string;
  solution_id: string;
  version: number;
  ics_feed_token: string;
  names: ScheduleNames;
  published_at: string;
  revoked_at: string | null;
}

const PUBLISHED_COLUMNS =
  'id, job_id, solution_id, version, ics_feed_token, names, published_at, revoked_at';

/** The dev-mode counterpart (no Supabase configured): every job in one process-local list. */
export function createInMemoryScheduleJobStore(): ScheduleJobStore {
  const jobs: (ScheduleJob & { spec: Record<string, unknown> })[] = [];
  const solutions = new Map<string, ScheduleSolution[]>();
  const published: (Omit<PublishedSchedule, 'name'> & { names: ScheduleNames })[] = [];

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

    async publishSolution(jobId, rank, names) {
      if (!solutions.get(jobId)?.some((solution) => solution.rank === rank)) return undefined;
      const versions = published.filter((row) => row.job_id === jobId);
      const live = versions.findLast((row) => row.revoked_at === null);
      const row = {
        id: randomUUID(),
        job_id: jobId,
        rank,
        version: versions.length + 1,
        ics_feed_token: live?.ics_feed_token ?? newFeedToken(),
        published_at: new Date().toISOString(),
        revoked_at: null,
        names,
      };
      published.push(row);
      return publishedOf(row);
    },

    async listPublished(jobId) {
      return published
        .filter((row) => row.job_id === jobId)
        .reverse()
        .map(publishedOf);
    },

    async listLiveFeeds() {
      const live = published.filter((row) => row.revoked_at === null).reverse();
      return newestPerJob(live.map(publishedOf));
    },

    async revokeFeed(jobId) {
      const live = published.filter((row) => row.job_id === jobId && row.revoked_at === null);
      const now = new Date().toISOString();
      for (const row of live) row.revoked_at = now;
      return live.length;
    },

    async readFeed(token, version) {
      const row = published.findLast(
        (candidate) =>
          candidate.ics_feed_token === token &&
          candidate.revoked_at === null &&
          (version === undefined || candidate.version === version),
      );
      if (row === undefined) return undefined;
      const solution = solutions.get(row.job_id)?.find((each) => each.rank === row.rank);
      const { job_id, published_at, names } = row;
      return {
        job_id,
        version: row.version,
        published_at,
        names,
        assignments: solution!.assignments,
      };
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

    async publishSolution(jobId, rank, names) {
      const { data, error } = await client.rpc('publish_schedule', {
        target_job: jobId,
        target_rank: rank,
        schedule_names: names,
      });
      if (error?.code === NO_SUCH_SOLUTION) return undefined;
      if (error) throw new Error(error.message);
      return publishedOf({ ...(data as PublishedRow), rank });
    },

    async listPublished(jobId) {
      const { data: rows, error } = await client
        .from('published_schedule')
        .select(PUBLISHED_COLUMNS)
        .eq('job_id', jobId)
        .order('version', { ascending: false });
      if (error) throw new Error(error.message);
      const { data: ranks, error: ranksError } = await client
        .from('schedule_solution')
        .select('id, rank')
        .eq('job_id', jobId);
      if (ranksError) throw new Error(ranksError.message);
      const rankOf = new Map(
        ((ranks ?? []) as { id: string; rank: number }[]).map((each) => [each.id, each.rank]),
      );
      return ((rows ?? []) as PublishedRow[]).map(({ solution_id, ...row }) =>
        publishedOf({ ...row, rank: rankOf.get(solution_id)! }),
      );
    },

    async listLiveFeeds() {
      const { data: rows, error } = await client
        .from('published_schedule')
        .select(PUBLISHED_COLUMNS)
        .is('revoked_at', null)
        .order('published_at', { ascending: false });
      if (error) throw new Error(error.message);
      const live = (rows ?? []) as PublishedRow[];
      if (live.length === 0) return [];
      const { data: ranks, error: ranksError } = await client
        .from('schedule_solution')
        .select('id, rank')
        .in('id', [...new Set(live.map((row) => row.solution_id))]);
      if (ranksError) throw new Error(ranksError.message);
      const rankOf = new Map(
        ((ranks ?? []) as { id: string; rank: number }[]).map((each) => [each.id, each.rank]),
      );
      return newestPerJob(
        live.map(({ solution_id, ...row }) =>
          publishedOf({ ...row, rank: rankOf.get(solution_id)! }),
        ),
      );
    },

    async revokeFeed(jobId) {
      const { data, error } = await client.rpc('revoke_schedule_feed', { target_job: jobId });
      if (error) throw new Error(error.message);
      return data as number;
    },

    async readFeed(token, version) {
      const { data, error } = await client.rpc('published_feed', {
        feed_token: token,
        feed_version: version ?? null,
      });
      if (error) throw new Error(error.message);
      return ((data ?? []) as PublishedFeed[])[0];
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
