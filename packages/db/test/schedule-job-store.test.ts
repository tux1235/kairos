import { afterEach, describe, expect, it } from 'vitest';
import {
  createInMemoryScheduleJobStore,
  createSupabaseScheduleJobStore,
  type QueuedJob,
  type ScheduleJobOutcome,
  type ScheduleJobStore,
} from '../src/schedule-job-store.js';
import {
  makeServiceRoleToken,
  makeTestToken,
  startFakePostgrest,
  type FakePostgrest,
} from './helpers/fake-postgrest.js';

const spec = { horizon: { start: '2026-10-05T07:00:00Z', end: '2026-10-09T15:00:00Z', tz: 'UTC' } };

const succeeded: ScheduleJobOutcome = {
  status: 'succeeded',
  solver_version: '0.2.0',
  error: null,
  solutions: [
    { rank: 2, score: 9, assignments: [], explanation: { violations: [] } },
    {
      rank: 1,
      score: 3,
      assignments: [{ session_id: 's1', start: '2026-10-05T07:00:00Z' }],
      explanation: { violations: [] },
    },
  ],
};

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

// One behaviour, two stores: the in-memory one serves dev mode, the Supabase one production.
// `signedOut` reads a feed the way `GET /v1/feeds/{token}.ics` does, with the anon key alone.
const stores: [
  string,
  () => Promise<{
    caller: ScheduleJobStore;
    worker: ScheduleJobStore;
    signedOut: ScheduleJobStore;
  }>,
][] = [
  [
    'in-memory',
    async () => {
      const store = createInMemoryScheduleJobStore();
      return { caller: store, worker: store, signedOut: store };
    },
  ],
  [
    'supabase',
    async () => {
      fake = await startFakePostgrest([], []);
      const service = makeServiceRoleToken();
      return {
        caller: createSupabaseScheduleJobStore(fake.url, 'anon-key', makeTestToken('user-a')),
        worker: createSupabaseScheduleJobStore(fake.url, service, service),
        signedOut: createSupabaseScheduleJobStore(fake.url, 'anon-key', 'anon-key'),
      };
    },
  ],
];

describe.each(stores)('%s schedule job store (#360)', (_name, make) => {
  it('creates a queued job with nothing solved yet', async () => {
    const { caller } = await make();
    const job = await caller.createJob(spec);
    expect(job).toMatchObject({
      status: 'queued',
      solver_version: null,
      error: null,
      started_at: null,
      finished_at: null,
    });
    expect(await caller.getJob(job.id)).toMatchObject({ id: job.id, spec, solutions: [] });
  });

  it('lists the newest job first, without its spec', async () => {
    const { caller } = await make();
    const first = await caller.createJob(spec);
    const second = await caller.createJob(spec);
    const jobs = await caller.listJobs();
    expect(jobs.map((job) => job.id)).toEqual([second.id, first.id]);
    expect(jobs[0]).not.toHaveProperty('spec');
  });

  it('claims the oldest queued job once, moving it to running', async () => {
    const { caller, worker } = await make();
    const first = await caller.createJob(spec);
    const second = await caller.createJob(spec);
    expect(await worker.claimNextQueued()).toEqual({ id: first.id, spec });
    expect((await caller.getJob(first.id))?.status).toBe('running');
    expect((await caller.getJob(first.id))?.started_at).not.toBeNull();
    expect(await worker.claimNextQueued()).toEqual({ id: second.id, spec });
    expect(await worker.claimNextQueued()).toBeUndefined();
  });

  it('claims the job `next` picks, given the queue oldest first (#724)', async () => {
    const { caller, worker } = await make();
    const first = await caller.createJob(spec);
    const second = await caller.createJob(spec);
    let seen: QueuedJob[] = [];
    const claimed = await worker.claimNextQueued((queued) => {
      seen = queued;
      return queued[1]!;
    });
    expect(claimed).toEqual({ id: second.id, spec });
    expect(seen.map((job) => job.id)).toEqual([first.id, second.id]);
    expect(seen[0]?.plans).toEqual([]);
    expect((await caller.getJob(first.id))?.status).toBe('queued');
  });

  it('asks `next` nothing when one job is queued (#724)', async () => {
    const { caller, worker } = await make();
    const only = await caller.createJob(spec);
    const claimed = await worker.claimNextQueued(() => {
      throw new Error('asked');
    });
    expect(claimed).toEqual({ id: only.id, spec });
  });

  it('finishes a job with its solutions ranked best first', async () => {
    const { caller, worker } = await make();
    const job = await caller.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(job.id, succeeded);
    const detail = await caller.getJob(job.id);
    expect(detail).toMatchObject({ status: 'succeeded', solver_version: '0.2.0', error: null });
    expect(detail?.finished_at).not.toBeNull();
    expect(detail?.solutions.map((solution) => solution.rank)).toEqual([1, 2]);
    expect(detail?.solutions[0]).toEqual(succeeded.solutions[1]);
  });

  it("records an infeasible job with the solver's sentence and no solutions", async () => {
    const { caller, worker } = await make();
    const job = await caller.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(job.id, {
      status: 'infeasible',
      solver_version: '0.2.0',
      error: 'CP-SAT proved no schedule satisfies every hard constraint.',
      solutions: [],
    });
    expect(await caller.getJob(job.id)).toMatchObject({
      status: 'infeasible',
      error: 'CP-SAT proved no schedule satisfies every hard constraint.',
      solutions: [],
    });
  });

  it('fails a job left running since before the cutoff, and only that one', async () => {
    const { caller, worker } = await make();
    const stale = await caller.createJob(spec);
    await worker.claimNextQueued();
    const cutoff = new Date(Date.now() + 1000).toISOString();
    const queued = await caller.createJob(spec);
    expect(await worker.failStaleRunning(cutoff, 'interrupted')).toBe(1);
    expect(await caller.getJob(stale.id)).toMatchObject({ status: 'failed', error: 'interrupted' });
    expect((await caller.getJob(queued.id))?.status).toBe('queued');
    expect(await worker.failStaleRunning(new Date(0).toISOString(), 'interrupted')).toBe(0);
  });
});

