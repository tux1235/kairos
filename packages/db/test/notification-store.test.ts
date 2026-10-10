import { afterEach, describe, expect, it } from 'vitest';
import { createSupabaseNotificationStore, createSupabaseScheduleJobStore } from '../src/index.js';
import {
  makeServiceRoleToken,
  makeTestToken,
  startFakePostgrest,
  type FakePostgrest,
} from './helpers/fake-postgrest.js';

// #460: push tokens, the sweep's claims and subscribers, and the owner's view of what was sent
// (0024), over the PostgREST double.
const spec = {
  horizon: { start: '2026-11-02T00:00:00Z', end: '2026-11-07T00:00:00Z', tz: 'Europe/Zagreb' },
  sessions: [],
  participants: [],
  objective: { kind: 'min_violations' },
};

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

async function setup() {
  fake = await startFakePostgrest([], []);
  const store = (sub: string) =>
    createSupabaseNotificationStore(fake!.url, 'anon-key', makeTestToken(sub));
  const service = createSupabaseNotificationStore(fake.url, 'service', makeServiceRoleToken());
  const job = await createSupabaseScheduleJobStore(
    fake.url,
    'anon-key',
    makeTestToken('owner'),
  ).createJob(spec);
  return { fake, store, service, jobId: job.id };
}

describe('createSupabaseNotificationStore (#460)', () => {
  it('moves a token to whoever registers it last, and deletes only the caller’s', async () => {
    const { fake, store } = await setup();
    await store('user-a').registerPushToken('ExponentPushToken[x]', 'ios');
    await store('user-b').registerPushToken('ExponentPushToken[x]', 'android');
    expect(fake.pushTokens).toEqual([
      expect.objectContaining({ user_id: 'user-b', platform: 'android' }),
    ]);
    await store('user-a').deletePushToken('ExponentPushToken[x]');
    expect(fake.pushTokens).toHaveLength(1);
    await store('user-b').deletePushToken('ExponentPushToken[x]');
    expect(fake.pushTokens).toHaveLength(0);
  });

  it('claims each unnotified version once, with its job’s zone', async () => {
    const { fake, service, jobId } = await setup();
    fake.publishedSchedules.push({
      id: 'p2',
      job_id: jobId,
      version: 2,
      ics_feed_token: 'tok',
      names: { name: 'Exams', sessions: {}, rooms: {} },
      revoked_at: null,
      notified_at: null,
    });
    expect(await service.claimUnnotified(10)).toEqual([
      {
        job_id: jobId,
        version: 2,
        ics_feed_token: 'tok',
        names: { name: 'Exams', sessions: {}, rooms: {} },
        tz: 'Europe/Zagreb',
      },
    ]);
    expect(await service.claimUnnotified(10)).toEqual([]);
  });

  it('finds the invited addresses and the subscribed users’ devices', async () => {
    const { fake, store, service, jobId } = await setup();
    fake.emailInvitations.push({
      id: 'i1',
      job_id: jobId,
      kind: 'published_feed',
      email: 'ana@example.com',
      url: 'https://api.example/v1/feeds/tok.ics',
      status: 'delivered',
      unsubscribe_token: 'u1',
    });
    fake.calendars.push({
      id: 'cal-b',
      owner_id: 'user-b',
      source: 'ics',
      feed_url: 'https://api.example/v1/feeds/tok.ics',
    });
    await store('user-b').registerPushToken('ExponentPushToken[b]', 'ios');
    await store('user-c').registerPushToken('ExponentPushToken[c]', 'ios');

    expect(await service.subscribers(jobId, 'tok')).toEqual([
      {
        channel: 'email',
        email: 'ana@example.com',
        unsubscribe_token: 'u1',
        url: 'https://api.example/v1/feeds/tok.ics',
      },
      { channel: 'push', user_id: 'user-b', token: 'ExponentPushToken[b]' },
    ]);
    await expect(store('owner').subscribers(jobId, 'tok')).rejects.toThrow();
  });

  it('records notifications as the service role, shown to the job’s owner only', async () => {
    const { store, service, jobId } = await setup();
    const row = {
      job_id: jobId,
      version: 2,
      channel: 'email' as const,
      email: 'ana@example.com',
      user_id: null,
      status: 'failed' as const,
      error: 'Email is not configured',
    };
    await expect(store('owner').record([row])).rejects.toThrow();
    await service.record([row]);
    expect(await store('owner').listNotifications(jobId)).toEqual([expect.objectContaining(row)]);
    expect(await store('someone-else').listNotifications(jobId)).toEqual([]);
  });
});
