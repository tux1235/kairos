/**
 * Where the session sits between launches (#73, FR-1, SSD §12.2).
 *
 * The whole reason `src/auth/secure-storage.ts` exists is that a Supabase session does not fit
 * in a SecureStore value: Android will not reliably keep one past ~2048 bytes, and a session
 * carrying two JWTs and a user object is past it on any real account. So the first case here is
 * a session of a realistic size going in and coming back out **byte for byte** — through a store
 * that refuses an oversized value the way a phone does, which is what makes that assertion mean
 * anything.
 *
 * The rest are the failure shapes that turn "signed in" into something worse than "signed out":
 * a write interrupted halfway, and a value that shrank leaving the tail of a longer one behind.
 * Both would deserialise into a session that is not one — a live login every request then 401s
 * on — where returning null merely asks the person to sign in again.
 */
import { describe, expect, it } from 'vitest';
import { createChunkedStorage, type SecureStoreLike } from '../src/auth/secure-storage';
import * as secureStore from './expo-secure-store';
import { secureStoreState } from './expo-secure-store';

const KEY = 'sb-project-auth-token';

/** About the size of a real session: two JWTs and a user object, serialised. */
const SESSION = JSON.stringify({
  access_token: 'a'.repeat(900),
  refresh_token: 'r'.repeat(48),
  expires_at: 1_800_000_000,
  user: {
    id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11',
    email: 'dev@kairos.app',
    meta: 'm'.repeat(1200),
  },
});

/** A store that fails on the nth write, standing in for the process being killed mid-write. */
function failingAfter(writes: number): SecureStoreLike {
  let seen = 0;
  return {
    ...secureStore,
    async setItemAsync(key, value) {
      seen += 1;
      if (seen > writes) throw new Error('interrupted');
      return secureStore.setItemAsync(key, value);
    },
  };
}

describe('the session in secure storage', () => {
  it('round-trips a session too large for a single SecureStore value', async () => {
    const storage = createChunkedStorage(secureStore);
    expect(SESSION.length).toBeGreaterThan(2048);

    await storage.setItem(KEY, SESSION);

    expect(await storage.getItem(KEY)).toBe(SESSION);
  });

  it('reads back nothing when nothing was written', async () => {
    expect(await createChunkedStorage(secureStore).getItem(KEY)).toBeNull();
  });

  it('round-trips the empty string, rather than losing it as absence', async () => {
    const storage = createChunkedStorage(secureStore);
    await storage.setItem(KEY, '');
    expect(await storage.getItem(KEY)).toBe('');
  });

  it('forgets the session on removal, pieces and all', async () => {
    const storage = createChunkedStorage(secureStore);
    await storage.setItem(KEY, SESSION);

    await storage.removeItem(KEY);

    expect(await storage.getItem(KEY)).toBeNull();
    expect(secureStoreState.items.size).toBe(0);
  });

  it('reads a write that was interrupted as signed out, not as a broken session', async () => {
    const storage = createChunkedStorage(secureStore);
    await storage.setItem(KEY, SESSION);

    // A second sign-in that dies after one chunk. The count is deleted before any chunk is
    // written, so what is on the device now is one new piece and the tail of the old session.
    const interrupted = createChunkedStorage(failingAfter(1));
    await expect(
      interrupted.setItem(KEY, JSON.stringify({ access_token: 'b'.repeat(2000) })),
    ).rejects.toThrow();

    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('does not read the tail of a longer session that came before', async () => {
    const storage = createChunkedStorage(secureStore);
    await storage.setItem(KEY, SESSION);

    const shorter = JSON.stringify({ access_token: 'b'.repeat(100) });
    await storage.setItem(KEY, shorter);

    expect(await storage.getItem(KEY)).toBe(shorter);
    // And the pieces the long one needed are gone, not merely unread: the count and one chunk.
    expect(secureStoreState.items.size).toBe(2);
  });

  it('recovers when a piece has gone missing underneath it', async () => {
    const storage = createChunkedStorage(secureStore);
    await storage.setItem(KEY, SESSION);

    secureStoreState.items.delete(`${KEY}.1`);

    expect(await storage.getItem(KEY)).toBeNull();
    // Cleared rather than left half there, so the next sign-in does not inherit a stale chunk.
    expect(secureStoreState.items.size).toBe(0);
  });
});
