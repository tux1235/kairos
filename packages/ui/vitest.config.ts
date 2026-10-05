import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);
const svgRoot = path.dirname(require.resolve('react-native-svg/package.json'));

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
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      // `react-native-svg`'s package entry is its native build. Its web drawing is the
      // `.web.js` siblings, which Metro picks on the web target and Vite only picks when asked.
      {
        find: /^react-native-svg$/,
        replacement: path.join(svgRoot, 'lib/module/ReactNativeSVG.web.js'),
      },
    ],
    extensions: ['.web.js', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
  },
  test: {
    // `react-native-web` ships untranspiled JSX-free ESM, but its package entry is CJS —
    // Vite needs it pre-bundled rather than externalised.
    server: { deps: { inline: ['react-native-web', 'react-native-svg'] } },
  },
});
