import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Plan } from './subscription-store.js';

/**
 * Mirrors `schedule_job` and `schedule_solution` (`0013_schedule_job.sql`, #360).
 *
 * `spec` and a solution's `assignments`/`explanation` are the solver contract's own shapes
 * (`SolveRequest`, `Solution`). This package does not depend on `@kairos/contracts`, so they are
 * carried as JSON here and typed where they are used (`services/api`).
 */
/** #469: `draft` is a job saved without solving, or edited since its last solve (`0021`). */
export type ScheduleJobStatus =
  'draft' | 'queued' | 'running' | 'succeeded' | 'infeasible' | 'failed';

export interface ScheduleJob {
  id: string;
  status: ScheduleJobStatus;
  /** #469: how many times the job has been queued; its solutions are this revision's. */
  revision: number;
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
  /** The current revision's, ranked, best first. Empty until a solve of it has `succeeded`; an
   * edited `draft` keeps its last solve's until it is solved again. */
  solutions: ScheduleSolution[];
}

/** What the worker writes when the solver has answered, or could not be reached. */
export interface ScheduleJobOutcome {
  status: 'succeeded' | 'infeasible' | 'failed';
  solver_version: string | null;
  error: string | null;
  solutions: ScheduleSolution[];
}

/** #724: a job waiting to be claimed, with the plans in force that cover its creator (their own
 * and their groups', as `0027`'s `my_subscriptions()` reads them). Free has none. */
export interface QueuedJob {
  id: string;
  created_at: string;
  plans: Plan[];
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
  /** `queued` to solve now; with `solve` false, a `draft` (#469). */
  createJob(spec: Record<string, unknown>, solve?: boolean): Promise<ScheduleJob>;
  /** Newest first, without `spec` or solutions. */
  listJobs(): Promise<ScheduleJob[]>;
  /** `undefined` for no such job and for someone else's (RLS makes them one case). */
  getJob(id: string): Promise<ScheduleJobDetail | undefined>;
  /** #469: replaces the job's spec and makes it a `draft`. `'busy'` while it is `queued` or
   * `running`; `undefined` for no such job of the caller's. */
  editJob(id: string, spec: Record<string, unknown>): Promise<ScheduleJob | 'busy' | undefined>;
  /** #469: queues the job again, as its next revision. `'busy'` and `undefined` as `editJob`. */
  solveJob(id: string): Promise<ScheduleJob | 'busy' | undefined>;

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

  /** Moves a `queued` job to `running`: the one `next` picks from the queue (given oldest first),
   * or the oldest. `undefined` when none is queued, or when another worker claimed it first.
   * The queue's plans are read only when `next` has more than one job to pick from (#724). */
  claimNextQueued(
    next?: (queued: QueuedJob[]) => QueuedJob,
  ): Promise<{ id: string; spec: Record<string, unknown> } | undefined>;
  /** Writes the solutions, as the job's current revision, then its terminal status, in that
   * order. */
  finishJob(id: string, outcome: ScheduleJobOutcome): Promise<void>;
  /** Fails every job `running` since before `startedBefore` — one a restart left behind.
   * Returns how many. */
  failStaleRunning(startedBefore: string, error: string): Promise<number>;
}

const JOB_COLUMNS =
  'id, status, revision, solver_version, error, created_at, started_at, finished_at';

