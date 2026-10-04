import { Platform } from 'react-native';
import type { ViewStyle } from 'react-native';

/**
 * Design tokens — Tension (Dev A, P2).
 *
 * The world is a tensegrity column: matte carbon rods held apart by cord under tension, standing
 * on a pale concrete bench. Translated rather than themed, three rules do the work:
 *
 * 1. **A day is a structure in balance.** An appointment is a rigid member — matte, bounded, with
 *    a real end cap. The free time between appointments is the **cord**: the member actually
 *    doing the work, and the reason `accent` is a line and never a fill. A calendar that draws
 *    only the busy parts has drawn the rods and left out the thing holding them up.
 * 2. **Compression and tension never wear the same clothes.** `field` is a loaded member — a
 *    solid plate, washed along its load, that you press. `accent` is the cord — **always a line
 *    or a ring, never a ground**. They share the blue because they are the same structure; they
 *    can never be confused because they are never the same shape. This is why today has no tint
 *    behind it: a blue column is a field, and a neutral one that is actually visible against the
 *    bench reads as slack, which is the opposite of what today means. The cord down its leading
 *    edge and the ring around its date carry it instead.
 * 3. **Slack is a state, not an absence.** `surfaceMuted` and `textMuted` are the ash grey a
 *    member takes when it is carrying nothing: disabled, outside the month, an ended day.
 *
 * `palettes.light` is the day bench and `palettes.dark` the night bench — the same token names in
 * both, as SSD §10 requires, so a component is written once. Components read the live palette
 * through `useColour()`; nothing imports a palette directly.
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
 * Machined, not squared off. A rod is turned on a lathe and terminates in a radius; a cord loops
 * through a collar. So the shapes here are generous, and `pill` is not a decorative extreme — it
 * is the end cap, and it is what a pressable member is shaped like.
 */
export const radius = {
  sm: 6,
  md: 12,
  lg: 20,
  /** A member's end cap: the primary and quiet buttons, and the node collar around today. */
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
 * One palette shape, two benches. Every role is named for the part it plays in the structure, not
 * for what it looks like, so the night bench is a second set of values rather than a second set
 * of components.
 */
export interface Palette {
  /** The bench: the ground everything stands on. */
  background: string;
  /** Raised: the board, its cards, the header band. */
  surface: string;
  /** Slack — carrying nothing: days outside the month, a disabled control, an ended day. */
  surfaceMuted: string;
  /** Hairline rules. The structure is divided by lines, not by boxes. */
  border: string;
  /** The rod: a rule carrying real load — under the header, and every sixth hour. */
  borderStrong: string;
  text: string;
  textMuted: string;
  /** Ink on a saturated fill (`accent` as a mark, `danger`). */
  textInverse: string;
  /**
   * **The cord.** Tension, and only tension: the now line, today, selection, focus.
   *
   * Always drawn as a line or a mark, never as a field behind content — that is `field`'s job,
   * and the two are told apart by shape rather than by hue. Legible as text on `background` in
   * both benches, because the now reading is set in it at 11px.
   */
  accent: string;
  accentPressed: string;
  /**
   * **A loaded member.** The primary-action plate: solid, radiused, pressed like a rod that gives
   * a little. Its contrast budget is spent on `onField`, which is the only thing that may sit on
   * it, and it is washed from here to `fieldLift` along the direction of load.
   */
  field: string;
  /** The lit end of that wash. Ink on the plate has to clear AA here too, not only on `field`. */
  fieldLift: string;
  fieldPressed: string;
  /** Ink on a loaded member. */
  onField: string;
  /**
   * Secondary ink on a loaded member — anything on the plate that ranks below the thing beside it.
   *
   * A token rather than `onField` at reduced opacity, because a blend cannot be asserted and the
   * pair that has to hold is the one over the *lit* end of the wash, which is the lightest ground
   * on the plate.
   */
  onFieldMuted: string;
  /**
   * The ground a modal is laid over, drawn at `SCRIM_OPACITY`.
   *
   * A token rather than a hardcoded black because the two benches need different inks: black over
   * the night bench's `#101216` is very nearly no scrim at all, and a surface that does not
   * visibly recede leaves the user unsure which layer their next tap reaches.
   */
  scrim: string;
  /** **A failed member.** Destructive and error — the one warm colour in the structure. */
  danger: string;
}

/** The day bench: carbon on concrete, under working light. */
const light: Palette = {
  background: '#EDEEE9',
  surface: '#F8F8F5',
  surfaceMuted: '#DEDFD8',
  border: '#C6C7BF',
  borderStrong: '#1A1B1E',
  text: '#16171A',
  textMuted: '#54565B',
  textInverse: '#FFFFFF',
  accent: '#1A4FD6',
  accentPressed: '#123CA8',
  field: '#1B44C4',
  fieldLift: '#2A57D8',
  fieldPressed: '#15359C',
  onField: '#FFFFFF',
  onFieldMuted: '#DDE6FF',
  scrim: '#16171A',
  danger: '#B3261E',
};

/**
 * The night bench: the same structure under one lamp. Not an inversion — the concrete goes to
 * graphite and the cord is lifted, because a blue that reads on concrete disappears against it.
 *
 * The greys are **neutral**, deliberately. The first pass built them on a blue-slate ramp, which
 * is the dark theme every model reaches for and, worse here, put a second blue on a bench whose
 * whole discipline is that one blue means tension. Carbon is not blue.
 */
const dark: Palette = {
  background: '#0F0F11',
  surface: '#17171A',
  surfaceMuted: '#1F1F23',
  border: '#2D2D32',
  borderStrong: '#8C8D93',
  text: '#EFEFF2',
  textMuted: '#9A9AA2',
  textInverse: '#0B0B0D',
  accent: '#6E9BFF',
  accentPressed: '#5580E6',
  field: '#2450D2',
  fieldLift: '#2E5CE0',
  fieldPressed: '#1B3EA6',
  onField: '#FFFFFF',
  onFieldMuted: '#DDE6FF',
  scrim: '#000000',
  danger: '#FF6B5A',
};

export const palettes = { light, dark } as const;

export type ColourScheme = keyof typeof palettes;

/**
 * The day bench, for the handful of places that genuinely cannot read context — the Expo splash
 * and `app.json`'s static chrome. Screens and components use `useColour()`; reaching for this
 * instead is how a surface stops following the setting.
 */
export const colour = light;

export type Colour = keyof Palette;

/**
 * A tight neo-grotesque scale. Rank is carried by weight, case and rule — see `Text`'s `caps`
 * prop for the tracked uppercase treatment, and `numeric` for the tabular lining figures every
 * time and every measured value is set in.
 */
export const typography = {
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: 13, lineHeight: 16, fontWeight: '600', letterSpacing: 0.2 },
  caption: { fontSize: 11, lineHeight: 14, fontWeight: '400', letterSpacing: 0.2 },
} as const;

