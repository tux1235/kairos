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
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { FreeTimeSettings, WeekStart, WorkingHours } from '@kairos/ui';
import { readSettings, writeSettings } from './settings-storage';
import { useNotices } from './notices';
import type { CalendarSettings, DefaultAlerts } from './settings-storage';

export interface SettingsStore extends CalendarSettings {
  setWeekStartsOn: (weekStartsOn: WeekStart) => void;
  setWeekNumbers: (weekNumbers: boolean) => void;
  setWorkingHours: (workingHours: WorkingHours) => void;
  setWorkingHoursOn: (workingHoursOn: boolean) => void;
  setDefaultAlerts: (defaultAlerts: DefaultAlerts) => void;
  setFreeTime: (freeTime: FreeTimeSettings) => void;
  setLiveActivity: (liveActivity: boolean) => void;
}

const SettingsContext = createContext<SettingsStore | null>(null);

export interface SettingsProviderProps {
  children: ReactNode;
  /** Overrides the device's copy. Only tests pass it, to start from a known set. */
  initial?: CalendarSettings;
}

export function SettingsProvider({ children, initial }: SettingsProviderProps) {
  const [settings, setSettings] = useState<CalendarSettings | null>(initial ?? null);
  const { report, clear } = useNotices();
  /** The settings as they stand, for a retry to write. See `calendar-store.tsx`. */
  const latest = useRef<CalendarSettings | null>(null);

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
  const change = useCallback(
    (patch: Partial<CalendarSettings>) => {
      setSettings((current) => {
        if (current === null) return current;
        const next = { ...current, ...patch };
        // NFR-9, the same way `calendar-store.tsx` does it: the failure is stated, and the retry
        // writes whatever the settings are when it is pressed rather than the patch that failed.
        latest.current = next;
        void writeSettings(next).then((ok) => {
          if (ok) clear('settings');
          else report('settings', () => writeSettings(latest.current ?? next));
        });
        return next;
      });
    },
    [report, clear],
  );

  const setWeekStartsOn = useCallback(
    (weekStartsOn: WeekStart) => change({ weekStartsOn }),
    [change],
  );
  const setWeekNumbers = useCallback((weekNumbers: boolean) => change({ weekNumbers }), [change]);
  const setWorkingHours = useCallback(
    (workingHours: WorkingHours) => change({ workingHours }),
    [change],
  );
  const setWorkingHoursOn = useCallback(
    (workingHoursOn: boolean) => change({ workingHoursOn }),
    [change],
  );
  const setDefaultAlerts = useCallback(
    (defaultAlerts: DefaultAlerts) => change({ defaultAlerts }),
    [change],
  );

  const setFreeTime = useCallback((freeTime: FreeTimeSettings) => change({ freeTime }), [change]);
  const setLiveActivity = useCallback(
    (liveActivity: boolean) => change({ liveActivity }),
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
        setWorkingHoursOn,
        setDefaultAlerts,
        setFreeTime,
        setLiveActivity,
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