// Rows are copied field by field, so a caller never gets a column it did not ask for.
function jobOf(row: ScheduleJob): ScheduleJob {
  const { id, status, revision, solver_version, error, created_at, started_at, finished_at } = row;
  return { id, status, revision, solver_version, error, created_at, started_at, finished_at };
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

/** PostgREST's answer to `0017`'s and `0021`'s `P0002`: no such job of the caller's, or no such
 * rank. */
const NO_SUCH_SOLUTION = 'P0002';
/** `0021`'s answer for a job that is `queued` or `running`. */
const JOB_BEING_SOLVED = '55000';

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

/** `0021`'s functions answer the job, or `P0002` for none of the caller's, or `55000` while it
 * is being solved. */
function jobOrBusy(
  data: unknown,
  error: { code?: string; message: string } | null,
): ScheduleJob | 'busy' | undefined {
  if (error?.code === NO_SUCH_SOLUTION) return undefined;
  if (error?.code === JOB_BEING_SOLVED) return 'busy';
  if (error) throw new Error(error.message);
  return jobOf(data as ScheduleJob);
}

/** The dev-mode counterpart (no Supabase configured): every job in one process-local list. */
export function createInMemoryScheduleJobStore(): ScheduleJobStore {
  const jobs: (ScheduleJob & { spec: Record<string, unknown> })[] = [];
  const solutions = new Map<string, (ScheduleSolution & { revision: number })[]>();
  const current = (job: ScheduleJob) =>
    (solutions.get(job.id) ?? [])
      .filter((solution) => solution.revision === job.revision)
      .map(solutionOf);
  const busy = (job: ScheduleJob) => job.status === 'queued' || job.status === 'running';
  // Each version holds its solution, so a feed keeps serving it after the job is solved again.
  const published: (Omit<PublishedSchedule, 'name'> & {
    names: ScheduleNames;
    solution: ScheduleSolution;
  })[] = [];

  return {
    async createJob(spec, solve = true) {
      const job = {
        id: randomUUID(),
        status: solve ? ('queued' as const) : ('draft' as const),
        revision: 1,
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
      return { ...jobOf(job), spec: job.spec, solutions: current(job) };
    },

    async editJob(id, spec) {
      const job = jobs.find((candidate) => candidate.id === id);
      if (job === undefined) return undefined;
      if (busy(job)) return 'busy';
      Object.assign(job, { spec, status: 'draft' });
      return jobOf(job);
    },

    async solveJob(id) {
      const job = jobs.find((candidate) => candidate.id === id);
      if (job === undefined) return undefined;
      if (busy(job)) return 'busy';
      Object.assign(job, {
        status: 'queued',
        revision: job.revision + 1,
        solver_version: null,
        error: null,
        started_at: null,
        finished_at: null,
      });
      return jobOf(job);
    },

    async publishSolution(jobId, rank, names) {
      const job = jobs.find((candidate) => candidate.id === jobId);
      const solution =
        job && solutions.get(jobId)?.find((s) => s.revision === job.revision && s.rank === rank);
      if (solution === undefined) return undefined;
      const versions = published.filter((row) => row.job_id === jobId);
      const live = versions.findLast((row) => row.revoked_at === null);
      const row = {
        id: randomUUID(),
        job_id: jobId,
        rank,
        solution,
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
      const { job_id, published_at, names, solution } = row;
      return {
        job_id,
        version: row.version,
        published_at,
        names,
        assignments: solution.assignments,
      };
    },

    async claimNextQueued(next) {
      // Dev mode has one user, on Free (`createInMemorySubscriptionStore`'s default).
      const queued = jobs.filter((candidate) => candidate.status === 'queued');
      if (queued.length === 0) return undefined;
      const picked =
        next && queued.length > 1
          ? next(queued.map(({ id, created_at }) => ({ id, created_at, plans: [] })))
          : queued[0]!;
      const job = queued.find((candidate) => candidate.id === picked.id)!;
      job.status = 'running';
      job.started_at = new Date().toISOString();
      return { id: job.id, spec: job.spec };
    },

    async finishJob(id, outcome) {
      const job = jobs.find((candidate) => candidate.id === id);
      if (job === undefined) return;
      solutions.set(id, [
        ...(solutions.get(id) ?? []),
        ...[...outcome.solutions]
          .sort((a, b) => a.rank - b.rank)
          .map((solution) => ({ ...solution, revision: job.revision })),
      ]);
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

/** #724: how many of the oldest queued jobs a claim chooses among. One solve takes about 40 s
 * (#723), so a queue this long is far past anything seen. */
const QUEUE_READ = 100;

/**
 * #724: the plans in force covering each of `userIds`, as `0027`'s `my_subscriptions()` reads them
 * for one caller: their own subscriptions, and those of every group they are a member of or
 * created. The worker's service role reads all three tables; a user's token would see none of
 * `subscription`.
 */
async function plansCovering(
  client: SupabaseClient,
  userIds: string[],
): Promise<Map<string, Plan[]>> {
  const now = Date.now();
  const inForce = (row: { ends_at: string | null }) =>
    row.ends_at === null || Date.parse(row.ends_at) > now;
  const [own, members, creators] = await Promise.all([
    client.from('subscription').select('user_id, plan, ends_at').in('user_id', userIds),
    client.from('membership').select('group_id, user_id').in('user_id', userIds),
    client.from('app_group').select('id, created_by').in('created_by', userIds),
  ]);
  for (const { error } of [own, members, creators]) if (error) throw new Error(error.message);
  const groupsOf = new Map<string, Set<string>>();
  const addGroup = (userId: string, groupId: string) =>
    groupsOf.set(userId, (groupsOf.get(userId) ?? new Set()).add(groupId));
  for (const row of (members.data ?? []) as { group_id: string; user_id: string }[])
    addGroup(row.user_id, row.group_id);
  for (const row of (creators.data ?? []) as { id: string; created_by: string }[])
    addGroup(row.created_by, row.id);

  const groupIds = [...new Set([...groupsOf.values()].flatMap((ids) => [...ids]))];
  const groupPlans = new Map<string, Plan[]>();
  if (groupIds.length > 0) {
    const { data, error } = await client
      .from('subscription')
      .select('group_id, plan, ends_at')
      .in('group_id', groupIds);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as { group_id: string; plan: Plan; ends_at: string | null }[])
      if (inForce(row))
        groupPlans.set(row.group_id, [...(groupPlans.get(row.group_id) ?? []), row.plan]);
  }

  const plans = new Map<string, Plan[]>();
  for (const row of (own.data ?? []) as { user_id: string; plan: Plan; ends_at: string | null }[])
    if (inForce(row)) plans.set(row.user_id, [...(plans.get(row.user_id) ?? []), row.plan]);
  for (const [userId, ids] of groupsOf)
    for (const groupId of ids)
      plans.set(userId, [...(plans.get(userId) ?? []), ...(groupPlans.get(groupId) ?? [])]);
  return plans;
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
    async createJob(spec, solve = true) {
      // `created_by`, `status` and `revision` are the columns' defaults (`auth.uid()`, `queued`,
      // 1); a draft names its status, which `0021`'s insert policy allows.
      const { data, error } = await client
        .from('schedule_job')
        .insert(solve ? { spec } : { spec, status: 'draft' })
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
        .eq('revision', (job as ScheduleJob).revision)
        .order('rank', { ascending: true });
      if (solutionsError) throw new Error(solutionsError.message);
      return {
        ...jobOf(job as ScheduleJob),
        spec: (job as { spec: Record<string, unknown> }).spec,
        solutions: ((rows ?? []) as ScheduleSolution[]).map(solutionOf),
      };
    },

    async editJob(id, spec) {
      const { data, error } = await client.rpc('edit_schedule_job', {
        target_job: id,
        new_spec: spec,
      });
      return jobOrBusy(data, error);
    },

    async solveJob(id) {
      const { data, error } = await client.rpc('solve_schedule_job', { target_job: id });
      return jobOrBusy(data, error);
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

    async claimNextQueued(next) {
      const { data, error } = await client
        .from('schedule_job')
        .select('id, created_by, created_at')
        .eq('status', 'queued')
        .order('created_at', { ascending: true })
        .limit(QUEUE_READ);
      if (error) throw new Error(error.message);
      const queued = (data ?? []) as (Omit<QueuedJob, 'plans'> & { created_by: string })[];
      if (queued.length === 0) return undefined;
      let picked: { id: string } = queued[0]!;
      if (next && queued.length > 1) {
        const plans = await plansCovering(client, [
          ...new Set(queued.map((job) => job.created_by)),
        ]);
        picked = next(
          queued.map(({ id, created_at, created_by }) => ({
            id,
            created_at,
            plans: plans.get(created_by) ?? [],
          })),
        );
      }
      // Conditional on still being `queued`: of two workers, one update matches and one doesn't.
      const { data: claimed, error: claimError } = await client
        .from('schedule_job')
        .update({ status: 'running', started_at: new Date().toISOString() })
        .eq('id', picked.id)
        .eq('status', 'queued')
        .select('id, spec');
      if (claimError) throw new Error(claimError.message);
      const row = (claimed ?? [])[0] as { id: string; spec: Record<string, unknown> } | undefined;
      return row && { id: row.id, spec: row.spec };
    },

    async finishJob(id, outcome) {
      if (outcome.solutions.length > 0) {
        // A `running` job's revision cannot change under the worker (`0021` refuses both edit
        // and solve until it finishes), so this read is the revision it claimed.
        const { data: job, error: jobError } = await client
          .from('schedule_job')
          .select('revision')
          .eq('id', id)
          .maybeSingle();
        if (jobError) throw new Error(jobError.message);
        if (!job) return;
        const { revision } = job as { revision: number };
        const { error } = await client
          .from('schedule_solution')
          .insert(outcome.solutions.map((solution) => ({ job_id: id, revision, ...solution })));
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
