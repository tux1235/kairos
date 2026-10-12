import { Platform } from 'react-native';
import type { ViewStyle } from 'react-native';

/**
 * Design tokens: Overprint by day, Black Stock by night (Dev A, #507, ADR-024).
 *
 * The world is a risograph print. A riso drum lays one flat ink at a time, and the inks are
 * translucent: where two cross, the paper shows through both and the overlap darkens. Three rules
 * come from that:
 *
 * 1. **Ink, not paint.** Every coloured thing is a plate laid on the paper and blended with it
 *    (`blend`: multiply on paper, screen on black stock). Overlaps read as overprint. They never
 *    hide what is underneath. Clashing events show through each other.
 * 2. **A calendar is a drum.** Its colour is one of the riso inks (`inks`), printed as a flat
 *    tint with a solid edge. The ground is always the paper, and type is always the key ink
 *    (`text`), so a calendar's colour never has to carry a reading.
 * 3. **Black is the key plate.** The strong 2dp rules, the selected pill, the primary button and
 *    the FAB are all solid key ink. Pink is the spot colour: today, now, the poster numeral and
 *    the active tab, and nothing else.
 *
 * `palettes.light` is the paper (Overprint) and `palettes.dark` the black stock: fluorescent inks
 * over a white underbase, where overlaps add light instead of taking it away. Both use the same
 * token names, as SSD §10 requires, so a component is written once. Components read the live
 * palette through `useColour()`. Nothing imports a palette directly.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export type Spacing = keyof typeof spacing;

/**
 * Corners come from the print shop. Pills for anything pressed, from the view switcher to the FAB
 * (a die-cut tab). A sheet's top corners are the paper's own trim (`lg`). Rubber stamps for tags
 * keep a nearly square corner (`sm`).
 */
export const radius = {
  /** A rubber stamp: tags. */
  sm: 3,
  /** The now reading's pill and other small labels. */
  md: 8,
  /** A sheet's trimmed top corners. */
  lg: 18,
  /** Everything pressed: buttons, view pills, the FAB, the selected day. */
  pill: 999,
} as const;

export type Radius = keyof typeof radius;

/**
 * The touch-target floor `PRODUCT.md` commits to: 44pt on iOS and the web, 48dp on Android
 * (#491). One language, each platform's own floor. It sizes a **target**, never a drawing — a
 * thing drawn smaller keeps its drawing and grows its target (The Target Is Not The Drawing Rule).
 */
export const MIN_TARGET = Platform.OS === 'android' ? 48 : 44;

/**
 * One palette shape, two stocks. Every role is named for the part it plays on the print, not for
 * what it looks like, so the black stock is a second set of values rather than a second set of
 * components.
 */
export interface Palette {
  /** The paper: the ground everything is printed on. */
  background: string;
  /** A sheet laid over the board: the editor, every modal. The same paper by day. */
  surface: string;
  /** Unprinted: a disabled control, a day outside the month, the wheel's well. */
  surfaceMuted: string;
  /** Hairline rules: the hours, the list rows, the tiles. */
  border: string;
  /** The key plate's 2dp rule: under the header, above the tabs, around the editor's times. */
  borderStrong: string;
  /** Key ink. Every reading. */
  text: string;
  /** Second ink: a row's detail line, the header's month and week. */
  textMuted: string;
  /**
   * Third ink: weekday caps, hour labels, field keys (`REPEAT`), an inactive tab. Still text, so
   * it clears AA (the comp's `#7D7983` sat at 3.96:1 and was darkened to hold NFR-6).
   */
  textFaint: string;
  /** Ink printed on the key plate: the selected pill's label. */
  textInverse: string;
  /**
   * The die-cut line of an unselected pill: the view pills, a quiet button, a switch at rest. Key
   * ink on paper; on black stock a dimmer line than the type, as the Black Stock comp cuts it,
   * still clearing the 3:1 a control's boundary needs.
   */
  outline: string;
  /** The word inside an outlined pill. */
  outlineInk: string;
  /**
   * **The spot colour.** Today, now, the poster numeral, the active tab's disc. Fluorescent pink,
   * which on paper clears only the 3:1 of large type and graphics, so as text it appears only at
   * 19dp bold and up. Anything small that sits on it is `onAccent`.
   */
  accent: string;
  accentPressed: string;
  /** Ink on the spot colour: the now reading's pill. */
  onAccent: string;
  /** The spot colour where it is printed on the key plate: the FAB's plus. */
  accentOnField: string;
  /**
   * **The key plate as a ground.** The primary button, the FAB, the selected view pill: solid
   * key ink with paper showing through as type (`onField`).
   */
  field: string;
  fieldPressed: string;
  /** Ink on the key plate. */
  onField: string;
  /** Secondary ink on the key plate: the FAB's quick-add hint. */
  onFieldMuted: string;
  /** The ground a modal is laid over, drawn at `SCRIM_OPACITY`. */
  scrim: string;
  /** Destructive and error. Riso's bright red, deepened on paper to clear AA as text. */
  danger: string;
}

