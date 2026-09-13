import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';

/**
 * A stand-in for `expo-router`, aliased in by `vitest.config.ts`.
 *
 * The real package cannot be parsed here: Vitest loads it through Node before the Vite transform
 * sees it, and it throws on the first type-only export it meets. `react-native-safe-area-context`
 * is stubbed for the same class of reason and the same trade applies — what is substituted is
 * only the *navigator*, never the screen's use of it.
 *
 * So `push` and `back` are spies rather than no-ops. A screen still has to call the right one
 * with the right route, and `navigation()` is how a test reads that back — which makes "Search
 * goes to the search screen" a real assertion rather than a press with nothing on the other end
 * of it. What it cannot cover is the navigation itself: that the route exists, that it is
 * registered without a tab entry, and that Back returns to the board are the device pass's, and
 * the web export's, to show.
 */
/**
 * The current route's search params, as the one piece of router *state* a screen reads.
 *
 * `replace` with a query string sets them and `setParams` merges into them, so a provider that
 * sends the reader to `/settings?signIn=refused` is seen by the Settings screen the way it would
 * be on a device. Which route is on top is still not modelled.
 */
let params: Record<string, string | undefined> = {};
const paramListeners = new Set<() => void>();

function publish(next: Record<string, string | undefined>) {
  params = next;
  for (const listener of paramListeners) listener();
}

const push = vi.fn();
const back = vi.fn();
const replace = vi.fn((href: string) => {
  const query = href.split('?')[1];
  publish(query === undefined ? {} : Object.fromEntries(new URLSearchParams(query)));
});
const setParams = vi.fn((next: Record<string, string | undefined>) =>
  publish({ ...params, ...next }),
);

export const router = { push, back, replace, setParams };

export function useLocalSearchParams<T>(): T {
  return useSyncExternalStore(
    (listener) => {
      paramListeners.add(listener);
      return () => paramListeners.delete(listener);
    },
    () => params,
    () => params,
  ) as T;
}

/** The calls made since the last `resetNavigation()`. */
export function navigation() {
  return { push, back, replace, setParams };
}

export function resetNavigation() {
  push.mockClear();
  back.mockClear();
  replace.mockClear();
  setParams.mockClear();
  params = {};
}
