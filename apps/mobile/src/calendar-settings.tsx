/**
 * The shell's settings (FR-15), read once and shared by every screen.
 *
 * `calendar-store.tsx` is the shape this copies, and for the same reason: the board reads the
 * week start and the working day, the Settings screen writes them, and two screens each holding
 * their own copy would leave the board drawing a Monday week the user had just changed to a
 * Sunday one. One context makes that unreachable rather than merely unlikely.
 *
 * **Nothing renders until the read lands**, the gate `AppearanceProvider` already puts on the
 * shell. It is not a loading state: the board's opening anchor is snapped to a week start, so a
 * frame drawn on the default would put the week view on the wrong Monday and then move it under
 * the reader. It costs one storage read on top of the appearance one — both are on the cold
 * start the bundle is loading through anyway.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { WeekStart, WorkingHours } from '@kairos/ui';
import { readSettings, writeSettings } from './settings-storage';
import type { CalendarSettings, DefaultAlerts } from './settings-storage';

export interface SettingsStore extends CalendarSettings {
  setWeekStartsOn: (weekStartsOn: WeekStart) => void;
  setWeekNumbers: (weekNumbers: boolean) => void;
  setWorkingHours: (workingHours: WorkingHours) => void;
  setDefaultAlerts: (defaultAlerts: DefaultAlerts) => void;
}

const SettingsContext = createContext<SettingsStore | null>(null);

export interface SettingsProviderProps {
  children: ReactNode;
  /** Overrides the device's copy. Only tests pass it, to start from a known set. */
  initial?: CalendarSettings;
}

export function SettingsProvider({ children, initial }: SettingsProviderProps) {
  const [settings, setSettings] = useState<CalendarSettings | null>(initial ?? null);

  useEffect(() => {
    if (initial !== undefined) return;
    let cancelled = false;
    void readSettings().then((stored) => {
      if (!cancelled) setSettings(stored);
    });
    return () => {
      cancelled = true;
    };
    // `initial` is deliberately not a dependency: it is read once, on mount, because a caller
    // changing it mid-life would be changing the device under a running app.
  }, []);

  /**
   * Change one setting and persist the result.
   *
   * The write is fired off rather than awaited, for the reason `calendar-store.tsx` gives: the
   * screen redraws from state and not from storage. It writes from inside the updater because
   * that is the only place holding both the current settings and the next ones — and because an
   * effect watching `settings` cannot tell a change from the first read landing, so it would
   * write back exactly what it had just read.
   */
  const change = useCallback((patch: Partial<CalendarSettings>) => {
    setSettings((current) => {
      if (current === null) return current;
      const next = { ...current, ...patch };
      void writeSettings(next);
      return next;
    });
  }, []);

  const setWeekStartsOn = useCallback(
    (weekStartsOn: WeekStart) => change({ weekStartsOn }),
    [change],
  );
  const setWeekNumbers = useCallback((weekNumbers: boolean) => change({ weekNumbers }), [change]);
  const setWorkingHours = useCallback(
    (workingHours: WorkingHours) => change({ workingHours }),
    [change],
  );
  const setDefaultAlerts = useCallback(
    (defaultAlerts: DefaultAlerts) => change({ defaultAlerts }),
    [change],
  );

  if (settings === null) return null;

  return (
    <SettingsContext.Provider
      value={{
        ...settings,
        setWeekStartsOn,
        setWeekNumbers,
        setWorkingHours,
        setDefaultAlerts,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

/** The shell's settings. Throws outside the provider: there is no sensible empty set. */
export function useSettings(): SettingsStore {
  const store = useContext(SettingsContext);
  if (store === null) throw new Error('useSettings outside SettingsProvider');
  return store;
}
