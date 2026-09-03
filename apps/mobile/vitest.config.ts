import { defineConfig } from 'vitest/config';

/**
 * The screen harness for `apps/mobile`, mirroring `packages/ui`'s: screens render through
 * `react-native-web`, the same path the app's web target already takes (ADR-004). One native
 * module is stubbed — see `test/safe-area-context.tsx` for why, and for what that does and does
 * not cost.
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
    ],
  },
  test: {
    // `react-native-web` ships untranspiled JSX-free ESM, but its package entry is CJS —
    // Vite needs it pre-bundled rather than externalised.
    server: { deps: { inline: ['react-native-web'] } },
    setupFiles: ['./test/setup.ts'],
  },
});
