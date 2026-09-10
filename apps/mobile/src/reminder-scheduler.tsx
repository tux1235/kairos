/**
 * When the OS gets told about the calendar (FR-6).
 *
 * Above the tabs, like the calendar store and the settings, because reminders belong to the app
 * rather than to a screen: alerts have to be laid down when an event is edited from search, from
 * the board, or not at all — and the Settings screen has to be able to read whether the OS will
 * deliver them without owning the answer.
 *
 * It holds no alerts of its own. The events are the alerts; `planReminders` turns them into a
 * list, and this decides when that list is worth laying down again.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useCalendarStore } from './calendar-store';
import { useHomeTimeZone } from './home-time-zone';
import { notifications } from './notifications';
import { planReminders } from './reminders';
import type { AlarmDelivery, ReminderPermission } from './reminders';

export interface ReminderStore {
  /** What the OS will do with an alert today. */
  permission: ReminderPermission;
  /** Ask for permission. Does nothing once the answer can no longer change. */
  request: () => void;
  /** How many alerts are currently laid down — what a person can check the feature by. */
  scheduled: number;
  /** Whether the phone has a screen where an alarm's sound is chosen (#49). Android alone. */
  canOpenAlarmSettings: boolean;
  /** Open it. The channel is created on the way, so there is always something to show. */
  openAlarmSettings: () => void;
  /** What ticking an event's Alarm switch actually does here (#49). */
  alarmDelivery: AlarmDelivery;
}

const ReminderContext = createContext<ReminderStore | null>(null);

export interface RemindersProviderProps {
  children: ReactNode;
  /** Overrides what the OS says. Only tests pass it, to start from a known answer. */
  initialPermission?: ReminderPermission;
  /**
   * Overrides whether this platform has an alarm-sound screen. Only tests pass it.
   *
   * The harness renders through `react-native-web`, so `Platform.OS` is `web` there and the
   * platform's own answer is always `false` — which would leave the row that depends on it
   * unrenderable, and therefore untested, on the only target that can run a test at all.
   */
  canOpenAlarmSettings?: boolean;
  /**
   * Overrides what an alarm does here. Only tests pass it.
   *
   * Same reason as `canOpenAlarmSettings`: the harness runs on `react-native-web`, so the
   * platform's own answer is always `none` there and the two readings that matter on a phone
   * would be unreachable from a test.
   */
  alarmDelivery?: AlarmDelivery;
}

export function RemindersProvider({
  children,
  initialPermission,
  canOpenAlarmSettings = notifications.hasAlarmChannelSettings,
  alarmDelivery = notifications.alarmDelivery,
}: RemindersProviderProps) {
  const store = useCalendarStore();
  const homeTimeZone = useHomeTimeZone();
  const [permission, setPermission] = useState<ReminderPermission>(
    initialPermission ?? 'undetermined',
  );
  const [scheduled, setScheduled] = useState(0);

  useEffect(() => {
    if (initialPermission !== undefined) return;
    let cancelled = false;
    void notifications.readPermission().then((status) => {
      if (!cancelled) setPermission(status);
    });
    return () => {
      cancelled = true;
    };
    // Read once, on mount, for the reason `SettingsProvider` gives about its own `initial`.
  }, []);

  /**
   * Lay the whole plan down again whenever the calendar or the answer changes.
   *
   * **Unlike the three storage providers, this one gates nothing.** A missing alert is a
   * notification that does not arrive; a board that waits for the notification system is a
   * calendar you cannot read. So the shell renders straight away and the alerts catch up.
   *
   * Without permission the plan is empty rather than skipped, so a person who turns Kairos's
   * notifications off in the OS has the pending ones taken down rather than left to arrive from
   * a decision they have already reversed.
   */
  useEffect(() => {
    if (!store.ready) return;
    const plan =
      permission === 'granted'
        ? planReminders(store.events, Date.now(), { timeZone: homeTimeZone })
        : [];
    let cancelled = false;
    void notifications.replaceScheduled(plan).then(() => {
      if (!cancelled) setScheduled(plan.length);
    });
    return () => {
      cancelled = true;
    };
  }, [store.ready, store.events, permission, homeTimeZone]);

  const request = useCallback(() => {
    void notifications.requestPermission().then(setPermission);
  }, []);

  // Nothing to report back: the phone takes over from here, and what the user changes on that
  // screen belongs to the channel rather than to anything this app stores.
  const openAlarmSettings = useCallback(() => {
    void notifications.openAlarmChannelSettings();
  }, []);

  return (
    <ReminderContext.Provider
      value={{
        permission,
        request,
        scheduled,
        canOpenAlarmSettings,
        openAlarmSettings,
        alarmDelivery,
      }}
    >
      {children}
    </ReminderContext.Provider>
  );
}

/** What the OS will do with this calendar's alerts. Throws outside the provider. */
export function useReminders(): ReminderStore {
  const store = useContext(ReminderContext);
  if (store === null) throw new Error('useReminders outside RemindersProvider');
  return store;
}
