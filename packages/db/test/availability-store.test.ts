import { afterEach, describe, expect, it } from 'vitest';
import {
  createInMemoryAvailabilityStore,
  createSupabaseAvailabilityStore,
  type AvailabilityStore,
} from '../src/availability-store.js';
import {
  createInMemoryScheduleJobStore,
  createSupabaseScheduleJobStore,
  type ScheduleJobStore,
} from '../src/schedule-job-store.js';
import {
  makeServiceRoleToken,
  makeTestToken,
  startFakePostgrest,
  type FakePostgrest,
} from './helpers/fake-postgrest.js';

const horizon = { start: '2026-10-12T06:00:00Z', end: '2026-10-17T06:00:00Z', tz: 'Europe/Zagreb' };
const spec = { horizon, sessions: [], participants: [], objective: { kind: 'min_violations' } };
const later = () => new Date(Date.now() + 86_400_000).toISOString();
const earlier = () => new Date(Date.now() - 1_000).toISOString();
const link = () => ({
  job_name: 'Team retro',
  window: { start: '08:00', end: '20:00' },
  expires_at: later(),
});
const answer = { respondent_label: 'Ana', slots: 'AAAA' };

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

interface Stores {
  jobs: ScheduleJobStore;
  owner: AvailabilityStore;
  signedOut: AvailabilityStore;
  sweep: AvailabilityStore;
}

// One behaviour, two stores: the in-memory one serves dev mode, the Supabase one production.
const stores: [string, () => Promise<Stores>][] = [
  [
    'in-memory',
    async () => {
      const jobs = createInMemoryScheduleJobStore();
      const store = createInMemoryAvailabilityStore(jobs);
      return { jobs, owner: store, signedOut: store, sweep: store };
    },
  ],
  [
    'supabase',
    async () => {
      fake = await startFakePostgrest([], []);
      const user = makeTestToken('user-a');
      const service = makeServiceRoleToken();
      return {
        jobs: createSupabaseScheduleJobStore(fake.url, 'anon-key', user),
        owner: createSupabaseAvailabilityStore(fake.url, 'anon-key', user),
        signedOut: createSupabaseAvailabilityStore(fake.url, 'anon-key', 'anon-key'),
        sweep: createSupabaseAvailabilityStore(fake.url, service, service),
      };
    },
  ],
];

describe.each(stores)('%s availability store (#457)', (_name, make) => {
  it('creates a link for a job, and shows a respondent only its name, horizon and window', async () => {
    const { jobs, owner, signedOut } = await make();
    const job = await jobs.createJob(spec);
    const created = await owner.createLink(job.id, link());
    expect(created).toMatchObject({
      job_id: job.id,
      job_name: 'Team retro',
      window: { start: '08:00', end: '20:00' },
      slot_minutes: 30,
    });
    expect(created!.token).not.toBe('');
    expect(await signedOut.readLink(created!.token)).toEqual({
      job_name: 'Team retro',
      horizon,
      window: { start: '08:00', end: '20:00' },
      slot_minutes: 30,
      expires_at: created!.expires_at,
    });
    expect(await owner.listLinks(job.id)).toEqual([created]);
  });

  it('knows no link for an unknown token', async () => {
    const { signedOut } = await make();
    expect(await signedOut.readLink('nope')).toBeUndefined();
  });

  it('takes, reads back and changes an answer by its respondent token', async () => {
    const { jobs, owner, signedOut } = await make();
    const job = await jobs.createJob(spec);
    const { token } = (await owner.createLink(job.id, link()))!;
    const respondent = await signedOut.submitResponse(token, answer);
    expect(respondent).toEqual(expect.any(String));
    expect(await signedOut.readResponse(token, respondent!)).toEqual(answer);

    const changed = { respondent_label: 'Ana K.', slots: 'gAAA' };
    expect(await signedOut.updateResponse(token, respondent!, changed)).toBe(true);
    expect(await signedOut.readResponse(token, respondent!)).toEqual(changed);
    expect(await signedOut.updateResponse(token, 'nope', changed)).toBe(false);
    expect(await signedOut.readResponse('other-link', respondent!)).toBeUndefined();

    const listed = await owner.listResponses(job.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ respondent_label: 'Ana K.', slots: 'gAAA' });
    expect(listed[0]).not.toHaveProperty('respondent_token');
  });

  it('takes no answer on an expired link, and the sweep deletes expired answers', async () => {
    const { jobs, owner, signedOut, sweep } = await make();
    const job = await jobs.createJob(spec);
    const closed = (await owner.createLink(job.id, { ...link(), expires_at: earlier() }))!;
    expect(await signedOut.submitResponse(closed.token, answer)).toBeUndefined();
    expect(await signedOut.readLink(closed.token)).toMatchObject({ job_name: 'Team retro' });

    const open = (await owner.createLink(job.id, link()))!;
    await signedOut.submitResponse(open.token, answer);
    expect(await sweep.deleteExpired()).toBe(0);
    expect(await owner.listResponses(job.id)).toHaveLength(1);
  });
});

