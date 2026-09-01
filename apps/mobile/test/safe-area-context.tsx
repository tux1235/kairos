import type { ReactNode } from 'react';

/**
 * A stand-in for `react-native-safe-area-context`, aliased in by `vitest.config.ts`.
 *
 * The real package cannot be loaded here: its entry resolves to the *native* provider, whose
 * codegen specs import Flow-typed React Native source, and Vitest loads the package through
 * Node's own CJS loader before any Vite alias or transform can redirect it to the `.web` build
 * the browser actually runs. Mocking it is what the library's own testing guidance recommends.
 *
 * What is substituted is only the *source* of the insets. The screen still reads them through
 * the same hook and still has to apply them, so a dropped inset is still a failing test — and
 * the values below are a notched phone's, never zero, so an inset that goes missing changes the
 * number rather than hiding in it.
 */
export const TEST_INSETS = { top: 47, left: 0, right: 0, bottom: 34 } as const;

export function SafeAreaProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useSafeAreaInsets() {
  return TEST_INSETS;
}
