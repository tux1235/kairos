/**
 * The one value the client repeats, and the check that keeps the two copies honest.
 *
 * `notifications.ts` has to name the application id in the intent that opens a notification
 * channel's settings (#49). It cannot read it back from `expo-constants`, which wants `__DEV__`
 * and a native module proxy that do not exist under this harness — so the string is written out,
 * and this reads `app.json` to make sure it still says the same thing. Renaming the package is
 * then a failing test rather than a button that opens nothing.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface AppConfig {
  expo: { android: { package: string }; ios: { bundleIdentifier: string } };
}

const config = JSON.parse(
  readFileSync(fileURLToPath(new URL('../app.json', import.meta.url).href), 'utf8'),
) as AppConfig;

describe('the application id', () => {
  it('is the same in app.json and in the intent that uses it', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../src/notifications.ts', import.meta.url).href),
      'utf8',
    );
    const declared = /const APPLICATION_ID = '([^']+)'/.exec(source)?.[1];

    expect(declared).toBe(config.expo.android.package);
  });

  it('is the same on both platforms, so one product is one identity', () => {
    expect(config.expo.ios.bundleIdentifier).toBe(config.expo.android.package);
  });
});
