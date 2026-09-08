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
import { DEFAULT_WORKING_HOURS, clampWorkingHours } from '@kairos/ui';
import type { WeekStart, WorkingHours } from '@kairos/ui';

/** Versioned for the same reason `kairos.events.v1` is: a shape change is a new key. */
export const SETTINGS_KEY = 'kairos.settings.v1';

export interface CalendarSettings {
  /** 0 = Sunday, 1 = Monday. What the month grid, the year and the week view start on. */
  weekStartsOn: WeekStart;
  /** The month view's leading gutter of ISO week numbers. */
  weekNumbers: boolean;
  /** When the working day starts and ends, in the viewer's own zone. */
  workingHours: WorkingHours;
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

/** Write the settings, replacing whatever was there. */
export async function writeSettings(settings: CalendarSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    // The same silence NFR-9 objects to in `writeEvents`, and it costs the same as it does in
    // `writeAppearance`: a setting that failed to save is one press to set again.
    console.warn('Kairos: could not save the settings to this device.', error);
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
  };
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
