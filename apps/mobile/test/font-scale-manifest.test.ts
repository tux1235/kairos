/**
 * The main activity survives a system font size change (#421).
 *
 * Without `fontScale` in its `configChanges`, Android restarts the activity and the app remounts,
 * losing an open editor's unsaved fields. Nothing here builds anything; the plugin's pure half
 * takes a parsed manifest and hands it back.
 */
import { describe, expect, it } from 'vitest';
import { keepActivityOnFontScale } from '../plugins/with-font-scale-config-change';

/** The shape `withAndroidManifest` hands a plugin: xml2js output, attributes under `$`. */
function manifest(...activities: Record<string, string>[]) {
  return { application: [{ activity: activities.map(($) => ({ $ })) }] };
}

/** What Expo 57 generates (`expo config --type introspect`, 2026-10-01). */
const GENERATED =
  'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize';

describe('keeping the main activity through a font size change', () => {
  it('adds fontScale to what the main activity already handles', () => {
    const parsed = keepActivityOnFontScale(
      manifest({ 'android:name': '.MainActivity', 'android:configChanges': GENERATED }),
    );

    expect(parsed.application[0].activity[0].$['android:configChanges']).toBe(
      `${GENERATED}|fontScale`,
    );
  });

  it('adds it once, however often prebuild runs', () => {
    const once = keepActivityOnFontScale(
      manifest({ 'android:name': '.MainActivity', 'android:configChanges': GENERATED }),
    );
    const twice = keepActivityOnFontScale(once);

    expect(twice.application[0].activity[0].$['android:configChanges']).toBe(
      `${GENERATED}|fontScale`,
    );
  });

  it('sets it on a main activity that declares nothing', () => {
    const parsed = keepActivityOnFontScale(manifest({ 'android:name': '.MainActivity' }));

    expect(parsed.application[0].activity[0].$['android:configChanges']).toBe('fontScale');
  });

  it('leaves every other activity alone', () => {
    const other = { 'android:name': 'expo.modules.devlauncher.DevLauncherActivity' };
    const parsed = keepActivityOnFontScale(manifest({ ...other }));

    expect(parsed.application[0].activity[0].$).toEqual(other);
  });

  it('survives a manifest with no application', () => {
    expect(() => keepActivityOnFontScale({} as ReturnType<typeof manifest>)).not.toThrow();
  });
});
