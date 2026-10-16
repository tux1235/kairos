import { Children, isValidElement, useEffect, useSyncExternalStore } from 'react';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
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
const navigate = vi.fn();
const back = vi.fn();
const replace = vi.fn((href: string) => {
  const query = href.split('?')[1];
  publish(query === undefined ? {} : Object.fromEntries(new URLSearchParams(query)));
});
const setParams = vi.fn((next: Record<string, string | undefined>) =>
  publish({ ...params, ...next }),
);

export const router = { push, navigate, back, replace, setParams };

/**
 * The tab bar's destinations as the shell registers them, read back with `tabScreens()`.
 *
 * Nothing is drawn: what a test can hold the shell to is the options each tab is given, such as
 * Settings returning to its root when it is left (#592). That the navigator honours them is the
 * device pass's to show.
 */
let screens: { name: string; options?: Record<string, unknown> }[] = [];

function TabScreen(_props: { name: string; options?: Record<string, unknown> }) {
  return null;
}

function TabsNavigator({ children }: { children?: ReactNode }) {
  screens = Children.toArray(children)
    .filter((child): child is ReactElement<ComponentProps<typeof TabScreen>> =>
      isValidElement(child),
    )
    .map((child) => ({ name: child.props.name, options: child.props.options }));
  return null;
}

export const Tabs = Object.assign(TabsNavigator, { Screen: TabScreen });

export function tabScreens() {
  return screens;
}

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
  return { push, navigate, back, replace, setParams };
}

export function resetNavigation() {
  push.mockClear();
  navigate.mockClear();
  back.mockClear();
  replace.mockClear();
  setParams.mockClear();
  params = {};
}

/** The screen is always the one in focus here: the effect runs as a plain effect would. */
export function useFocusEffect(effect: () => undefined | void | (() => void)) {
  useEffect(effect, [effect]);
}

/** Which route is on top is not modelled (above): every screen here is the board's. */
export function usePathname(): string {
  return '/';
}
