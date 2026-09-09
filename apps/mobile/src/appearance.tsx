/**
 * Where the appearance choice lives between launches (FR-15).
 *
 * `ThemeProvider` holds the preference in memory, which made the one real setting in the product
 * behave like a toggle: a cold start went back to following the phone, and a user who had
 * deliberately overridden it had to override it again every morning.
 *
 * **The read and the write are here rather than in `packages/ui`**, and that is the whole reason
 * this file exists. `ThemeProvider` is in the design system, which depends on nothing native and
 * has no storage — putting AsyncStorage behind it would put a native module behind every
 * component that imports a `Button`, the same argument that keeps `react-native-safe-area-context`
 * out of `Sheet`. So the app reads the choice, hands it down as `initial`, and is told about a
 * new one through `onPreferenceChange`. The design system stays pure and still owns the palette.
 *
 * `event-storage.ts` is the shape this copies, down to the versioned key.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNotices } from './notices';
import { ThemeProvider } from '@kairos/ui';
import type { ColourScheme, ThemePreference } from '@kairos/ui';
import type { ReactNode } from 'react';

/** Versioned for the same reason `kairos.events.v1` is: a shape change is a new key. */
export const APPEARANCE_KEY = 'kairos.appearance.v1';

const PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];

/**
 * The stored choice, or `null` for a device that has never been told one.
 *
 * `null` is not `'system'` by accident — they mean the same thing to the provider, but only one
 * of them is a decision the user made, and `writeAppearance` is what puts the other on the disk.
 */
export async function readAppearance(): Promise<ThemePreference | null> {
  try {
    return parseAppearance(await AsyncStorage.getItem(APPEARANCE_KEY));
  } catch {
    // Site data blocked is the ordinary case. Unreadable and never-written are the same answer
    // to a caller whose only fallback is the phone's own setting.
    return null;
  }
}

/** Write the choice, replacing whatever was there. `false` means it did not land (NFR-9). */
export async function writeAppearance(preference: ThemePreference): Promise<boolean> {
  try {
    await AsyncStorage.setItem(APPEARANCE_KEY, preference);
    return true;
  } catch (error) {
    console.warn('Kairos: could not save the appearance setting to this device.', error);
    return false;
  }
}

/**
 * Read what came out of storage, or `null` if it is not one of the three preferences.
 *
 * Checked rather than trusted, like `parseStoredEvents`: the value is a string an older build of
 * this app or a hand-edited `localStorage` wrote, and an unrecognised one must fall back to the
 * phone rather than reach `palettes[scheme]` and index it with nothing.
 */
export function parseAppearance(raw: string | null): ThemePreference | null {
  return PREFERENCES.includes(raw as ThemePreference) ? (raw as ThemePreference) : null;
}

export interface AppearanceProviderProps {
  children: ReactNode;
  /**
   * Overrides the OS scheme, passed straight through. Only tests pass it, for the reason
   * `ThemeProvider` documents: `useColorScheme()` reports `light` under jsdom regardless.
   */
  systemScheme?: ColourScheme;
}

/**
 * `ThemeProvider`, with the device's answer already in it.
 *
 * **Nothing renders until the read lands**, which is the same gate `useCalendarEvents` puts on
 * the board and is here for a softer reason: not correctness, but that the alternative is a
 * frame or two of the wrong bench on every cold start for exactly the user who bothered to
 * choose one. It costs the web target's static pre-render the tab bar — `useEffect` does not run
 * during static rendering, so `dist/index.html` is now the document shell alone. That was
 * already true of the board for the same reason, and a server cannot know what is on someone's
 * device.
 */
export function AppearanceProvider({ children, systemScheme }: AppearanceProviderProps) {
  const [preference, setPreference] = useState<ThemePreference | null>(null);
  const { report, clear } = useNotices();
  /** The choice as it stands, for a retry to write. See `calendar-store.tsx`. */
  const latest = useRef<ThemePreference | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readAppearance().then((stored) => {
      // **A device that has never been told opens on the night bench** — owner's decision,
      // 2026-09-09, taken on the first device pass. It is a *hard* default, not a fallback:
      // Kairos opens dark even on a phone set to light, until someone says otherwise on the
      // Settings screen. `system` remains one of the three choices and is one press away.
      //
      // Still not written back. The first thing to put a preference on this disk should be
      // someone choosing one, so this stays a default rather than becoming a stored answer
      // nobody gave — which is what keeps the decision cheap to reverse.
      if (!cancelled) setPreference(stored ?? 'dark');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const remember = useCallback(
    (next: ThemePreference) => {
      // NFR-9. The cheapest of the three to lose — one press to set again — but silence is what
      // the requirement forbids, not loss, and a bench that quietly forgets itself every launch
      // is the sort of thing a user blames the whole app for.
      latest.current = next;
      void writeAppearance(next).then((ok) => {
        if (ok) clear('appearance');
        else report('appearance', () => writeAppearance(latest.current ?? next));
      });
    },
    [report, clear],
  );

  if (preference === null) return null;

  return (
    <ThemeProvider initial={preference} systemScheme={systemScheme} onPreferenceChange={remember}>
      {children}
    </ThemeProvider>
  );
}
