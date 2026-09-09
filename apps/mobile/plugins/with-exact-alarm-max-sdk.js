/**
 * Cap `SCHEDULE_EXACT_ALARM` at Android 12L, where it stops being the right permission.
 *
 * Kairos declares two exact-alarm permissions and needs both, for different versions of Android.
 * `SCHEDULE_EXACT_ALARM` is the one that exists on 12 and 12L; from 13 onwards `USE_EXACT_ALARM`
 * supersedes it and is granted on install, while the older one becomes a Play-reviewed
 * permission an app has to justify. Declaring an unbounded `SCHEDULE_EXACT_ALARM` therefore asks
 * every reviewer, on every submission, to approve something the app does not use above 12L.
 * `android:maxSdkVersion="32"` says so in the manifest, which is the only place a reviewer looks.
 *
 * **This exists because `app.json` cannot express it.** `expo.android.permissions` is an array of
 * names, and a `maxSdkVersion` is an attribute on the element — there is no shape in the config
 * for it, so the manifest has to be edited after it is generated. That is the whole of what this
 * plugin does; everything else about the two permissions stays declared in `app.json`, where it
 * can be read without knowing this file exists.
 *
 * The permission itself is *not* added here. If `app.json` ever stops declaring it, this quietly
 * does nothing rather than reintroducing it behind the config's back — a plugin that both adds a
 * permission and constrains it is a permission nobody can find by reading `app.json`.
 */

/** Android 12L. Above it, `USE_EXACT_ALARM` is the permission and this one is dead weight. */
const LAST_SDK = '32';
const PERMISSION = 'android.permission.SCHEDULE_EXACT_ALARM';

/**
 * Put the ceiling on the permission, if the manifest declares it. Mutates and returns it.
 *
 * Pure, and exported on its own, because the thing that can be wrong here is *which element gets
 * the attribute* — and that is answerable without a build. Getting it wrong is silent: the
 * manifest is still valid, the app still installs, and nobody finds out until a store review.
 */
function capExactAlarm(manifest) {
  for (const permission of manifest['uses-permission'] ?? []) {
    if (permission.$?.['android:name'] === PERMISSION) {
      permission.$['android:maxSdkVersion'] = LAST_SDK;
    }
  }
  return manifest;
}

/**
 * The plugin. `expo/config-plugins` is required inside the call rather than at the top of the
 * file so that `capExactAlarm` can be tested without loading Expo's config machinery into the
 * test runner — this file is read by Node at prebuild time and by vitest, and only one of those
 * two has any use for the rest of Expo.
 */
module.exports = function withExactAlarmMaxSdk(config) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { withAndroidManifest } = require('expo/config-plugins');
  return withAndroidManifest(config, (generated) => {
    capExactAlarm(generated.modResults.manifest);
    return generated;
  });
};

module.exports.capExactAlarm = capExactAlarm;
