/**
 * The parts of `app.json` that decide behaviour no test in this repo can otherwise reach.
 *
 * Everything else about the client is verified through `react-native-web` — jsdom here, headless
 * Chromium for the visual passes. That path never reads `app.json`, so a native-only
 * configuration mistake is invisible to all of it, and the shipped `userInterfaceStyle: "light"`
 * proved the point: it silently pinned iOS and Android to the day board for the whole of P2
 * while every web pass stayed green.
 *
 * These are string assertions against a config file, not behavioural tests. They earn their
 * place because the behaviour they stand in for is only observable on hardware (NFR-1).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// `.href` rather than the `URL` itself: the DOM `URL` in this project's lib set is not the one
// `node:fs` and `node:url` are typed against, and the two are not assignable.
const config = JSON.parse(
  readFileSync(fileURLToPath(new URL('../app.json', import.meta.url).href), 'utf8'),
) as AppConfig;

interface AppConfig {
  expo: {
    userInterfaceStyle?: string;
    newArchEnabled?: boolean;
    android?: { package?: string; edgeToEdgeEnabled?: boolean };
    ios?: { bundleIdentifier?: string };
    extra?: { eas?: { projectId?: string } };
  };
}

describe('app.json', () => {
  it('lets the OS choose the board (FR-15)', () => {
    // `useColorScheme()` reports what the app declares it *supports*, not what the system is
    // set to. Pinned to "light", `ThemeProvider`'s `system` preference can never resolve to the
    // night board on a device — and the web target reads `matchMedia` instead, so no browser
    // pass can fail on it. Kairos ships two palettes; this is what makes the second one
    // reachable without the user opening Settings and choosing Dark by hand first.
    expect(config.expo.userInterfaceStyle).toBe('automatic');
  });

  it('draws under the system bars, which is what the safe-area insets are read for', () => {
    // The board applies `insets.top` itself (`app/index.tsx`). That only matters because the
    // app is edge-to-edge; turning this off would leave the inset padding stacked on top of a
    // system-reserved strip.
    expect(config.expo.android?.edgeToEdgeEnabled).toBe(true);
  });

  it('keeps the identifiers a device build is registered under', () => {
    // An EAS build's credentials are keyed to these. Changing one silently reissues the app as
    // a different install rather than an update.
    expect(config.expo.android?.package).toBe('app.kairos.client');
    expect(config.expo.ios?.bundleIdentifier).toBe('app.kairos.client');
    // And the EAS project the builds belong to. Losing this does not fail a build — it starts a
    // *new* project, on a fresh credential set, and the team's build history stops accruing
    // anywhere anyone is looking.
    expect(config.expo.extra?.eas?.projectId).toBe('e2806439-abe3-4b09-84de-a5f0ed7b322f');
  });
});
