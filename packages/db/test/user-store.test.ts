import { afterEach, describe, expect, it } from 'vitest';
import { createSupabaseUserStore } from '../src/user-store.js';
import { createInMemoryUserStore } from '../src/in-memory-user-store.js';
import { startFakePostgrest, makeTestToken, type FakePostgrest } from './helpers/fake-postgrest.js';
import { seedUser } from '../src/seed.js';

const userA = 'user-a';

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

describe('createInMemoryUserStore', () => {
  it('always returns the seed user', async () => {
    const store = createInMemoryUserStore(seedUser);
    const result = await store.getCurrentUser();
    expect(result).toEqual({ ok: true, value: seedUser });
  });
});

describe('createSupabaseUserStore', () => {
  it("returns the caller's own profile — RLS scoping, not a client-side filter", async () => {
    fake = await startFakePostgrest(
      [],
      [],
      [
        {
          id: userA,
          email: 'a@example.com',
          display_name: 'A',
          home_tz: 'Europe/Zagreb',
          tier: 'free',
        },
        {
          id: 'user-b',
          email: 'b@example.com',
          display_name: 'B',
          home_tz: 'UTC',
          tier: 'free',
        },
      ],
    );
    const store = createSupabaseUserStore(fake.url, 'anon-key', makeTestToken(userA));
    const result = await store.getCurrentUser();
    expect(result).toEqual({
      ok: true,
      value: {
        id: userA,
        email: 'a@example.com',
        display_name: 'A',
        home_tz: 'Europe/Zagreb',
        tier: 'free',
      },
    });
  });

  it('reports not_found for a caller signed in but with no app_user row yet', async () => {
    fake = await startFakePostgrest([], [], []);
    const store = createSupabaseUserStore(fake.url, 'anon-key', makeTestToken(userA));
    const result = await store.getCurrentUser();
    expect(result).toEqual({ ok: false, error: 'not_found' });
  });
});