const names = { name: 'Mocks', sessions: { s1: 'Maths' }, rooms: {} };

describe.each(stores)('%s schedule job store, publishing (#456)', (_name, make) => {
  async function solvedJob() {
    const stores = await make();
    const job = await stores.caller.createJob(spec);
    await stores.worker.claimNextQueued();
    await stores.worker.finishJob(job.id, succeeded);
    return { ...stores, job };
  }

  it('publishes a rank as version 1, and the feed serves it signed out', async () => {
    const { caller, signedOut, job } = await solvedJob();
    const published = await caller.publishSolution(job.id, 1, names);
    expect(published).toMatchObject({ job_id: job.id, rank: 1, version: 1, revoked_at: null });
    expect(published!.ics_feed_token).not.toBe('');

    expect(await signedOut.readFeed(published!.ics_feed_token)).toMatchObject({
      job_id: job.id,
      version: 1,
      names,
      assignments: [{ session_id: 's1', start: '2026-10-05T07:00:00Z' }],
    });
  });

  it('publishes again as version n+1 behind the same token, keeping the earlier one', async () => {
    const { caller, signedOut, job } = await solvedJob();
    const first = await caller.publishSolution(job.id, 1, names);
    const second = await caller.publishSolution(job.id, 2, { ...names, name: 'Mocks, again' });
    expect(second).toMatchObject({ rank: 2, version: 2 });
    expect(second!.ics_feed_token).toBe(first!.ics_feed_token);

    const token = first!.ics_feed_token;
    expect(await signedOut.readFeed(token)).toMatchObject({ version: 2, assignments: [] });
    expect(await signedOut.readFeed(token, 1)).toMatchObject({ version: 1, names });
    expect(await signedOut.readFeed(token, 3)).toBeUndefined();
    expect((await caller.listPublished(job.id)).map((row) => [row.version, row.rank])).toEqual([
      [2, 2],
      [1, 1],
    ]);
  });

  it('publishes nothing for a rank the job does not have, or a job not yet solved', async () => {
    const { caller, job } = await solvedJob();
    expect(await caller.publishSolution(job.id, 3, names)).toBeUndefined();
    const queued = await caller.createJob(spec);
    expect(await caller.publishSolution(queued.id, 1, names)).toBeUndefined();
    expect(await caller.listPublished(job.id)).toEqual([]);
  });

  it('withdraws a feed, and the next publish gets a new token', async () => {
    const { caller, signedOut, job } = await solvedJob();
    const first = await caller.publishSolution(job.id, 1, names);
    expect(await caller.revokeFeed(job.id)).toBe(1);
    expect(await signedOut.readFeed(first!.ics_feed_token)).toBeUndefined();
    expect(await caller.revokeFeed(job.id)).toBe(0);

    const next = await caller.publishSolution(job.id, 1, names);
    expect(next).toMatchObject({ version: 2, revoked_at: null });
    expect(next!.ics_feed_token).not.toBe(first!.ics_feed_token);
    expect((await signedOut.readFeed(next!.ics_feed_token))?.version).toBe(2);
  });

  it('names each version as published, null when left blank (#503)', async () => {
    const { caller, job } = await solvedJob();
    expect((await caller.publishSolution(job.id, 1, names))!.name).toBe('Mocks');
    await caller.publishSolution(job.id, 1, { ...names, name: '' });
    expect((await caller.listPublished(job.id)).map((row) => row.name)).toEqual([null, 'Mocks']);
  });

  it('lists each live feed once, as its newest version, newest first (#503)', async () => {
    const { caller, worker, job } = await solvedJob();
    await caller.publishSolution(job.id, 1, names);
    await caller.publishSolution(job.id, 2, { ...names, name: 'Mocks, again' });
    const other = await caller.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(other.id, succeeded);
    await caller.publishSolution(other.id, 1, { ...names, name: 'Rota' });
    const withdrawn = await caller.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(withdrawn.id, succeeded);
    await caller.publishSolution(withdrawn.id, 1, names);
    await caller.revokeFeed(withdrawn.id);

    expect(
      (await caller.listLiveFeeds()).map((row) => [row.job_id, row.version, row.rank, row.name]),
    ).toEqual([
      [other.id, 1, 1, 'Rota'],
      [job.id, 2, 2, 'Mocks, again'],
    ]);
  });
});

