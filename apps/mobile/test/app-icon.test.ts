/**
 * The app's icon, splash and favicon (#595): the K printed in two drums, Overprint by day and
 * Black Stock by night (owner's pick, 2026-10-10).
 *
 * What the mark looks like is the gallery's and the home screen's to show. This holds `app.json`
 * to the set: every image it names exists, the iPhone has a night icon, Android has a themed one,
 * and the splash is drawn on each stock.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url).href);

interface SplashProps {
  image: string;
  backgroundColor: string;
  dark: { image: string; backgroundColor: string };
}
interface AppConfig {
  expo: {
    icon: string;
    ios: { icon: { light: string; dark: string } };
    android: {
      adaptiveIcon: { foregroundImage: string; monochromeImage: string; backgroundColor: string };
    };
    web: { favicon: string };
    plugins: (string | [string, unknown])[];
  };
}

const { expo } = JSON.parse(readFileSync(root('app.json'), 'utf8')) as AppConfig;
const splash = expo.plugins.find(
  (plugin): plugin is [string, SplashProps] =>
    Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
)?.[1];

describe('the app icon', () => {
  it('names images that exist', () => {
    const named = [
      expo.icon,
      expo.ios.icon.light,
      expo.ios.icon.dark,
      expo.android.adaptiveIcon.foregroundImage,
      expo.android.adaptiveIcon.monochromeImage,
      expo.web.favicon,
      splash?.image,
      splash?.dark.image,
    ];
    for (const path of named) {
      expect(path, 'an image app.json names').toBeTypeOf('string');
      expect(existsSync(root(path!)), path).toBe(true);
    }
  });

  it('has a night icon on the iPhone and a themed one on Android', () => {
    expect(expo.ios.icon.dark).not.toBe(expo.ios.icon.light);
    expect(expo.android.adaptiveIcon.monochromeImage).toBeTruthy();
  });

  it('draws the adaptive icon and the splash on the stocks (Overprint, Black Stock)', () => {
    expect(expo.android.adaptiveIcon.backgroundColor).toBe('#F7F7F3');
    expect(splash?.backgroundColor).toBe('#F7F7F3');
    expect(splash?.dark.backgroundColor).toBe('#0A0A0B');
  });
});
