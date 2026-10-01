/**
 * Keep Kairos's activity alive through a system font size change (#421).
 *
 * Android restarts an activity on any configuration change it does not declare it handles, and
 * Expo's `MainActivity` does not declare `fontScale`. A font size change therefore remounted the
 * whole app: the text came back at the new size, but an open editor and its unsaved fields were
 * gone (seen on the emulator, 2026-10-01). Declared, the activity stays, React Native reports the
 * new scale, and `packages/ui`'s `Text` measures itself again (`useFontScaleMultiplierCap`).
 *
 * **This exists because `app.json` cannot express it.** There is no config key for an activity's
 * `configChanges`, so the generated manifest is edited instead.
 */

const ACTIVITY = '.MainActivity';
const FONT_SCALE = 'fontScale';

/**
 * Add `fontScale` to the main activity's `configChanges`, once. Mutates and returns the manifest.
 *
 * Pure, and exported on its own, so which element gets the change is tested without a build.
 */
function keepActivityOnFontScale(manifest) {
  for (const application of manifest.application ?? []) {
    for (const activity of application.activity ?? []) {
      if (activity.$?.['android:name'] !== ACTIVITY) continue;
      const changes = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
      if (!changes.includes(FONT_SCALE)) changes.push(FONT_SCALE);
      activity.$['android:configChanges'] = changes.join('|');
    }
  }
  return manifest;
}

/** The plugin. `expo/config-plugins` is required inside the call, as in `with-exact-alarm-max-sdk`. */
module.exports = function withFontScaleConfigChange(config) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { withAndroidManifest } = require('expo/config-plugins');
  return withAndroidManifest(config, (generated) => {
    keepActivityOnFontScale(generated.modResults.manifest);
    return generated;
  });
};

module.exports.keepActivityOnFontScale = keepActivityOnFontScale;