/** Overprint: riso inks on off-white paper. */
const light: Palette = {
  background: '#F7F7F3',
  surface: '#F7F7F3',
  surfaceMuted: '#ECEBE6',
  border: '#D9D7D2',
  borderStrong: '#1D1B20',
  text: '#1D1B20',
  textMuted: '#4F4C55',
  textFaint: '#6E6A74',
  textInverse: '#F7F7F3',
  outline: '#1D1B20',
  outlineInk: '#1D1B20',
  accent: '#F7409F',
  accentPressed: '#D92F88',
  onAccent: '#1D1B20',
  accentOnField: '#F7409F',
  field: '#1D1B20',
  fieldPressed: '#000000',
  onField: '#F7F7F3',
  onFieldMuted: '#BDB9C4',
  scrim: '#1D1B20',
  danger: '#CF2C45',
};

/**
 * Black Stock: the same print pulled on black paper. Fluorescent inks over a white underbase, so
 * they are lifted a step, and the key plate turns to white. The stock is a solid black (owner,
 * 2026-10-07, #529): the first pull's charcoal under a screened grain read as chalk.
 */
const dark: Palette = {
  background: '#0A0A0B',
  surface: '#151517',
  surfaceMuted: '#1D1D20',
  border: '#2A2A2E',
  borderStrong: '#EFECE7',
  text: '#EFECE7',
  textMuted: '#B9B4BD',
  textFaint: '#8F8A95',
  textInverse: '#0A0A0B',
  outline: '#726D78',
  outlineInk: '#B9B4BD',
  accent: '#FF5CC2',
  accentPressed: '#E04BAA',
  onAccent: '#0A0A0B',
  accentOnField: '#E0189A',
  field: '#EFECE7',
  fieldPressed: '#D5D1CB',
  onField: '#0A0A0B',
  onFieldMuted: '#5A5560',
  scrim: '#000000',
  danger: '#FF8090',
};

export const palettes = { light, dark } as const;

export type ColourScheme = keyof typeof palettes;

/**
 * The paper, for the handful of places that genuinely cannot read context — the Expo splash and
 * `app.json`'s static chrome. Screens and components use `useColour()`; reaching for this instead
 * is how a surface stops following the setting.
 */
export const colour = light;

export type Colour = keyof Palette;

/**
 * How an ink meets the stock. On paper the inks are translucent and darken where they cross; on
 * black stock they sit over a white underbase and add light. Every coloured plate (an event's
 * screen, a month dot, the tab's disc, the poster numeral's second colour) is drawn with this.
 */
export const blend = { light: 'multiply', dark: 'screen' } as const;

export type Blend = (typeof blend)[ColourScheme];

/**
 * The drums: one riso ink per calendar colour, lifted for the black stock.
 *
 * These are printed as a **screen** (a flat tint under key-ink type), never as a ground for
 * small type and never as type themselves, so the pair that has to hold is the key ink on the
 * tinted paper. `tokens.test.ts` asserts it for every ink on both stocks.
 */
export const inks = {
  light: {
    blue: '#0078BF',
    teal: '#00838A',
    green: '#00A95C',
    gold: '#BB8B41',
    orange: '#FF6C2F',
    red: '#E8384F',
    pink: '#FF48B0',
    plum: '#9E4FA5',
    violet: '#765BA7',
    graphite: '#88898A',
  },
  dark: {
    blue: '#4DA6FF',
    teal: '#24BDB1',
    green: '#33DB8C',
    gold: '#F2B84B',
    orange: '#FF8B3D',
    red: '#FF6B7E',
    pink: '#FF5CC2',
    plum: '#E07EEB',
    violet: '#A98BF5',
    graphite: '#A7A3AD',
  },
} as const;

export type Ink = keyof (typeof inks)['light'];

/**
 * The face: Bricolage Grotesque, cut into static instances because React Native cannot set a
 * variable font's axes. `Text` (opsz 14) carries everything up to 20dp, `Title` (opsz 30) the
 * bold headings from 20dp, and `Display` (opsz 96) the poster numerals. The app loads the files
 * under these names (`apps/mobile/assets/fonts`).
 */
export const fonts = {
  text400: 'Bricolage-Text-400',
  text500: 'Bricolage-Text-500',
  text600: 'Bricolage-Text-600',
  text700: 'Bricolage-Text-700',
  text800: 'Bricolage-Text-800',
  title700: 'Bricolage-Title-700',
  title800: 'Bricolage-Title-800',
  display800: 'Bricolage-Display-800',
} as const;

/**
 * The cut a size and weight are set in. Weights round to the five that are cut; the optical size
 * follows the type size, as the comp's browser did with `font-optical-sizing: auto`.
 */
export function fontFamilyFor(weight: string | number | undefined, size: number): string {
  const w = weight === 'bold' ? 700 : Number(weight ?? 400) || 400;
  if (size >= 48) return fonts.display800;
  if (size >= 20 && w >= 700) return w >= 800 ? fonts.title800 : fonts.title700;
  if (w >= 800) return fonts.text800;
  if (w >= 700) return fonts.text700;
  if (w >= 600) return fonts.text600;
  if (w >= 500) return fonts.text500;
  return fonts.text400;
}