export type TypographyVariant = keyof typeof typography;

/**
 * The colours a calendar can be given (FR-13), in the order they are offered.
 *
 * **User data, not a role.** These never become a ground behind type (The Borrowed Colour Rule):
 * a calendar's colour is drawn as a mark — an event's 3dp edge, a swatch — so the pair that has to
 * hold is the mark against the bench, 3:1, on **both** benches from one value. That is a narrow
 * band of lightness, which is why there is no yellow: a yellow dark enough for the day bench is
 * `Gold`. `tokens.test.ts` asserts every one.
 *
 * `Blue` is first and is `0001_init.sql`'s default, so a calendar nobody has touched is on the
 * palette. A fixed palette rather than any colour, so a colour cannot vanish on one bench and the
 * provider mappings (#157, #158) have a small set to map to (owner, 2026-09-16).
 */
export const calendarColours = [
  { name: 'Blue', hex: '#3B82F6' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Green', hex: '#15803D' },
  { name: 'Gold', hex: '#B7791F' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Red', hex: '#DC2626' },
  { name: 'Pink', hex: '#DB2777' },
  { name: 'Plum', hex: '#C026D3' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Graphite', hex: '#71717A' },
] as const;

/** A stored colour's name on the palette, or `null` for one a provider chose off it. */
export function calendarColourName(hex: string): string | null {
  const upper = hex.toUpperCase();
  return calendarColours.find((it) => it.hex === upper)?.name ?? null;
}

/** Tracking for the uppercase treatment. Caps need air that lower case does not. */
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
  /** The dip a member takes under load. */
  press: 90,
  /** Press release, appearance change. */
  fast: 150,
  /** The segmented indicator moving between segments. */
  base: 200,
} as const;

/**
 * How a member behaves when the load comes off it.
 *
 * The source world's column *breathes*: the cords tighten in sequence and the whole structure
 * lengthens. A press is that at a single member's scale — it gives under the finger and rebounds
 * past its rest length before settling. This is the one place in Kairos a spring is used rather
 * than a curve, and it is why a press feels sprung rather than switched.
 *
 * Tuned so the overshoot is felt and not watched: it settles inside 200ms.
 */
export const PRESS_SCALE = 0.96;
export const pressSpring = { stiffness: 420, damping: 18, mass: 0.7 } as const;

/**
 * A loaded member's wash: deep at the anchored end, lit where the load comes off.
 *
 * Two style keys for one effect, and the fork is real rather than lazy: React Native draws
 * gradients through `experimental_backgroundImage` (0.76+), and `react-native-web` has no such
 * prop — it compiles ordinary CSS, where the same value is `backgroundImage`. Neither target
 * understands the other's key, so a component that set both would ship one dead property to each.
 *
 * A gradient is otherwise absent from this world: it appears on a loaded member and nowhere else,
 * which is what keeps it structural rather than decorative.
 */
export function wash(from: string, to: string): ViewStyle {
  const value = `linear-gradient(180deg, ${from} 0%, ${to} 100%)`;
  return Platform.OS === 'web'
    ? ({ backgroundImage: value } as unknown as ViewStyle)
    : { experimental_backgroundImage: value };
}
