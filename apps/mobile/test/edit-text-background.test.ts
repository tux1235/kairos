/**
 * Android draws no underline of its own under a text field (#601).
 *
 * AppCompat's `EditText` background is a text-field drawable with a rule along its bottom. React
 * Native 0.86 keeps it as a layer under its own border drawable, and `underlineColorAndroid`
 * no longer reaches it (seen on the emulator, 2026-10-10: `red` changed nothing). So the theme's
 * `editTextBackground` is set to transparent, and the only rule under a flat field is the one
 * `TextField` draws while it is typed into. Nothing here builds anything; the plugin's pure half
 * takes the parsed `styles.xml` and hands it back.
 */
import { describe, expect, it } from 'vitest';
import { clearEditTextBackground } from '../plugins/with-android-edit-text-background';

interface Item {
  $: { name: string };
  _: string;
}

/** The shape `withAndroidStyles` hands a plugin: xml2js output, attributes under `$`. */
function styles(...items: Item[]) {
  return {
    resources: {
      style: [
        { $: { name: 'AppTheme', parent: 'Theme.AppCompat.Light.NoActionBar' }, item: items },
        { $: { name: 'Theme.App.SplashScreen', parent: 'Theme.SplashScreen' }, item: [] as Item[] },
      ],
    },
  };
}

const item = (name: string, value: string): Item => ({ $: { name }, _: value });
const background = (parsed: ReturnType<typeof styles>, theme: string) =>
  parsed.resources.style
    .find((style) => style.$.name === theme)
    ?.item.filter((it) => it.$.name === 'android:editTextBackground');

describe("the app theme's EditText background", () => {
  it('is transparent, beside what the theme already sets', () => {
    const parsed = clearEditTextBackground(
      styles(item('android:statusBarColor', '@android:color/transparent')),
    );

    expect(background(parsed, 'AppTheme')).toEqual([
      item('android:editTextBackground', '@android:color/transparent'),
    ]);
    expect(parsed.resources.style[0]!.item).toHaveLength(2);
  });

  it("replaces the template's drawable rather than adding a second item", () => {
    const parsed = clearEditTextBackground(
      styles(item('android:editTextBackground', '@drawable/rn_edit_text_material')),
    );

    expect(background(parsed, 'AppTheme')).toEqual([
      item('android:editTextBackground', '@android:color/transparent'),
    ]);
  });

  it('leaves the other themes alone', () => {
    expect(background(clearEditTextBackground(styles()), 'Theme.App.SplashScreen')).toEqual([]);
  });
});
