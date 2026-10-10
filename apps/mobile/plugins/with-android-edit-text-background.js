/**
 * No underline of Android's own under a text field (#601).
 *
 * AppCompat gives every `EditText` a text-field drawable with a rule along its bottom. React Native
 * 0.86 keeps that drawable as a layer under its own border drawable, and `underlineColorAndroid`
 * no longer reaches it: on the emulator (2026-10-10) a flat field drew a dark rule at rest and two
 * while focused, and setting it to `red` changed nothing. So the app theme's `editTextBackground`
 * is set to transparent, and the only rule under a flat field is the one `TextField` draws while
 * it is typed into.
 *
 * The same drawable was where a field's default padding came from (Fabric reads it off the
 * theme), so Android's fields now start from no padding, as iOS's do. `TextField` sets what it
 * needs itself.
 *
 * **This exists because `app.json` cannot express it.** There is no config key for a theme item,
 * so the generated `styles.xml` is edited instead.
 */

const THEME = 'AppTheme';
const ITEM = 'android:editTextBackground';
const TRANSPARENT = '@android:color/transparent';

/**
 * Set the app theme's `editTextBackground` to transparent, replacing any it had. Mutates and
 * returns the parsed `styles.xml`.
 *
 * Pure, and exported on its own, so which item changes is tested without a build.
 */
function clearEditTextBackground(styles) {
  for (const style of styles.resources.style ?? []) {
    if (style.$?.name !== THEME) continue;
    const items = (style.item ?? []).filter((item) => item.$?.name !== ITEM);
    items.push({ $: { name: ITEM }, _: TRANSPARENT });
    style.item = items;
  }
  return styles;
}

/** The plugin. `expo/config-plugins` is required inside the call, as in `with-exact-alarm-max-sdk`. */
module.exports = function withAndroidEditTextBackground(config) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { withAndroidStyles } = require('expo/config-plugins');
  return withAndroidStyles(config, (generated) => {
    clearEditTextBackground(generated.modResults);
    return generated;
  });
};

module.exports.clearEditTextBackground = clearEditTextBackground;
