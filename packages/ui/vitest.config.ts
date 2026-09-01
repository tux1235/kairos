import { defineConfig } from 'vitest/config';

/**
 * Components are rendered through `react-native-web`, the same path the app's web target
 * already takes (ADR-004), so the harness needs no native mocks and no Flow transform.
 *
 * What this buys and what it does not: these tests verify component *behaviour* — the props
 * that reach the host element, accessibility wiring, and what the tree renders for a given
 * grid. They do **not** verify native layout. A regression that only shows up on iOS or
 * Android will not be caught here; that is what the P2 device pass is for (NFR-1).
 *
 * Pure-logic suites keep the default node environment. Component suites opt in with a
 * `@vitest-environment jsdom` docblock, so the DOM is only built where it is actually used.
 */
export default defineConfig({
  resolve: {
    alias: [{ find: /^react-native$/, replacement: 'react-native-web' }],
  },
  test: {
    // `react-native-web` ships untranspiled JSX-free ESM, but its package entry is CJS —
    // Vite needs it pre-bundled rather than externalised.
    server: { deps: { inline: ['react-native-web'] } },
  },
});
