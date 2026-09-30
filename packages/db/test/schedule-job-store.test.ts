import { afterEach, describe, expect, it } from 'vitest';
import {
  createInMemoryScheduleJobStore,
  createSupabaseScheduleJobStore,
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
const stores: [string, () => Promise<{ caller: ScheduleJobStore; worker: ScheduleJobStore }>][] = [
  [
    'in-memory',
    async () => {
      const store = createInMemoryScheduleJobStore();
      return { caller: store, worker: store };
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
});
