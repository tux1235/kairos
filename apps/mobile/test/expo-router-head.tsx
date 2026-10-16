import type { ReactNode } from 'react';

/**
 * A stand-in for `expo-router/head`, aliased in by `vitest.config.ts`, for the same reason as
 * `expo-router` itself: the real module cannot be parsed here. The page's title lands in the
 * document's `<head>`, which no screen test reads; `page-title.test.ts` covers what it says.
 */
export default function Head(_props: { children?: ReactNode }) {
  return null;
}