describe.each(stores)('%s schedule job store, drafts and solving again (#469)', (_name, make) => {
  const edited = { ...spec, horizon: { ...spec.horizon, end: '2026-10-16T15:00:00Z' } };

  it('saves a draft that the worker never claims', async () => {
    const { caller, worker } = await make();
    const draft = await caller.createJob(spec, false);
    expect(draft).toMatchObject({ status: 'draft', revision: 1 });
    expect(await worker.claimNextQueued()).toBeUndefined();
    expect(await caller.getJob(draft.id)).toMatchObject({ spec, solutions: [] });
  });

  it('edits a draft, then solves it in place as its next revision', async () => {
    const { caller, worker } = await make();
    const draft = await caller.createJob(spec, false);
    expect(await caller.editJob(draft.id, edited)).toMatchObject({ status: 'draft' });
    expect(await caller.solveJob(draft.id)).toMatchObject({
      id: draft.id,
      status: 'queued',
      revision: 2,
    });
    expect(await worker.claimNextQueued()).toEqual({ id: draft.id, spec: edited });
    await worker.finishJob(draft.id, succeeded);
    expect((await caller.getJob(draft.id))?.solutions.map((each) => each.rank)).toEqual([1, 2]);
  });

  it('refuses to edit or solve a job while it is queued or running', async () => {
    const { caller, worker } = await make();
    const job = await caller.createJob(spec);
    expect(await caller.editJob(job.id, edited)).toBe('busy');
    expect(await caller.solveJob(job.id)).toBe('busy');
    await worker.claimNextQueued();
    expect(await caller.solveJob(job.id)).toBe('busy');
    expect((await caller.getJob(job.id))?.spec).toEqual(spec);
  });

  it('keeps the last solve readable after an edit, and clears its outcome on solving', async () => {
    const { caller, worker } = await make();
    const job = await caller.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(job.id, succeeded);
    await caller.editJob(job.id, edited);
    expect(await caller.getJob(job.id)).toMatchObject({ status: 'draft', spec: edited });
    expect((await caller.getJob(job.id))?.solutions).toHaveLength(2);

    expect(await caller.solveJob(job.id)).toMatchObject({
      revision: 2,
      solver_version: null,
      finished_at: null,
    });
    expect((await caller.getJob(job.id))?.solutions).toEqual([]);
    expect(await caller.publishSolution(job.id, 1, names)).toBeUndefined();
  });

  it('goes on serving a published version after the job is solved again', async () => {
    const { caller, worker, signedOut } = await make();
    const job = await caller.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(job.id, succeeded);
    const first = await caller.publishSolution(job.id, 1, names);

    await caller.solveJob(job.id);
    await worker.claimNextQueued();
    const moved = [{ session_id: 's1', start: '2026-10-06T07:00:00Z' }];
    await worker.finishJob(job.id, {
      ...succeeded,
      solutions: [{ rank: 1, score: 1, assignments: moved, explanation: { violations: [] } }],
    });

    const token = first!.ics_feed_token;
    expect((await signedOut.readFeed(token))?.assignments).toEqual(
      succeeded.solutions[1]!.assignments,
    );
    const second = await caller.publishSolution(job.id, 1, names);
    expect(second).toMatchObject({ version: 2, ics_feed_token: token });
    expect((await signedOut.readFeed(token))?.assignments).toEqual(moved);
    expect((await caller.listPublished(job.id)).map((row) => row.rank)).toEqual([1, 1]);
  });

  it('edits and solves nothing that is not the caller’s', async () => {
    const { caller } = await make();
    const missing = '00000000-0000-4000-8000-000000000000';
    expect(await caller.editJob(missing, edited)).toBeUndefined();
    expect(await caller.solveJob(missing)).toBeUndefined();
  });
});

