/**
 * Where the calendar's settings live between launches (FR-15).
 *
 * `appearance.tsx` is the shape this copies — a versioned key, a checked read, a write that
 * cannot throw — and the appearance choice is deliberately **not** folded in here. It is read
 * before anything renders because the whole shell's palette depends on it; these are read after
 * that, and one blob would make the palette wait on settings it does not need.
 *
 * **A missing field is not a broken blob**, which is the one way this parse differs from
 * `parseStoredEvents`. There, a half-read calendar is worse than a seeded one, because the
 * missing half is invisible. Here every field has a correct answer when it is absent — the
 * default — so a build that adds a setting reads an older device's blob without throwing away
 * the week start the user chose.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BUFFER_CHOICES,
  DEFAULT_WORKING_HOURS,
  RECOVERY_CHOICES,
  TRAVEL_CHOICES,
  clampWorkingHours,
} from '@kairos/ui';
import type { FreeTimeSettings, WeekStart, WorkingHours } from '@kairos/ui';

/** Versioned for the same reason `kairos.events.v1` is: a shape change is a new key. */
export const SETTINGS_KEY = 'kairos.settings.v1';

/**
 * The alerts a new event starts with (FR-15's sixth setting), one set per kind of event.
 *
 * A **set** rather than one time, because an event may carry several alerts and the default is
 * the same shape an event's alerts are — so "no default" is the empty set rather than a `None`
 * value that has to be reasoned about separately. Offsets are signed minutes before the start,
 * the unit `alerts.ts` defines.
 */
export interface DefaultAlerts {
  timed: number[];
  allDay: number[];
}

export interface CalendarSettings {
  /** 0 = Sunday, 1 = Monday. What the month grid, the year and the week view start on. */
  weekStartsOn: WeekStart;
  /** The month view's leading gutter of ISO week numbers. */
  weekNumbers: boolean;
  /** When the working day starts and ends, in the viewer's own zone. */
  workingHours: WorkingHours;
  /**
   * Whether the working day bounds free time (#683). Off, free time and Find a time use the
   * whole day; `workingHours` is kept, and its start still places a new event (owner, 2026-10-14).
   */
  workingHoursOn: boolean;
  /** What a new event's alerts start as (FR-6, FR-15). */
  defaultAlerts: DefaultAlerts;
  /**
   * What true free time leaves out besides events (D-4, #471): on this device, like the working
   * day beside it (owner, 2026-10-08), so it needs no migration and does not follow the person
   * to another one.
   */
  freeTime: FreeTimeSettings;
  /**
   * Whether the next event shows as a Live Activity (#719, iOS only). On this device, like the
   * widget it sits beside; iOS has its own switch for it too.
   */
  liveActivity: boolean;
}

/**
 * What a device that has never been told anything opens on.
 *
 * Monday because the seeded user is in Europe/Zagreb and the grid has defaulted to it since it
 * was built; week numbers off because they are a reading most people do not count in;
 * `DEFAULT_WORKING_HOURS` because that is the 09:00 the New button already used.
 */
export const DEFAULT_SETTINGS: CalendarSettings = {
  weekStartsOn: 1,
  weekNumbers: false,
  workingHours: DEFAULT_WORKING_HOURS,
  workingHoursOn: true,
  // Ten minutes before a timed event, and nothing for an all-day one. A meeting is a thing you
  // have to arrive at, so a warning is the useful default; an all-day event is a fact about the
  // day rather than an appointment, and a push about every one of them is the noise that makes
  // people turn a calendar's notifications off altogether. Both are one press from the other.
  defaultAlerts: { timed: [10], allDay: [] },
  // No buffer and no rest: both are a person's own habits, and a default of either would hide
  // time somebody has. Travel is on, because the radar's second question (D-5) needs a figure,
  // and half an hour across town is the honest guess with no geocoder behind it.
  freeTime: { bufferMinutes: 0, travelMinutes: 30, recovery: null },
  // On, as the widget is there to add (owner's `shape`, 2026-10-21): off, most people would never
  // find it.
  liveActivity: true,
};

/** The stored settings, with a default in place of anything missing or unreadable. */
export async function readSettings(): Promise<CalendarSettings> {
  try {
    return parseSettings(await AsyncStorage.getItem(SETTINGS_KEY));
  } catch {
    // Site data blocked is the ordinary case, and it is the same answer as never-written.
    return DEFAULT_SETTINGS;
  }
}

