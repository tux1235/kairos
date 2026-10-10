import { afterEach, describe, expect, it } from 'vitest';
import {
  createInMemoryInvitationStore,
  createSupabaseGroupStore,
  createSupabaseInvitationStore,
  createSupabaseScheduleJobStore,
  type InvitationStore,
} from '../src/index.js';
import {
  makeServiceRoleToken,
  makeTestToken,
  startFakePostgrest,
  type FakePostgrest,
} from './helpers/fake-postgrest.js';

// #459: invitation emails (0023). Each behaviour runs against the in-memory store and the
// Supabase store over the PostgREST double, which carries 0023's ownership checks.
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

interface Setup {
  owner: InvitationStore;
  signedOut: InvitationStore;
  service: InvitationStore;
  groupId: string;
  jobId: string;
}

async function inMemory(): Promise<Setup> {
  const store = createInMemoryInvitationStore();
  return { owner: store, signedOut: store, service: store, groupId: 'group-1', jobId: 'job-1' };
}

async function supabase(): Promise<Setup> {
  fake = await startFakePostgrest([], []);
  const token = makeTestToken('user-a');
  const group = await createSupabaseGroupStore(fake.url, 'anon-key', token).createGroup('Team');
  const job = await createSupabaseScheduleJobStore(fake.url, 'anon-key', token).createJob(spec);
  return {
    owner: createSupabaseInvitationStore(fake.url, 'anon-key', token),
    signedOut: createSupabaseInvitationStore(fake.url, 'anon-key', 'anon-key'),
    service: createSupabaseInvitationStore(fake.url, 'service', makeServiceRoleToken()),
    groupId: group.id,
    jobId: job.id,
  };
}

const recipients = [
  { membership_id: null, email: 'Ana@Example.com' },
  { membership_id: null, email: 'bo@example.com' },
];

describe.each([
  ['in-memory', inMemory],
  ['supabase', supabase],
])('%s invitation store (#459)', (_name, make) => {
  it('queues one invitation per address, lower-cased, with an unsubscribe token', async () => {
    const { owner, groupId, jobId } = await make();
    const queued = (await owner.queueInvitations(groupId, {
      job_id: jobId,
      kind: 'availability_link',
      url: 'https://web.example/availability/t',
      recipients,
    }))!;
    expect(queued.map((each) => [each.email, each.status])).toEqual([
      ['ana@example.com', 'queued'],
      ['bo@example.com', 'queued'],
    ]);
    expect(queued[0]!.unsubscribe_token).toEqual(expect.any(String));

    await owner.recordSent(queued[0]!.id, 'msg-1');
    await owner.recordFailed(queued[1]!.id, 'Invalid `to` field');
    const listed = await owner.listInvitations(groupId);
    expect(listed.map((each) => [each.email, each.status, each.error]).sort()).toEqual([
      ['ana@example.com', 'sent', null],
      ['bo@example.com', 'failed', 'Invalid `to` field'],
    ]);
    expect(listed[0]).not.toHaveProperty('unsubscribe_token');
    expect(await owner.countSince('2000-01-01T00:00:00Z')).toBe(2);
    expect(await owner.countSince('2999-01-01T00:00:00Z')).toBe(0);
  });

  it('suppresses an address that unsubscribed, and one that bounced', async () => {
    const { owner, signedOut, service, groupId, jobId } = await make();
    const input = { job_id: jobId, kind: 'published_feed' as const, url: 'https://f', recipients };
    const [ana, bo] = (await owner.queueInvitations(groupId, input))!;
    expect(await signedOut.unsubscribe(ana!.unsubscribe_token)).toBe(true);
    expect(await signedOut.unsubscribe('nope')).toBe(false);

    await owner.recordSent(bo!.id, 'msg-2');
    expect(await service.recordEvent('msg-2', 'bounced', 'Mailbox does not exist')).toBe(true);
    // A late `delivered` never hides the bounce.
    expect(await service.recordEvent('msg-2', 'delivered', null)).toBe(true);
    expect(await service.recordEvent('msg-unknown', 'delivered', null)).toBe(false);
    expect((await owner.listInvitations(groupId)).find((each) => each.id === bo!.id)).toMatchObject(
      { status: 'bounced', error: 'Mailbox does not exist' },
    );

    const again = (await owner.queueInvitations(groupId, input))!;
    expect(again.map((each) => each.status)).toEqual(['suppressed', 'suppressed']);
  });
});

describe('createSupabaseInvitationStore — ownership (0023)', () => {
  it('queues nothing for someone else’s group or job, and lists none of theirs', async () => {
    const { owner, groupId, jobId } = await supabase();
    await owner.queueInvitations(groupId, {
      job_id: jobId,
      kind: 'published_feed',
      url: 'u',
      recipients,
    });
    const theirs = createSupabaseInvitationStore(fake!.url, 'anon-key', makeTestToken('user-b'));
    expect(
      await theirs.queueInvitations(groupId, {
        job_id: jobId,
        kind: 'published_feed',
        url: 'u',
        recipients,
      }),
    ).toBeUndefined();
    expect(await theirs.listInvitations(groupId)).toEqual([]);
    expect(await theirs.countSince('2000-01-01T00:00:00Z')).toBe(0);
  });

  it('lets only the service role record what became of an email', async () => {
    const { owner } = await supabase();
    await expect(owner.recordEvent('msg-1', 'bounced', null)).rejects.toThrow();
  });
});