describe('createSupabaseAvailabilityStore — RLS and expiry', () => {
  it("never makes or shows a link or response on someone else's job", async () => {
    fake = await startFakePostgrest([], []);
    const jobs = createSupabaseScheduleJobStore(fake.url, 'anon-key', makeTestToken('user-a'));
    const mine = createSupabaseAvailabilityStore(fake.url, 'anon-key', makeTestToken('user-a'));
    const theirs = createSupabaseAvailabilityStore(fake.url, 'anon-key', makeTestToken('user-b'));
    const signedOut = createSupabaseAvailabilityStore(fake.url, 'anon-key', 'anon-key');
    const job = await jobs.createJob(spec);
    const { token } = (await mine.createLink(job.id, link()))!;
    await signedOut.submitResponse(token, answer);

    expect(await theirs.createLink(job.id, link())).toBeUndefined();
    expect(await theirs.listLinks(job.id)).toEqual([]);
    expect(await theirs.listResponses(job.id)).toEqual([]);
    expect(await mine.listResponses(job.id)).toHaveLength(1);
  });

  it('deletes an expired answer in the sweep, and only the service role may sweep', async () => {
    fake = await startFakePostgrest([], []);
    const user = makeTestToken('user-a');
    const service = makeServiceRoleToken();
    const jobs = createSupabaseScheduleJobStore(fake.url, 'anon-key', user);
    const owner = createSupabaseAvailabilityStore(fake.url, 'anon-key', user);
    const signedOut = createSupabaseAvailabilityStore(fake.url, 'anon-key', 'anon-key');
    const job = await jobs.createJob(spec);
    const { token } = (await owner.createLink(job.id, link()))!;
    await signedOut.submitResponse(token, answer);
    fake.availabilityResponses[0]!.expires_at = earlier();

    expect(await owner.listResponses(job.id)).toEqual([]);
    await expect(owner.deleteExpired()).rejects.toThrow();
    expect(await createSupabaseAvailabilityStore(fake.url, service, service).deleteExpired()).toBe(
      1,
    );
    expect(fake.availabilityResponses).toEqual([]);
  });
});

describe('createInMemoryAvailabilityStore — expiry', () => {
  it('stops serving an answer once its link expires, and the sweep deletes it', async () => {
    let now = Date.parse('2026-10-10T12:00:00Z');
    const jobs = createInMemoryScheduleJobStore();
    const store = createInMemoryAvailabilityStore(jobs, () => now);
    const job = await jobs.createJob(spec);
    const { token } = (await store.createLink(job.id, {
      ...link(),
      expires_at: '2026-10-11T12:00:00Z',
    }))!;
    const respondent = (await store.submitResponse(token, answer))!;

    now = Date.parse('2026-10-11T12:00:00Z');
    expect(await store.readResponse(token, respondent)).toBeUndefined();
    expect(await store.listResponses(job.id)).toEqual([]);
    expect(await store.deleteExpired()).toBe(1);
  });
});
