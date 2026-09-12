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
const push = vi.fn();
const back = vi.fn();
const replace = vi.fn();

export const router = { push, back, replace };

/** The calls made since the last `resetNavigation()`. */
export function navigation() {
  return { push, back, replace };
}

export function resetNavigation() {
  push.mockClear();
  back.mockClear();
  replace.mockClear();
}
