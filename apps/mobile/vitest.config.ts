import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);
const svgRoot = path.dirname(require.resolve('react-native-svg/package.json'));

/**
 * The screen harness for `apps/mobile`, mirroring `packages/ui`'s: screens render through
 * `react-native-web`, the same path the app's web target already takes (ADR-004). Ten packages
 * are stubbed — `test/safe-area-context.tsx`, `test/expo-router.tsx` (and its `head`),
 * `test/expo-notifications.ts`, `test/alarm-channel.ts`, `test/expo-secure-store.ts`,
 * `test/expo-linking.ts`, `test/expo-web-browser.ts` and the three file modules #72 brought
 * (`test/expo-document-picker.ts`, `test/expo-file-system.ts`, `test/expo-sharing.ts`), and
 * `test/expo-clipboard.ts` for #365's Copy link, and `test/expo-task-manager.ts` and
 * `test/expo-background-task.ts` for #548's background scan — for much the same reason: the first two are loaded through Node
 * before any Vite transform reaches them, and the rest are native modules whose work does
 * nothing at all in a browser, which is indistinguishable from never being called — or, in the
 * case of the Keychain and the system browser, throws outright. Each stub substitutes
 * only the *source* of a value or the navigator itself, never the screen's use of it, so a
 * dropped inset or a missing `push` is still a failing test.
 *
 * Why this exists at all: `packages/ui` is well covered, but view switching, paging and the
 * week-start snap live in `app/(app)/index.tsx` and had no automated guard. That was not theoretical —
 * the week view's Prev/Next were a silent no-op on any screen under 600dp, because the anchor
 * was re-derived every render, and only a browser pass caught it. `calendar-screen.test.tsx`
 * pins that behaviour down.
 *
 * What it does *not* buy is native layout: an iOS- or Android-only regression still needs the
 * P2 device pass (NFR-1).
 */
export default defineConfig({
  resolve: {
    extensions: ['.web.js', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      // As in `packages/ui`: the package entry is the native build, the web drawing is `.web.js`.
      {
        find: /^react-native-svg$/,
        replacement: path.join(svgRoot, 'lib/module/ReactNativeSVG.web.js'),
      },
      {
        find: /^react-native-safe-area-context$/,
        replacement: new URL('./test/safe-area-context.tsx', import.meta.url).pathname,
      },
      {
        find: /^expo-router$/,
        replacement: new URL('./test/expo-router.tsx', import.meta.url).pathname,
      },
      {
        find: /^expo-router\/head$/,
        replacement: new URL('./test/expo-router-head.tsx', import.meta.url).pathname,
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
        find: /^expo-crypto$/,
        replacement: new URL('./test/expo-crypto.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-web-browser$/,
        replacement: new URL('./test/expo-web-browser.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-apple-authentication$/,
        replacement: new URL('./test/expo-apple-authentication.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-document-picker$/,
        replacement: new URL('./test/expo-document-picker.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-file-system$/,
        replacement: new URL('./test/expo-file-system.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-sharing$/,
        replacement: new URL('./test/expo-sharing.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-clipboard$/,
        replacement: new URL('./test/expo-clipboard.ts', import.meta.url).pathname,
      },
      // #548's background scan: the OS's scheduler, which a browser doesn't have.
      {
        find: /^expo-task-manager$/,
        replacement: new URL('./test/expo-task-manager.ts', import.meta.url).pathname,
      },
      {
        find: /^expo-background-task$/,
        replacement: new URL('./test/expo-background-task.ts', import.meta.url).pathname,
      },
      // The one alias that substitutes a *real* implementation rather than a stub. `@powersync/node`
      // and `@powersync/react-native` are both thin drivers over the same `@powersync/common@2.2.1`
      // and `@powersync/shared-internals@1.2.0`, and take the same constructor — so `schema.ts`,
      // `mapping.ts` and `system.ts` compile against either unchanged, and the SQL in this suite is
      // executed by a real SQLite rather than asserted against a hand-written fake. What it does not
      // buy is the native driver: `op-sqlite` is a different one, so a driver-specific bug still
      // needs the device pass, the same caveat this file's header states about native layout.
      {
        find: /^@powersync\/react-native$/,
        replacement: '@powersync/node',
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
    server: { deps: { inline: ['react-native-web', 'react-native-svg'] } },
    setupFiles: ['./test/setup.ts'],
  },
});
