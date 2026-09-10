/**
 * A stand-in for `expo-secure-store`, aliased in by `vitest.config.ts`.
 *
 * The real package is the Keychain and the Android Keystore: it has no web implementation at all
 * and throws the moment it is called in a browser, so under jsdom every session write would fail
 * for a reason that has nothing to do with the code being tested.
 *
 * **It enforces the size limit rather than ignoring it**, which is the point of having it. The
 * reason `src/auth/secure-storage.ts` splits a session into pieces is that Android will not
 * reliably store a value past ~2048 bytes; a stub that happily swallowed a whole session would
 * make the one bug this file exists to prevent invisible until a real phone found it.
 */
const VALUE_LIMIT = 2048;

export const secureStoreState = {
  items: new Map<string, string>(),
  reset() {
    this.items.clear();
  },
};

export async function getItemAsync(key: string): Promise<string | null> {
  return secureStoreState.items.get(key) ?? null;
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  if (value.length > VALUE_LIMIT) {
    throw new Error(
      `SecureStore: value for "${key}" is ${value.length} bytes, past the ${VALUE_LIMIT}-byte limit`,
    );
  }
  secureStoreState.items.set(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  secureStoreState.items.delete(key);
}
