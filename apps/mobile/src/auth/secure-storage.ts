/**
 * Where the Supabase session lives on the device (#73, FR-1, SSD §12.2).
 *
 * The session is a bearer token: anything holding it *is* the account until it expires, so it
 * belongs in the Keychain / Android Keystore rather than in AsyncStorage, whose contents are
 * readable on a rooted or jailbroken phone and are swept into some device backups.
 *
 * **Why this file exists at all, rather than handing `expo-secure-store` straight to
 * supabase-js.** SecureStore is a small-value store: Android's implementation warns above 2048
 * bytes and is not guaranteed to store more. A Supabase session is an access JWT, a refresh
 * token and the user object serialised together — comfortably past that on a real account, and
 * *variably* past it, so the failure would arrive in the field rather than in a test. Storing it
 * whole is the bug; splitting it is the fix. The count lives under the caller's own key and the
 * pieces under `key.0`, `key.1`, … , which are the characters SecureStore accepts in a key.
 *
 * **The write order is the interesting part.** The count is deleted first and written last, so a
 * process killed mid-write leaves no count at all — which reads back as "no session", i.e. a
 * sign-in screen. Writing the count first would leave it pointing at a mix of new and stale
 * chunks: a session that deserialises into something that is not one, which supabase-js would
 * carry as a live login that every request then 401s on.
 */

/** The slice of `expo-secure-store` used here. A parameter so the tests can watch it. */
export interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** What supabase-js asks of a storage backend (`SupportedStorage`). */
export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * Comfortably inside Android's 2048-byte ceiling. The margin is for the key's own overhead and
 * for the fact that the limit is on the encrypted value, which is longer than the plaintext.
 */
const CHUNK_SIZE = 1536;

function split(value: string): string[] {
  if (value === '') return [''];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += CHUNK_SIZE) chunks.push(value.slice(i, i + CHUNK_SIZE));
  return chunks;
}

/** How many pieces the value under `key` was last stored in; 0 for "nothing is there". */
async function chunkCount(store: SecureStoreLike, key: string): Promise<number> {
  const stored = Number(await store.getItemAsync(key));
  return Number.isInteger(stored) && stored > 0 ? stored : 0;
}

export function createChunkedStorage(store: SecureStoreLike): SessionStorage {
  async function removeItem(key: string): Promise<void> {
    const count = await chunkCount(store, key);
    await store.deleteItemAsync(key);
    for (let i = 0; i < count; i += 1) await store.deleteItemAsync(`${key}.${i}`);
  }

  return {
    async getItem(key) {
      const count = await chunkCount(store, key);
      if (count === 0) return null;

      const chunks: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const chunk = await store.getItemAsync(`${key}.${i}`);
        // A missing piece is a half-written or half-wiped session, and there is no honest way to
        // repair it: hand back "signed out" and take the remains with us so the next write starts
        // from a clean slate rather than reviving a stale chunk.
        if (chunk === null) {
          await removeItem(key);
          return null;
        }
        chunks.push(chunk);
      }
      return chunks.join('');
    },

    async setItem(key, value) {
      const chunks = split(value);
      const previous = await chunkCount(store, key);

      await store.deleteItemAsync(key);
      for (const [index, chunk] of chunks.entries()) {
        await store.setItemAsync(`${key}.${index}`, chunk);
      }
      // Anything the last value needed and this one does not. Left behind they would be read as
      // part of a longer future value.
      for (let i = chunks.length; i < previous; i += 1) await store.deleteItemAsync(`${key}.${i}`);
      await store.setItemAsync(key, String(chunks.length));
    },

    removeItem,
  };
}
