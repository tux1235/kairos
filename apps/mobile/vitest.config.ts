import { defineConfig } from 'vitest/config';

/**
 * The screen harness for `apps/mobile`, mirroring `packages/ui`'s: screens render through
 * `react-native-web`, the same path the app's web target already takes (ADR-004). Seven packages
 * are stubbed — `test/safe-area-context.tsx`, `test/expo-router.tsx`,
 * `test/expo-notifications.ts`, `test/alarm-channel.ts`, `test/expo-secure-store.ts`,
 * `test/expo-linking.ts` and `test/expo-web-browser.ts` — for much the same reason: the first two are loaded through Node
 * before any Vite transform reaches them, and the rest are native modules whose work does
 * nothing at all in a browser, which is indistinguishable from never being called — or, in the
 * case of the Keychain and the system browser, throws outright. Each stub substitutes
 * only the *source* of a value or the navigator itself, never the screen's use of it, so a
 * dropped inset or a missing `push` is still a failing test.
 *
 * Why this exists at all: `packages/ui` is well covered, but view switching, paging and the
 * week-start snap live in `app/index.tsx` and had no automated guard. That was not theoretical —
 * the week view's Prev/Next were a silent no-op on any screen under 600dp, because the anchor
 * was re-derived every render, and only a browser pass caught it. `calendar-screen.test.tsx`
 * pins that behaviour down.
 *
 * What it does *not* buy is native layout: an iOS- or Android-only regression still needs the
 * P2 device pass (NFR-1).
 */
export default defineConfig({
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      {
        find: /^react-native-safe-area-context$/,
        replacement: new URL('./test/safe-area-context.tsx', import.meta.url).pathname,
      },
      {
        find: /^expo-router$/,
        replacement: new URL('./test/expo-router.tsx', import.meta.url).pathname,
      },
      {
        find: /^expo-notifications$/,
        replacement: new URL('./test/expo-notifications.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-secure-store$/,
        replacement: new URL('./test/expo-secure-store.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-linking$/,
        replacement: new URL('./test/expo-linking.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-web-browser$/,
        replacement: new URL('./test/expo-web-browser.ts', import.meta.url).pathname,
      },
      {
        find: /^\.\.\/modules\/alarm-channel$/,
        replacement: new URL('./test/alarm-channel.ts', import.meta.url).pathname,
      },
    ],
  },
  test: {
    // `react-native-web` ships untranspiled JSX-free ESM, but its package entry is CJS —
    // Vite needs it pre-bundled rather than externalised.
    server: { deps: { inline: ['react-native-web'] } },
    setupFiles: ['./test/setup.ts'],
  },
});
