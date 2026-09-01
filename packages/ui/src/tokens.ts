/**
 * Design tokens — Station Time (Dev A, P2).
 *
 * The world is Swiss railway signage: timetables, platform boards, the Hilfiker station clock.
 * Two rules from that system do most of the work here, and neither is decoration:
 *
 * 1. **Colour is a signage code.** `field` is the departure-board yellow — a ground you set ink
 *    on, never a text colour. `accent` is the station red and it means *the moment*: now, live,
 *    the mark. Everything else is ink, paper and rule. A token used outside its role is a bug.
 * 2. **Rank comes from weight, case and rule, not from size.** The scale below is deliberately
 *    tight; `Text`'s `caps` and `numeric` props carry the signage and timetable treatments.
 *
 * `palettes.light` is the day board and `palettes.dark` the illuminated night board — the same
 * token names in both, as SSD §10 requires, so a component is written once. Components read the
 * live palette through `useColour()`; nothing imports a palette directly.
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
 * Tighter than the previous table. A station board is squared off; rounding is a small courtesy
 * on pressable things, not a style.
 */
export const radius = {
  sm: 3,
  md: 6,
  lg: 10,
} as const;

export type Radius = keyof typeof radius;

/**
 * One palette shape, two boards. Every role below is named for what it does, not what it looks
 * like, so the dark board is a second set of values rather than a second set of components.
 */
export interface Palette {
  /** Page ground. */
  background: string;
  /** Raised surfaces: the board, cards, the header. */
  surface: string;
  /** Recessed: days outside the displayed month, disabled controls, an ended day. */
  surfaceMuted: string;
  /** Hairline rules. The board is divided by rules, not by boxes. */
  border: string;
  /** A rule carrying more weight: under the header, and every sixth hour on the board. */
  borderStrong: string;
  text: string;
  textMuted: string;
  /** Ink on a saturated fill (`accent`, `danger`). */
  textInverse: string;
  /**
   * The station red. **The moment, and only the moment**: the now rail, the today mark, focus,
   * selection. Legible as text on `background` in both boards, because it is drawn at 11px.
   */
  accent: string;
  accentPressed: string;
  /**
   * The departure-board yellow. **A ground, never a text colour** — its contrast budget is spent
   * on `onField`, which is the only thing that may sit on it. This is the primary-action
   * treatment across every Kairos surface.
   */
  field: string;
  fieldPressed: string;
  /** Ink on `field`. */
  onField: string;
  /**
   * Secondary ink on `field` — the weekday above the date, and anything else on the plate that
   * ranks below the thing beside it.
   *
   * It exists because the first pass got this wrong: `onField` at 70% opacity, which blended to
   * roughly 4.0:1 over `fieldPressed` on the night board and broke NFR-6 on today's own cell.
   * A token pair can be asserted; an opacity blend living in a stylesheet cannot.
   */
  onFieldMuted: string;
  /**
   * The poster tint behind the current day's column. A ground, like `field`.
   *
   * Deep enough to read as a lit field rather than a smudge: the first pass was a 3% step in
   * daylight and an olive-brown cast at night, which is a tint nobody sees and a colour nobody
   * wanted. `tokens.test.ts` holds the floor.
   */
  today: string;
  /**
   * The ground a modal is laid over, drawn at `SCRIM_OPACITY`.
   *
   * It is a token rather than a hardcoded black because the two boards need different inks:
   * black over the night board's `#0A0C0F` is very nearly no scrim at all, and a surface that
   * does not visibly recede leaves the user unsure which layer their next tap reaches.
   */
  scrim: string;
  danger: string;
}

/** The day board: ink on paper, in daylight. */
const light: Palette = {
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceMuted: '#F2F3F5',
  border: '#DBDEE3',
  borderStrong: '#14161A',
  text: '#14161A',
  textMuted: '#5B6169',
  textInverse: '#FFFFFF',
  accent: '#C8102E',
  accentPressed: '#9E0C23',
  field: '#F5C400',
  fieldPressed: '#DDB000',
  onField: '#14161A',
  onFieldMuted: '#333429',
  today: '#FFF1C4',
  scrim: '#14161A',
  danger: '#B3200E',
};

/**
 * The night board: the concourse sign lit from behind. Not an inversion — the reds and yellows
 * are lifted, because the same ink that reads on paper disappears against black.
 */
const dark: Palette = {
  background: '#0A0C0F',
  surface: '#12151A',
  surfaceMuted: '#1A1E25',
  border: '#2A303A',
  borderStrong: '#8B95A3',
  text: '#F0F2F5',
  textMuted: '#9AA3AE',
  textInverse: '#0A0C0F',
  accent: '#FF4B55',
  accentPressed: '#E03A44',
  field: '#F0BF00',
  fieldPressed: '#CCA100',
  onField: '#14161A',
  onFieldMuted: '#333429',
  today: '#26241C',
  // Not the day board's ink: over `#0A0C0F` that is a scrim nobody can see. The night board
  // recedes towards true black, which is the only direction left to it.
  scrim: '#000000',
  danger: '#FF6B5A',
};

export const palettes = { light, dark } as const;

export type ColourScheme = keyof typeof palettes;

/**
 * The light board, for the handful of places that genuinely cannot read context — the Expo
 * splash and `app.json`'s static chrome. Screens and components use `useColour()`; reaching for
 * this instead is how a surface stops following the toggle.
 */
export const colour = light;

export type Colour = keyof Palette;

/**
 * A tight neo-grotesque scale. Rank is carried by weight, case and rule — see `Text`'s `caps`
 * prop for the tracked uppercase signage treatment, and `numeric` for the tabular lining
 * figures every time on the board is set in.
 */
export const typography = {
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: 13, lineHeight: 16, fontWeight: '600', letterSpacing: 0.2 },
  caption: { fontSize: 11, lineHeight: 14, fontWeight: '400', letterSpacing: 0.2 },
} as const;

export type TypographyVariant = keyof typeof typography;

/** Tracking for the uppercase signage treatment. Caps need air that lower case does not. */
export const CAPS_LETTER_SPACING = 0.9;

/**
 * How far a modal's ground is pushed back.
 *
 * A scrim carries no type, so it is the one place in this system an opacity is not a contrast
 * risk — the pair that has to hold is the sheet's own ink on its own surface, which
 * `tokens.test.ts` asserts like every other pair.
 */
export const SCRIM_OPACITY = 0.5;

/** How long a state change takes. Operate mode: users are in flow, not watching choreography. */
export const duration = {
  /** Press feedback, theme change. */
  fast: 150,
  /** The segmented indicator sliding between segments. */
  base: 200,
} as const;
