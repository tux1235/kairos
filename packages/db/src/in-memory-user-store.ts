import type { SeedUser } from './seed.js';
import type { UserStore } from './user-store.js';

/** The dev-mode counterpart to `createInMemoryEventStore` — always returns the seed user. */
export function createInMemoryUserStore(user: SeedUser): UserStore {
  return {
    async getCurrentUser() {
      return { ok: true, value: user };
    },
  };
}
