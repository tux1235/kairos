/**
 * Design tokens — the seed of the design system (Dev A, P1).
 *
 * Only the values P0 already commits to are here. Colour must never be the sole carrier of
 * information (NFR-6), so every semantic token below is expected to ship alongside a
 * non-colour affordance (icon, label, or pattern) when components arrive in P1.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export type Spacing = keyof typeof spacing;
