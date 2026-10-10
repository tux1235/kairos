import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createInMemoryNotificationStore,
  type FeedSubscriber,
  type NewPublishNotification,
  type NotificationStore,
  type PublishedFeed,
  type UnnotifiedVersion,
} from '@kairos/db';
import { buildApp } from '../src/app.js';
import type { EmailSender, OutgoingEmail } from '../src/email.js';
import {
  createExpoPushSender,
  describeChanges,
  notifySubscribers,
  type PushMessage,
  type PushResult,
  type PushSender,
} from '../src/publish-notifier.js';

// #460: telling a feed's subscribers about version n+1.
const names = {
  name: 'Mock exams',
  sessions: { maths: 'Maths', physics: 'Physics', chem: 'Chemistry' },
  rooms: { hall: 'Hall', lab: 'Lab 2' },
};
const at = (day: number, hour: number) => new Date(Date.UTC(2026, 8, day, hour - 2)).toISOString(); // 2026-09: Zagreb is UTC+2

const v1: PublishedFeed = {
  job_id: 'job-1',
  version: 1,
  published_at: at(1, 12),
  names,
  assignments: [
    { session_id: 'maths', start: at(8, 8), end: at(8, 10), resource_id: 'hall' },
    { session_id: 'chem', start: at(11, 10), end: at(11, 12), resource_id: 'hall' },
  ],
};
const v2: PublishedFeed = {
  ...v1,
  version: 2,
  assignments: [
    { session_id: 'maths', start: at(9, 8), end: at(9, 10), resource_id: 'lab' },
    { session_id: 'physics', start: at(10, 9), end: at(10, 11), resource_id: 'hall' },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('describeChanges', () => {
  it('names each moved, new and cancelled session in the job’s zone', () => {
    const { lines, summary } = describeChanges(v1, v2, 'Europe/Zagreb');
    expect(lines).toEqual([
      'Maths: Tue 8 Sept, 08:00 → Wed 9 Sept, 08:00, Hall → Lab 2',
      'New: Physics, Thu 10 Sept, 09:00',
      'Cancelled: Chemistry (was Fri 11 Sept, 10:00)',
    ]);
    expect(summary).toBe('1 session moved, 1 added, 1 cancelled.');
  });

  it('says so when nothing moved', () => {
    expect(describeChanges(v1, { ...v1, version: 2 }, 'Europe/Zagreb')).toEqual({
      lines: [],
      summary: 'Names or details changed; no session moved.',
    });
  });
});

function harness(subscribers: FeedSubscriber[], options: { pushFails?: PushResult } = {}) {
  const recorded: NewPublishNotification[] = [];
  const forgotten: string[] = [];
  const claimed: UnnotifiedVersion[] = [
    { job_id: 'job-1', version: 2, ics_feed_token: 'tok', names, tz: 'Europe/Zagreb' },
  ];
  const notifications: NotificationStore = {
    ...createInMemoryNotificationStore(),
    async claimUnnotified() {
      return claimed.splice(0);
    },
    async subscribers() {
      return subscribers;
    },
    async record(rows) {
      recorded.push(...rows);
    },
    async deletePushToken(token) {
      forgotten.push(token);
    },
  };
  const emails: OutgoingEmail[] = [];
  const email: EmailSender = {
    async send(batch) {
      emails.push(...batch);
      return batch.map((_, index) => ({ ok: true, id: `m${index}` }));
    },
  };
  const pushes: PushMessage[] = [];
  const push: PushSender = {
    async send(batch) {
      pushes.push(...batch);
      return batch.map(() => options.pushFails ?? { ok: true });
    },
  };
  const feeds = new Map([
    [1, v1],
    [2, v2],
  ]);
  const deps = {
    notifications,
    readFeed: async (_token: string, version: number) => feeds.get(version),
    email,
    push,
    linkBaseUrl: 'https://web.example',
  };
  return { deps, recorded, forgotten, emails, pushes };
}

const anaEmail: FeedSubscriber = {
  channel: 'email',
  email: 'ana@example.com',
  unsubscribe_token: 'u1',
  url: 'https://api.example/v1/feeds/tok.ics',
};
const boPhone: FeedSubscriber = {
  channel: 'push',
  user_id: 'user-b',
  token: 'ExponentPushToken[b]',
};

describe('notifySubscribers', () => {
  it('emails invited addresses and pushes to subscribed users, and records each', async () => {
    const { deps, recorded, emails, pushes } = harness([anaEmail, boPhone]);
    expect(await notifySubscribers(deps)).toBe(2);

    expect(emails[0]).toMatchObject({
      to: 'ana@example.com',
      subject: 'Schedule changed: Mock exams',
      unsubscribeUrl: 'https://api.example/v1/email/unsubscribe/u1',
    });
    expect(emails[0]!.text).toContain('Maths: Tue 8 Sept, 08:00 → Wed 9 Sept, 08:00');
    expect(emails[0]!.text).toContain('https://web.example/unsubscribe/u1');
    expect(pushes).toEqual([
      {
        to: 'ExponentPushToken[b]',
        title: 'Mock exams changed',
        body: '1 session moved, 1 added, 1 cancelled.',
        data: { kind: 'published_schedule', job_id: 'job-1', version: '2' },
      },
    ]);
    expect(recorded).toEqual([
      expect.objectContaining({ channel: 'email', email: 'ana@example.com', status: 'sent' }),
      expect.objectContaining({ channel: 'push', user_id: 'user-b', status: 'sent' }),
    ]);
  });

  it('records a refused push with its reason and forgets a token that is gone', async () => {
    const { deps, recorded, forgotten } = harness([boPhone], {
      pushFails: { ok: false, error: 'not registered', unregistered: true },
    });
    expect(await notifySubscribers(deps)).toBe(0);
    expect(recorded[0]).toMatchObject({ status: 'failed', error: 'not registered' });
    expect(forgotten).toEqual(['ExponentPushToken[b]']);
  });

  it('records every email failed, not silently dropped, when email isn’t configured', async () => {
    const { deps, recorded } = harness([anaEmail]);
    await notifySubscribers({ ...deps, email: undefined });
    expect(recorded[0]).toMatchObject({ status: 'failed', error: 'Email is not configured' });
  });

  it('tells nobody about a version with no previous one behind the same token', async () => {
    const { deps, recorded } = harness([anaEmail]);
    await notifySubscribers({
      ...deps,
      readFeed: async (_token, version) => (version === 2 ? v2 : undefined),
    });
    expect(recorded).toEqual([]);
  });
});

describe('createExpoPushSender', () => {
  it('reads each ticket, marking DeviceNotRegistered', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        data: [
          { status: 'ok', id: 't1' },
          { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetch);
    const message = { to: 'x', title: 't', body: 'b', data: {} };
    expect(await createExpoPushSender().send([message, message])).toEqual([
      { ok: true },
      { ok: false, error: 'gone', unregistered: true },
    ]);
    const [url] = fetch.mock.calls[0] as unknown as [string];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
  });
});

describe('push tokens and a job’s notifications (#460)', () => {
  it('registers and removes a token, and refuses a bad one', async () => {
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const put = (payload: object) =>
      app.inject({ method: 'PUT', url: '/v1/me/push-tokens', payload });
    expect((await put({ token: 'ExponentPushToken[a]', platform: 'ios' })).statusCode).toBe(204);
    expect((await put({ token: 'ExponentPushToken[a]', platform: 'web' })).statusCode).toBe(400);
    expect((await put({ platform: 'android' })).statusCode).toBe(400);
    const removed = await app.inject({
      method: 'DELETE',
      url: `/v1/me/push-tokens/${encodeURIComponent('ExponentPushToken[a]')}`,
    });
    expect(removed.statusCode).toBe(204);
  });

  it('lists a job’s notifications, and 404s a job that isn’t there', async () => {
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const job = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs?solve=false',
      payload: {
        horizon: { start: at(7, 0), end: at(12, 0), tz: 'Europe/Zagreb' },
        sessions: [],
        participants: [],
        objective: { kind: 'min_violations' },
      },
    });
    const id = job.json().data.id;
    const listed = await app.inject({
      method: 'GET',
      url: `/v1/schedule-jobs/${id}/notifications`,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().data).toEqual([]);
    const missing = await app.inject({
      method: 'GET',
      url: '/v1/schedule-jobs/00000000-0000-4000-8000-000000000000/notifications',
    });
    expect(missing.statusCode).toBe(404);
  });
});
