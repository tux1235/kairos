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
const answer = { respondent_label: 'Ana', slots: 'AAAA', avoid: null };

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

    const changed = { respondent_label: 'Ana K.', slots: 'gAAA', avoid: 'QAAA' };
    expect(await signedOut.updateResponse(token, respondent!, changed)).toBe(true);
    expect(await signedOut.readResponse(token, respondent!)).toEqual(changed);
    expect(await signedOut.updateResponse(token, 'nope', changed)).toBe(false);
    expect(await signedOut.readResponse('other-link', respondent!)).toBeUndefined();

    const listed = await owner.listResponses(job.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ respondent_label: 'Ana K.', slots: 'gAAA', avoid: 'QAAA' });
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

describe('createSupabaseAvailabilityStore — the funnel (#716)', () => {
  it('joins an answer to the first account that hands its token back, signed in only', async () => {
    fake = await startFakePostgrest([], []);
    const ana = makeTestToken('user-a');
    const jobs = createSupabaseScheduleJobStore(fake.url, 'anon-key', ana);
    const owner = createSupabaseAvailabilityStore(fake.url, 'anon-key', ana);
    const signedOut = createSupabaseAvailabilityStore(fake.url, 'anon-key', 'anon-key');
    const bo = createSupabaseAvailabilityStore(fake.url, 'anon-key', makeTestToken('user-b'));
    const job = await jobs.createJob(spec);
    const { token } = (await owner.createLink(job.id, link()))!;
    const respondent = (await signedOut.submitResponse(token, answer))!;
    expect(fake.funnelAnswers).toEqual([expect.objectContaining({ user_id: null })]);

    await expect(signedOut.joinFunnelAnswer(respondent)).rejects.toThrow();
    await bo.joinFunnelAnswer(respondent);
    await owner.joinFunnelAnswer(respondent);
    await bo.joinFunnelAnswer('unknown');
    expect(fake.funnelAnswers).toEqual([expect.objectContaining({ user_id: 'user-b' })]);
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

describe('createSupabaseAvailabilityStore — sharing free/busy (#458)', () => {
  const users = [
    { id: 'user-a', email: 'a@example.com', display_name: 'Ana' },
    { id: 'user-b', email: 'b@example.com', display_name: 'Bo' },
  ];
  const calendars = [
    { id: 'cal-b', owner_id: 'user-b', source: 'google', name: 'Bo (Google)' },
    { id: 'cal-b-feed', owner_id: 'user-b', source: 'ics', name: 'School' },
    { id: 'cal-a', owner_id: 'user-a', source: 'local', name: 'Ana' },
  ];
  const secretEvent = {
    id: 'ev-1',
    calendar_id: 'cal-b',
    title: 'Therapy',
    location: 'Clinic',
    notes: 'private',
    start_utc: '2026-10-13T08:00:00Z',
    end_utc: '2026-10-13T09:00:00Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    busy_status: 'busy',
    rrule: null,
  };
  const weekly = {
    ...secretEvent,
    id: 'ev-2',
    title: 'Standup',
    start_utc: '2026-09-01T07:00:00Z',
    end_utc: '2026-09-01T07:15:00Z',
    rrule: 'FREQ=WEEKLY',
  };
  const events = [
    secretEvent,
    weekly,
    { ...secretEvent, id: 'ev-3', calendar_id: 'cal-b-feed', title: 'Lesson' },
    { ...secretEvent, id: 'ev-4', calendar_id: 'cal-a', title: 'Own event' },
    {
      ...secretEvent,
      id: 'ev-5',
      start_utc: '2026-11-30T08:00:00Z',
      end_utc: '2026-11-30T09:00:00Z',
    },
  ];
  const exceptions = [
    {
      id: 'ex-1',
      event_id: 'ev-2',
      recurrence_id: '2026-10-13T07:00:00Z',
      cancelled: false,
      override_payload: {
        start_utc: '2026-10-13T10:00:00Z',
        end_utc: '2026-10-13T10:15:00Z',
        title: 'Moved standup',
      },
    },
  ];

  async function setUp() {
    fake = await startFakePostgrest(calendars, events, users, [], [], exceptions);
    const ana = makeTestToken('user-a');
    const jobs = createSupabaseScheduleJobStore(fake.url, 'anon-key', ana);
    const owner = createSupabaseAvailabilityStore(fake.url, 'anon-key', ana);
    const bo = createSupabaseAvailabilityStore(fake.url, 'anon-key', makeTestToken('user-b'));
    const job = await jobs.createJob(spec);
    const { token } = (await owner.createLink(job.id, link()))!;
    return { owner, bo, job, token };
  }

  it('lets the owner read only the times of a sharer’s events, overlays left out', async () => {
    const { owner, bo, job, token } = await setUp();
    expect(await bo.freeBusySharedAt(token)).toBeNull();
    const sharedAt = await bo.shareFreeBusy(token);
    expect(sharedAt).toEqual(expect.any(String));
    expect(await bo.shareFreeBusy(token)).toBe(sharedAt);
    expect(await bo.freeBusySharedAt(token)).toBe(sharedAt);

    const sharers = await owner.listFreeBusy(job.id);
    expect(sharers).toEqual([
      {
        user_id: 'user-b',
        display_name: 'Bo',
        email: 'b@example.com',
        shared_at: sharedAt,
        events: [
          {
            start_utc: '2026-10-13T08:00:00Z',
            end_utc: '2026-10-13T09:00:00Z',
            tz: 'Europe/Zagreb',
            all_day: false,
            busy_status: 'busy',
            rrule: null,
            exceptions: [],
          },
          {
            start_utc: '2026-09-01T07:00:00Z',
            end_utc: '2026-09-01T07:15:00Z',
            tz: 'Europe/Zagreb',
            all_day: false,
            busy_status: 'busy',
            rrule: 'FREQ=WEEKLY',
            exceptions: [
              {
                recurrence_id: '2026-10-13T07:00:00Z',
                cancelled: false,
                start_utc: '2026-10-13T10:00:00Z',
                end_utc: '2026-10-13T10:15:00Z',
                all_day: null,
                busy_status: null,
              },
            ],
          },
        ],
      },
    ]);
    const text = JSON.stringify(sharers);
    for (const secret of [
      'Therapy',
      'Clinic',
      'private',
      'Standup',
      'Moved standup',
      'Lesson',
      'Bo (Google)',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('shows the sharing to the job’s owner only, and stops when the sharer revokes', async () => {
    const { owner, bo, job, token } = await setUp();
    await bo.shareFreeBusy(token);
    expect(await bo.listFreeBusy(job.id)).toEqual([]);
    await bo.unshareFreeBusy(token);
    expect(await bo.freeBusySharedAt(token)).toBeNull();
    expect(await owner.listFreeBusy(job.id)).toEqual([]);
  });

  it('shares through a live link only', async () => {
    const { owner, bo, job } = await setUp();
    const closed = (await owner.createLink(job.id, { ...link(), expires_at: earlier() }))!;
    expect(await bo.shareFreeBusy(closed.token)).toBeUndefined();
    expect(await bo.shareFreeBusy('nope')).toBeUndefined();
    expect(fake!.freeBusyShares).toEqual([]);
  });
});

describe('createInMemoryAvailabilityStore — sharing free/busy (#458)', () => {
  it('shares the dev user’s event times with a job, and stops on revoking', async () => {
    const jobs = createInMemoryScheduleJobStore();
    const event = {
      start_utc: '2026-10-13T08:00:00Z',
      end_utc: '2026-10-13T09:00:00Z',
      tz: 'UTC',
      all_day: false,
      busy_status: 'busy' as const,
      rrule: null,
      exceptions: [],
    };
    const asked: unknown[] = [];
    const store = createInMemoryAvailabilityStore(jobs, Date.now, {
      user_id: 'dev',
      display_name: 'Dev',
      email: 'dev@example.com',
      events: async (horizon) => {
        asked.push(horizon);
        return [event];
      },
    });
    const job = await jobs.createJob(spec);
    const { token } = (await store.createLink(job.id, link()))!;
    expect(await store.listFreeBusy(job.id)).toEqual([]);

    const sharedAt = await store.shareFreeBusy(token);
    expect(await store.listFreeBusy(job.id)).toEqual([
      {
        user_id: 'dev',
        display_name: 'Dev',
        email: 'dev@example.com',
        shared_at: sharedAt,
        events: [event],
      },
    ]);
    expect(asked).toEqual([horizon]);
    await store.unshareFreeBusy(token);
    expect(await store.freeBusySharedAt(token)).toBeNull();
  });
});
