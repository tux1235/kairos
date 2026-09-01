import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { ThemeProvider } from '../src/theme';
import { palettes } from '../src/tokens';
import type { ColourScheme } from '../src/tokens';

/**
 * Render on one of the two boards.
 *
 * Every component reads its palette from context now, so a bare `render` throws — deliberately,
 * because a component that silently falls back to the day board is the bug a second palette
 * exists to prevent. `systemScheme` is pinned rather than left to `useColorScheme()`, which
 * reports `light` under jsdom whatever the test needs.
 */
export function renderOn(scheme: ColourScheme, ui: ReactElement) {
  return render(
    <ThemeProvider initial={scheme} systemScheme={scheme}>
      {ui}
    </ThemeProvider>,
  );
}

/** The day board, which is what most tests want. */
export function renderBoard(ui: ReactElement) {
  return renderOn('light', ui);
}

/** `#RRGGBB` → the `rgb(r, g, b)` form jsdom reports. */
export function rgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

export const day = palettes.light;
export const night = palettes.dark;