describe('createSupabaseScheduleJobStore — RLS, not a client-side filter', () => {
  it("never shows a caller someone else's job or its solutions", async () => {
    fake = await startFakePostgrest([], []);
    const service = makeServiceRoleToken();
    const mine = createSupabaseScheduleJobStore(fake.url, 'anon-key', makeTestToken('user-a'));
    const theirs = createSupabaseScheduleJobStore(fake.url, 'anon-key', makeTestToken('user-b'));
    const worker = createSupabaseScheduleJobStore(fake.url, service, service);
    const job = await mine.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(job.id, succeeded);

    expect(await theirs.listJobs()).toEqual([]);
    expect(await theirs.getJob(job.id)).toBeUndefined();
    expect(fake.scheduleJobs[0]?.created_by).toBe('user-a');
  });

  it("never publishes, lists or withdraws someone else's schedule", async () => {
    fake = await startFakePostgrest([], []);
    const service = makeServiceRoleToken();
    const mine = createSupabaseScheduleJobStore(fake.url, 'anon-key', makeTestToken('user-a'));
    const theirs = createSupabaseScheduleJobStore(fake.url, 'anon-key', makeTestToken('user-b'));
    const worker = createSupabaseScheduleJobStore(fake.url, service, service);
    const job = await mine.createJob(spec);
    await worker.claimNextQueued();
    await worker.finishJob(job.id, succeeded);
    await mine.publishSolution(job.id, 1, names);

    expect(await theirs.publishSolution(job.id, 1, names)).toBeUndefined();
    expect(await theirs.listPublished(job.id)).toEqual([]);
    expect(await theirs.listLiveFeeds()).toEqual([]);
    expect(await theirs.revokeFeed(job.id)).toBe(0);
    expect(await mine.listPublished(job.id)).toHaveLength(1);
  });
});

describe("createSupabaseScheduleJobStore — the queue's plans (#724)", () => {
  it("reads each creator's plans in force: their own and their groups'", async () => {
    fake = await startFakePostgrest([], []);
    const service = makeServiceRoleToken();
    const worker = createSupabaseScheduleJobStore(fake.url, service, service);
    const jobOf = async (user: string) =>
      (
        await createSupabaseScheduleJobStore(fake!.url, 'anon-key', makeTestToken(user)).createJob(
          spec,
        )
      ).id;
    const free = await jobOf('user-free');
    const own = await jobOf('user-own');
    const member = await jobOf('user-member');
    const creator = await jobOf('user-creator');
    const ended = await jobOf('user-ended');
    fake.groups.push({ id: 'group-1', created_by: 'user-creator', name: 'School' });
    fake.memberships.push({ id: 'm-1', group_id: 'group-1', user_id: 'user-member', name: 'M' });
    const row = { source: 'manual', renews_at: null, created_at: '2026-10-01T00:00:00Z' };
    fake.subscriptions.push(
      { ...row, id: 's-1', user_id: 'user-own', group_id: null, plan: 'personal', ends_at: null },
      {
        ...row,
        id: 's-2',
        user_id: null,
        group_id: 'group-1',
        plan: 'organisation',
        ends_at: null,
      },
      {
        ...row,
        id: 's-3',
        user_id: 'user-ended',
        group_id: null,
        plan: 'organisation',
        ends_at: '2026-01-01T00:00:00Z',
      },
    );

    let seen: QueuedJob[] = [];
    await worker.claimNextQueued((queued) => {
      seen = queued;
      return queued[0]!;
    });
    const plansOf = new Map(seen.map((job) => [job.id, job.plans]));
    expect(plansOf.get(free)).toEqual([]);
    expect(plansOf.get(own)).toEqual(['personal']);
    expect(plansOf.get(member)).toEqual(['organisation']);
    expect(plansOf.get(creator)).toEqual(['organisation']);
    expect(plansOf.get(ended)).toEqual([]);
  });
});