/**
 * The type scale, read off the comps. Rank is carried by weight and size first: a riso poster
 * shouts in one heavy grotesque and whispers in the same face. `display` is the month's and the
 * Tasks tab's masthead; the poster numeral is larger still and set by its own component.
 */
export const typography = {
  display: { fontSize: 56, lineHeight: 58, fontWeight: '800', letterSpacing: -3 },
  title: { fontSize: 22, lineHeight: 26, fontWeight: '800', letterSpacing: -0.6 },
  heading: { fontSize: 16.5, lineHeight: 20, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  // A sentence of explanation under a setting, a rule or in a sheet (#629): the iPhone's
  // footnote size. `caption` stays the board's metadata, where density is the point.
  note: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0.1 },
  label: { fontSize: 13, lineHeight: 16, fontWeight: '700', letterSpacing: 0.1 },
  caption: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.2 },
} as const;

export type TypographyVariant = keyof typeof typography;

/**
 * The colours a calendar can be given (FR-13), in the order they are offered.
 *
 * **Stored values, not what is drawn.** These hexes are what the database and the provider
 * mappings (#157, #158) hold, and they stay as they are: `inkFor` turns each into its riso ink on
 * the stock being shown. `Blue` is first and is `0001_init.sql`'s default, so a calendar nobody
 * has touched is on the palette.
 */
export const calendarColours = [
  { name: 'Blue', hex: '#3B82F6', ink: 'blue' },
  { name: 'Teal', hex: '#0D9488', ink: 'teal' },
  { name: 'Green', hex: '#15803D', ink: 'green' },
  { name: 'Gold', hex: '#B7791F', ink: 'gold' },
  { name: 'Orange', hex: '#EA580C', ink: 'orange' },
  { name: 'Red', hex: '#DC2626', ink: 'red' },
  { name: 'Pink', hex: '#DB2777', ink: 'pink' },
  { name: 'Plum', hex: '#C026D3', ink: 'plum' },
  { name: 'Violet', hex: '#8B5CF6', ink: 'violet' },
  { name: 'Graphite', hex: '#71717A', ink: 'graphite' },
] as const satisfies readonly { name: string; hex: string; ink: Ink }[];

/** A stored colour's name on the palette, or `null` for one a provider chose off it. */
export function calendarColourName(hex: string): string | null {
  const upper = hex.toUpperCase();
  return calendarColours.find((it) => it.hex === upper)?.name ?? null;
}

/**
 * The ink a stored calendar colour prints in. A colour a provider chose off the palette prints as
 * itself: it is still somebody's choice, and the screen and blend make it read as ink.
 */
export function inkFor(hex: string, scheme: ColourScheme): string {
  const upper = hex.toUpperCase();
  const known = calendarColours.find((it) => it.hex === upper);
  return known ? inks[scheme][known.ink] : hex;
}

/** Tracking for the uppercase treatment. Caps need air that lower case does not. */
export const CAPS_LETTER_SPACING = 0.8;

/**
 * How far a modal's ground is pushed back.
 *
 * A scrim carries no type, so it is the one place in this system an opacity is not a contrast
 * risk — the pair that has to hold is the sheet's own ink on its own surface, which
 * `tokens.test.ts` asserts like every other pair.
 */
export const SCRIM_OPACITY = 0.5;

/**
 * The tint laid over a pop-up's blur (#657): light, because the blur already pushes the sheet
 * back, but there, so the card's edge stands clear of whatever the blur leaves readable. With no
 * blur the pop-up's ground is the full `SCRIM_OPACITY`.
 */
export const BLUR_TINT_OPACITY = 0.2;

/** A pop-up card's widest (#657): a wheel's three columns and a list's longest row, no wider. */
export const POPUP_MAX_WIDTH = 360;

/** How long a state change takes. Operate mode: users are in flow, not watching choreography. */
export const duration = {
  /** A press going down. */
  press: 90,
  /** Press release, appearance change. */
  fast: 150,
  /** The segmented indicator moving between segments. */
  base: 200,
} as const;

/**
 * A press: the control dips under the finger and springs back, settling inside 200ms. The one
 * spring in Kairos, so a press feels physical rather than switched.
 */
export const PRESS_SCALE = 0.96;
export const pressSpring = { stiffness: 420, damping: 18, mass: 0.7 } as const;

/**
 * A linear fade from one colour to another, top to bottom: the wheel's masks.
 *
 * Two style keys for one effect, and the fork is real rather than lazy: React Native draws
 * gradients through `experimental_backgroundImage` (0.76+), and `react-native-web` has no such
 * prop — it compiles ordinary CSS, where the same value is `backgroundImage`. Neither target
 * understands the other's key, so a component that set both would ship one dead property to each.
 */
export function wash(from: string, to: string): ViewStyle {
  const value = `linear-gradient(180deg, ${from} 0%, ${to} 100%)`;
  return Platform.OS === 'web'
    ? ({ backgroundImage: value } as unknown as ViewStyle)
    : { experimental_backgroundImage: value };
}
