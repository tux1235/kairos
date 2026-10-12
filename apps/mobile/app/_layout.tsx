import { Slot } from 'expo-router';
import { useFonts } from 'expo-font';
import { Platform } from 'react-native';
import { fonts } from '@kairos/ui';
import text400 from '../assets/fonts/Bricolage-Text-400.ttf';
import text500 from '../assets/fonts/Bricolage-Text-500.ttf';
import text600 from '../assets/fonts/Bricolage-Text-600.ttf';
import text700 from '../assets/fonts/Bricolage-Text-700.ttf';
import text800 from '../assets/fonts/Bricolage-Text-800.ttf';
import title700 from '../assets/fonts/Bricolage-Title-700.ttf';
import title800 from '../assets/fonts/Bricolage-Title-800.ttf';
import display800 from '../assets/fonts/Bricolage-Display-800.ttf';
import { registerBackdropBlur } from '../src/backdrop-blur';

// The blur behind a sheet's pop-ups (#657), handed to `packages/ui` once, before any sheet opens.
registerBackdropBlur();

/**
 * The root: two worlds that share nothing above this line (#468, ADR-021).
 *
 * `(app)` is the calendar — the tab shell and every provider it needs (`(app)/_layout.tsx`).
 * `availability/[token]` is a page for somebody with no account, who answers one link and
 * leaves: mounting the shell's providers under it would open the calendar's database, start
 * sync and ask for a session on a phone that has none of those things. So the root draws only
 * the route that matched, and each world brings its own providers. A route group changes no
 * URL, so every calendar route is where it was.
 *
 * The one thing both share is the face (#507): Bricolage Grotesque, cut into the static instances
 * `fonts` names. On a phone they load from the bundle in a frame, and nothing is drawn until they
 * have, so no screen is ever set in the system face first. The web page is drawn at once, the
 * server's render included, and takes the face when it arrives: a link page that waited on a
 * font would spend the outsider's 60 seconds on it.
 */
export default function RootLayout() {
  const [loaded] = useFonts(FONT_FILES);
  if (!loaded && Platform.OS !== 'web') return null;
  return <Slot />;
}

const FONT_FILES = {
  [fonts.text400]: text400,
  [fonts.text500]: text500,
  [fonts.text600]: text600,
  [fonts.text700]: text700,
  [fonts.text800]: text800,
  [fonts.title700]: title700,
  [fonts.title800]: title800,
  [fonts.display800]: display800,
};
