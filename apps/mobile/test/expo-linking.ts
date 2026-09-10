/**
 * A stand-in for `expo-linking`, aliased in by `vitest.config.ts`.
 *
 * Deep links are the OS handing a URL to a running app, and jsdom is not an OS. `linkingState`
 * is that seam: a test calls `open()` where a phone would open a magic link, and
 * `AuthProvider`'s `useURL` sees it exactly as it would on a device.
 *
 * The scheme matches `app.json`'s, so what tests read is the link a store build would produce
 * rather than a dev client's `exp://…/--/` shape.
 */
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let current: string | null = null;

export const linkingState = {
  /** What the OS has handed the app, as a device would. */
  open(url: string) {
    current = url;
    for (const listener of listeners) listener();
  },
  reset() {
    current = null;
    for (const listener of listeners) listener();
  },
};

export function createURL(path: string): string {
  return `kairos://${path}`;
}

export function useURL(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => current,
  );
}
