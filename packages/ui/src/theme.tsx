import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes } from './tokens';
import type { ColourScheme, Palette } from './tokens';

/**
 * Which board is showing, and who decided.
 *
 * `system` is the default and the honest one: a calendar should follow the phone it is on. The
 * other two are the user overriding that, which FR-15 lists as a setting and which the
 * appearance control in Settings writes directly.
 */
export type ThemePreference = ColourScheme | 'system';

export interface Theme {
  /** The palette to draw with. */
  colour: Palette;
  /** The board actually showing, after `system` has been resolved. */
  scheme: ColourScheme;
  /** What the user chose, which is not the same thing. */
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** Flip to the other board. Resolves `system` first, so the first press always visibly moves. */
  toggle: () => void;
}

const ThemeContext = createContext<Theme | null>(null);

export interface ThemeProviderProps {
  children: ReactNode;
  /** Starting preference. Tests pin this; the app leaves it at `system`. */
  initial?: ThemePreference;
  /**
   * Overrides the OS scheme. Only tests pass it — `useColorScheme()` reports `light` under
   * jsdom whatever the assertion needs.
   */
  systemScheme?: ColourScheme;
}

export function ThemeProvider({ children, initial = 'system', systemScheme }: ThemeProviderProps) {
  const [preference, setPreference] = useState<ThemePreference>(initial);
  const osScheme = useColorScheme();
  const system: ColourScheme = systemScheme ?? (osScheme === 'dark' ? 'dark' : 'light');
  const scheme: ColourScheme = preference === 'system' ? system : preference;

  const toggle = useCallback(() => {
    setPreference((current) => {
      const showing = current === 'system' ? system : current;
      return showing === 'dark' ? 'light' : 'dark';
    });
  }, [system]);

  const value = useMemo<Theme>(
    () => ({ colour: palettes[scheme], scheme, preference, setPreference, toggle }),
    [scheme, preference, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Throws outside a provider rather than falling back to the light board. A component that
 * silently renders the wrong board is the failure mode a second palette exists to prevent, and
 * it would only show up on someone else's phone.
 */
export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside <ThemeProvider>');
  return theme;
}

/** The palette alone, which is what most components want. */
export function useColour(): Palette {
  return useTheme().colour;
}
