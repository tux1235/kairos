/**
 * The Schedule tab's last saved job, kept on this device (#469, D-2).
 *
 * **The draft is kept here because the server can't give it back.** A saved job's request holds
 * keys (`s3`, `p12`) and nothing else (SSD §12.2), so the names a coordinator typed — sessions,
 * rooms, everyone in them — exist only in the draft they typed them into. Answers come in over
 * days, so the draft has to outlast the app: the tab opens on it again, under its job's id.
 * Another device has the job but not its names; PROJECT.md carries that as debt.
 *
 * **Matches are kept with it** (`Matches`): whose each unmatched answer is, as the coordinator
 * said. There is nowhere on the server to put them either.
 *
 * Storage can be refused (a private window, blocked site data). Then the job is kept for as long
 * as the tab is open, which is what the draft was before.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Matches } from './schedule-availability';

/** Versioned like `kairos.events.v1`: a shape change is a new key. */
export const SCHEDULE_DRAFT_KEY = 'kairos.schedule-draft.v1';

export interface StoredScheduleDraft<Job> {
  jobId: string;
  /** The wizard's own state, as the screen holds it. */
  job: Job;
  matches: Matches;
}

/** The saved job, or `null` for none, or for something this build can't read. */
export async function readScheduleDraft<Job>(): Promise<StoredScheduleDraft<Job> | null> {
  try {
    const raw = await AsyncStorage.getItem(SCHEDULE_DRAFT_KEY);
    if (raw === null) return null;
    const stored = JSON.parse(raw) as Partial<StoredScheduleDraft<Job>> | null;
    if (
      typeof stored?.jobId !== 'string' ||
      typeof stored.job !== 'object' ||
      stored.job === null ||
      typeof stored.matches !== 'object' ||
      stored.matches === null
    ) {
      return null;
    }
    return { jobId: stored.jobId, job: stored.job, matches: stored.matches };
  } catch {
    return null;
  }
}

export async function writeScheduleDraft<Job>(draft: StoredScheduleDraft<Job>): Promise<void> {
  try {
    await AsyncStorage.setItem(SCHEDULE_DRAFT_KEY, JSON.stringify(draft));
  } catch (error) {
    console.warn('Kairos: could not keep the schedule job on this device.', error);
  }
}

/** New job: the device forgets the last one. The job itself stays on the server. */
export async function clearScheduleDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SCHEDULE_DRAFT_KEY);
  } catch {
    // Nothing kept is what was asked for; a failed removal leaves it to be replaced.
  }
}
