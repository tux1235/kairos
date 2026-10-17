import { afterEach, describe, expect, it } from 'vitest';
import {
  createInMemorySubscriptionStore,
  createSupabaseSubscriptionStore,
} from '../src/subscription-store.js';
import { startFakePostgrest, makeTestToken, type FakePostgrest } from './helpers/fake-postgrest.js';

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

const future = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

describe('createInMemorySubscriptionStore', () => {
  it('is Free, no subscription, unless given one', async () => {
    expect(await createInMemorySubscriptionStore().listActiveSubscriptions()).toEqual([]);
  });
});

describe('createSupabaseSubscriptionStore', () => {
  it("answers the caller's own subscriptions in force, and nobody else's", async () => {
    fake = await startFakePostgrest([], []);
    fake.subscriptions.push(
      {
        id: 's1',
        user_id: 'user-a',
        group_id: null,
        plan: 'personal',
        source: 'app_store',
        renews_at: future,
        ends_at: future,
      },
      {
        id: 's2',
        user_id: 'user-a',
        group_id: null,
        plan: 'lifetime',
        source: 'manual',
        renews_at: null,
        ends_at: past,
      },
      {
        id: 's3',
        user_id: 'user-b',
        group_id: null,
        plan: 'lifetime',
        source: 'manual',
        renews_at: null,
        ends_at: null,
      },
    );
    const store = createSupabaseSubscriptionStore(fake.url, 'anon', makeTestToken('user-a'));
    expect(await store.listActiveSubscriptions()).toEqual([
      { plan: 'personal', source: 'app_store', renews_at: future, ends_at: future, group_id: null },
    ]);
  });

  it("answers a group's subscription to its members and its creator", async () => {
    fake = await startFakePostgrest([], []);
    fake.groups.push({ id: 'g1', created_by: 'coordinator', name: 'School' });
    fake.memberships.push({ id: 'm1', group_id: 'g1', user_id: 'pupil', name: 'Pupil' });
    fake.subscriptions.push({
      id: 's1',
      user_id: null,
      group_id: 'g1',
      plan: 'organisation',
      source: 'stripe',
      renews_at: future,
      ends_at: future,
    });
    const expected = [
      {
        plan: 'organisation',
        source: 'stripe',
        renews_at: future,
        ends_at: future,
        group_id: 'g1',
      },
    ];
    for (const who of ['pupil', 'coordinator']) {
      const store = createSupabaseSubscriptionStore(fake.url, 'anon', makeTestToken(who));
      expect(await store.listActiveSubscriptions()).toEqual(expected);
    }
    const outsider = createSupabaseSubscriptionStore(fake.url, 'anon', makeTestToken('outsider'));
    expect(await outsider.listActiveSubscriptions()).toEqual([]);
  });
});
