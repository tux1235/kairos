import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes } from './tokens';
import type { ColourScheme, Palette } from './tokens';

/**
 * Which bench is showing, and who decided.
 *
 * `system` is the default and the honest one: a calendar should follow the phone it is on. The
 * other two are the user overriding that, which FR-15 lists as a setting and which the
 * appearance control in Settings writes directly.
 */
export type ThemePreference = ColourScheme | 'system';

export interface Theme {
  /** The palette to draw with. */
  colour: Palette;
  /** The bench actually showing, after `system` has been resolved. */
  scheme: ColourScheme;
  /** What the user chose, which is not the same thing. */
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** Flip to the other bench. Resolves `system` first, so the first press always visibly moves. */
  toggle: () => void;
}

const ThemeContext = createContext<Theme | null>(null);

export interface ThemeProviderProps {
  children: ReactNode;
  /** Starting preference. The app hands down what the device had; tests pin it. */
  initial?: ThemePreference;
  /**
   * Overrides the OS scheme. Only tests pass it — `useColorScheme()` reports `light` under
   * jsdom whatever the assertion needs.
   */
  systemScheme?: ColourScheme;
  /**
   * Told whenever the user chooses a preference, so somebody else can keep it.
   *
   * The provider still holds the choice for the life of the process and has no idea where it
   * goes afterwards — that is deliberate. `packages/ui` depends on nothing native, so a store
   * here would put AsyncStorage behind every component that imports a `Button`; the app reads
   * the choice, passes it in as `initial`, and writes the new one from here. It fires on a
   * *choice*, never on the initial value, so a cold start does not write back what it just read.
   */
  onPreferenceChange?: (preference: ThemePreference) => void;
}

export function ThemeProvider({
  children,
  initial = 'system',
  systemScheme,
  onPreferenceChange,
}: ThemeProviderProps) {
  const [preference, setPreference] = useState<ThemePreference>(initial);
  const osScheme = useColorScheme();
  const system: ColourScheme = systemScheme ?? (osScheme === 'dark' ? 'dark' : 'light');
  const scheme: ColourScheme = preference === 'system' ? system : preference;

  // Both the state change and the report come from here rather than from an effect watching
  // `preference`: an effect would also fire for the value that arrived as `initial`, which is
  // the app writing back what it read. And rather than from inside the updater, which React is
  // free to run twice.
  const choose = useCallback(
    (next: ThemePreference) => {
      setPreference(next);
      onPreferenceChange?.(next);
    },
    [onPreferenceChange],
  );

  const toggle = useCallback(() => {
    const showing = preference === 'system' ? system : preference;
    choose(showing === 'dark' ? 'light' : 'dark');
  }, [preference, system, choose]);

  const value = useMemo<Theme>(
    () => ({ colour: palettes[scheme], scheme, preference, setPreference: choose, toggle }),
    [scheme, preference, choose, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Throws outside a provider rather than falling back to the day bench. A component that
 * silently renders the wrong one is the failure mode a second palette exists to prevent, and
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
