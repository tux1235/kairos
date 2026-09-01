/**
 * Design tokens — the seed of the design system (Dev A, P1).
 *
 * Only the values P1 actually commits to are here. Colour must never be the sole carrier of
 * information (NFR-6), so every semantic token below ships alongside a non-colour affordance
 * (icon, label, or pattern) in the components that use it.
 *
 * The palette is light-only. Dark mode is P2 (SSD §10), and lands as a second palette behind
 * the same token names rather than as new names.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export type Spacing = keyof typeof spacing;

export const radius = {
  sm: 6,
  md: 10,
  lg: 16,
} as const;

export type Radius = keyof typeof radius;

export const colour = {
  /** Page background. */
  background: '#FFFFFF',
  /** Raised surfaces: cards, day cells, the tab bar. */
  surface: '#FFFFFF',
  /** Recessed surfaces: days outside the displayed month, disabled controls. */
  surfaceMuted: '#F4F5F7',
  border: '#E2E5EA',
  text: '#111827',
  textMuted: '#6B7280',
  textInverse: '#FFFFFF',
  /**
   * Primary action, and the colour the "Today" marker is drawn in.
   *
   * One step darker than it looks like it should be: at 11px the today marker and the white
   * label on a primary button both have to clear WCAG AA (4.5:1, NFR-6), and the lighter blue
   * a step up this ramp reaches only 3.68:1 on both counts. `tokens.test.ts` is the guard.
   */
  accent: '#2563EB',
  accentPressed: '#1D4ED8',
  /** Today's date. Always paired with the "Today" label — never colour alone (NFR-6). */
  today: '#B45309',
  danger: '#DC2626',
} as const;

export type Colour = keyof typeof colour;

export const typography = {
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 16, fontWeight: '600' },
  caption: { fontSize: 11, lineHeight: 14, fontWeight: '400' },
} as const;

export type TypographyVariant = keyof typeof typography;
