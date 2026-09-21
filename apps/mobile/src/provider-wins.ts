/**
 * Which provider wins the reader has not been told about yet (#165, #210, NFR-9, SSD §6.6).
 *
 * SSD §6.6 is "mirrored, not owned": when Kairos and a provider have both changed the same
 * event, the provider's copy wins — **and the user is told**. `0009_sync_conflict.sql` is the
 * durable record of that happening (ADR-012); this is the part that decides whether there is a
 * sentence to say, and `notices.tsx` is the part that says it.
 *
 * **ADR-012 deliberately left "seen" to the client**, because a row that carried its own
 * shown/unshown state would be one device answering for every device. So "seen" is a watermark
 * on this device: the instant of the newest win whose sentence this phone has already shown.
 * Two phones each tell their owner once, which is what NFR-9 asks; nothing has to be written
 * back to a table the client cannot write to anyway (ADR-012 decision 2 gives it no REST
 * surface, and PowerSync's upload path would be refused by the same design).
 *
 * **A device with no watermark says nothing and starts one.** See `baseline`.
 *
 * Only the provider-win case is here. ADR-012 decision 4 names the second case NFR-9 asks for —
 * a pending change superseded by a provider change that arrived first — and records that nothing
 * in the sync engine detects it today: it is not a distinct code path, and `pushCalendar` cannot
 * know the local write it is about to send was already obsolete. Building a detector for it is
 * scope this issue did not ask for (CLAUDE.md §4), so that half stays unbuilt and named rather
 * than approximated with a sentence that would sometimes be a lie.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import { readProviderWins, type ProviderWin } from './sync/conflict-store';

/** Versioned for the reason `kairos.settings.v1` is: a shape change is a new key. */
export const SEEN_WINS_KEY = 'kairos.provider-wins.v1';

/** What the strip has to state: how many, and which one to name. */
export interface OutstandingWins {
  count: number;
  /** The newest win's event title — `''` when that event has none. */
  title: string;
}

/**
 * The wins recorded after `seenMs`, or `null` when there are none.
 *
 * The **newest** is the one named because it is the one the reader is most likely to still
 * recognise; the count carries the rest. Strictly after, not at or after, so acknowledging a win
 * by its own instant clears exactly it.
 *
 * `wins` is newest-first, as `readProviderWins` returns it.
 */
export function outstanding(wins: readonly ProviderWin[], seenMs: number): OutstandingWins | null {
  const unseen = wins.filter((win) => win.occurredMs > seenMs);
  const newest = unseen[0];
  if (newest === undefined) return null;
  return { count: unseen.length, title: newest.title };
}

/** The instant of the newest win on the device, or `0` when there are none. Newest-first. */
function newestWin(wins: readonly ProviderWin[]): number {
  return wins[0]?.occurredMs ?? 0;
}

/**
 * The watermark a device with no record of its own starts from: **now**.
 *
 * **Everything that happened before this device got here is old.** A phone signing in to an
 * account that has been syncing for months replicates every conflict the table ever kept —
 * ADR-012 accepts that it only grows and nothing expires it — and stating them would open a new
 * device on "Your changes to 47 events were replaced", about edits made on another phone and
 * read there weeks ago. A notice is about what happened while somebody was here to have it
 * happen to them, so the first read on a device is a baseline rather than a sentence.
 *
 * **The clock rather than the newest row**, which is the whole reason this takes a `nowMs`. The
 * first read happens the moment a session opens, *before* replication has delivered anything —
 * so a high-water mark of the rows present would be `0` on a fresh device, and every one of
 * those 47 would then arrive "after" it. What makes a conflict old is when it *occurred*, which
 * the row carries and replication order does not.
 *
 * Still no lower than the newest row present, so a device whose clock is behind the server's
 * does not state a conflict that had already arrived. Skew beyond that is not fixable here: a
 * clock hours behind will state some conflicts a second device already read, which is the safe
 * direction — NFR-9 asks that the user is told, not that they are told at most once.
 */
export function baseline(wins: readonly ProviderWin[], nowMs: number): number {
  return Math.max(nowMs, newestWin(wins));
}

/**
 * What this device should be saying now, having established a baseline if it had none.
 *
 * The one call `calendar-events.ts` makes on every change to `sync_conflict`. `null` means there
 * is nothing to say — including the first read on a device, which is silent by design.
 */
export async function unseenWins(db: AbstractPowerSyncDatabase): Promise<OutstandingWins | null> {
  const wins = await readProviderWins(db);
  const seen = await readSeenWins();
  if (seen === null) {
    await writeSeenWins(baseline(wins, Date.now()));
    return null;
  }
  return outstanding(wins, seen);
}

/**
 * The reader has read it: move the watermark past every win on the device.
 *
 * Past **every** win rather than past the ones that were in the sentence, because the sentence
 * named a count and the reader dismissed that count — a win that replicated between the strip
 * being drawn and the button being pressed was on screen as part of it.
 *
 * The newest row and **not** the clock, unlike `baseline`: a win the server records while the
 * reader is pressing Dismiss is news they have not read, and moving the watermark to now would
 * swallow it.
 */
export async function acknowledgeWins(db: AbstractPowerSyncDatabase): Promise<void> {
  await writeSeenWins(newestWin(await readProviderWins(db)));
}

/** The watermark, or `null` on a device that has never had one. */
export async function readSeenWins(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(SEEN_WINS_KEY);
    if (raw === null) return null;
    const parsed = Number(raw);
    // A hand-edited or half-written value is the same as never having had one: take a fresh
    // baseline rather than compare against `NaN`, which would state every win on the device.
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Remember it. `false` means it did not land — the device is out of space or site data is
 * blocked — and the cost is that the same sentence is stated again next launch, which is the
 * right way round for a notice NFR-9 says must not be silent.
 */
export async function writeSeenWins(ms: number): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SEEN_WINS_KEY, String(ms));
    return true;
  } catch {
    return false;
  }
}