/** Write the settings, replacing whatever was there. `false` means it did not land (NFR-9). */
export async function writeSettings(settings: CalendarSettings): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch (error) {
    console.warn('Kairos: could not save the settings to this device.', error);
    return false;
  }
}

/**
 * Read what came out of storage, field by field.
 *
 * Every value is checked rather than trusted — the blob is JSON an older build of this app or a
 * hand-edited `localStorage` wrote — and an unrecognised one falls back to its default rather
 * than reaching a grid that would draw a week starting on day `4`.
 */
export function parseSettings(raw: string | null): CalendarSettings {
  if (raw === null) return DEFAULT_SETTINGS;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof parsed !== 'object' || parsed === null) return DEFAULT_SETTINGS;
  const stored = parsed as Record<string, unknown>;

  return {
    weekStartsOn:
      stored.weekStartsOn === 0 || stored.weekStartsOn === 1
        ? stored.weekStartsOn
        : DEFAULT_SETTINGS.weekStartsOn,
    weekNumbers:
      typeof stored.weekNumbers === 'boolean' ? stored.weekNumbers : DEFAULT_SETTINGS.weekNumbers,
    workingHours: parseWorkingHours(stored.workingHours),
    workingHoursOn:
      typeof stored.workingHoursOn === 'boolean'
        ? stored.workingHoursOn
        : DEFAULT_SETTINGS.workingHoursOn,
    defaultAlerts: parseDefaultAlerts(stored.defaultAlerts),
    freeTime: parseFreeTime(stored.freeTime),
    liveActivity:
      typeof stored.liveActivity === 'boolean'
        ? stored.liveActivity
        : DEFAULT_SETTINGS.liveActivity,
  };
}

/** Each value only if it is one of the choices offered, so nothing else reaches the maths. */
function parseFreeTime(value: unknown): FreeTimeSettings {
  const fallback = DEFAULT_SETTINGS.freeTime;
  if (typeof value !== 'object' || value === null) return fallback;
  const stored = value as Record<string, unknown>;
  const rest = stored.recovery as { afterBusyMinutes?: unknown; restMinutes?: unknown } | null;
  return {
    bufferMinutes:
      BUFFER_CHOICES.find((it) => it === stored.bufferMinutes) ?? fallback.bufferMinutes,
    travelMinutes:
      TRAVEL_CHOICES.find((it) => it === stored.travelMinutes) ?? fallback.travelMinutes,
    recovery:
      rest === null
        ? null
        : (RECOVERY_CHOICES.find(
            (it) =>
              it !== null &&
              typeof rest === 'object' &&
              it.afterBusyMinutes === rest.afterBusyMinutes &&
              it.restMinutes === rest.restMinutes,
          ) ?? fallback.recovery),
  };
}

/**
 * The stored default alerts, made into two sets of real offsets.
 *
 * Each list is filtered rather than rejected: one bad entry in a hand-edited blob should cost
 * that entry, not the whole setting. Sorted and de-duplicated on the way in for the reason
 * `toggleAlert` does it on the way through — two devices that were told the same thing must
 * read the same way.
 */
function parseDefaultAlerts(value: unknown): DefaultAlerts {
  if (typeof value !== 'object' || value === null) return DEFAULT_SETTINGS.defaultAlerts;
  const stored = value as Record<string, unknown>;
  return {
    timed: parseAlertList(stored.timed, DEFAULT_SETTINGS.defaultAlerts.timed),
    allDay: parseAlertList(stored.allDay, DEFAULT_SETTINGS.defaultAlerts.allDay),
  };
}

function parseAlertList(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return [...fallback];
  const offsets = value.filter((offset): offset is number => Number.isFinite(offset));
  return [...new Set(offsets)].sort((a, b) => a - b);
}

/**
 * The stored working day, made into an interval that exists.
 *
 * Two numbers is not enough to be a working day — `clampWorkingHours` is what makes the pair an
 * interval, and it is where a `startHour` of `25` stops being the client's problem.
 */
function parseWorkingHours(value: unknown): WorkingHours {
  if (typeof value !== 'object' || value === null) return DEFAULT_WORKING_HOURS;
  const hours = value as Record<string, unknown>;
  if (!Number.isFinite(hours.startHour) || !Number.isFinite(hours.endHour)) {
    return DEFAULT_WORKING_HOURS;
  }
  return clampWorkingHours({
    startHour: hours.startHour as number,
    endHour: hours.endHour as number,
  });
}
