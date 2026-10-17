/**
 * Which tab tutorials this device has seen (#609).
 *
 * `settings-storage.ts` is the shape this copies: a versioned key, a checked read, a write that
 * cannot throw. It is **this device's** rather than the account's (owner, 2026-10-17): signing
 * in is optional, so there is no account to hold it for most people, and a new phone showing the
 * three slides once more is no harm.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TutorialTabName } from '@kairos/ui';

/** Versioned for the same reason `kairos.settings.v1` is: a shape change is a new key. */
export const TUTORIALS_KEY = 'kairos.tutorials.v1';

/** The tabs that have a tutorial. Settings has none. */
export type TutorialTab = TutorialTabName;

export type SeenTutorials = Record<TutorialTab, boolean>;

export const NONE_SEEN: SeenTutorials = { calendar: false, tasks: false, schedule: false };

/** What this device has seen, or nothing when it cannot say. */
export async function readSeenTutorials(): Promise<SeenTutorials> {
  try {
    return parseSeenTutorials(await AsyncStorage.getItem(TUTORIALS_KEY));
  } catch {
    return NONE_SEEN;
  }
}

/**
 * Write what has been seen. `false` means it did not land, and nothing is said about it: the
 * cost is the tutorial showing once more, which is less than a failure strip would be.
 */
export async function writeSeenTutorials(seen: SeenTutorials): Promise<boolean> {
  try {
    await AsyncStorage.setItem(TUTORIALS_KEY, JSON.stringify(seen));
    return true;
  } catch (error) {
    console.warn('Kairos: could not save which tutorials were seen.', error);
    return false;
  }
}

/** Each tab is seen only if the blob says `true` for it; anything else is not seen. */
export function parseSeenTutorials(raw: string | null): SeenTutorials {
  if (raw === null) return NONE_SEEN;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NONE_SEEN;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return NONE_SEEN;
  const stored = parsed as Record<string, unknown>;
  return {
    calendar: stored.calendar === true,
    tasks: stored.tasks === true,
    schedule: stored.schedule === true,
  };
}
