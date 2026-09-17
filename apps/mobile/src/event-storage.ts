/**
 * Where the client's events live between launches (FR-3, NFR-2).
 *
 * **This is device storage, not the API.** ADR-002 makes the on-device copy the source of truth
 * for the UI — every read and write hits it first, and a sync engine reconciles in the
 * background — so an editor that writes through to `POST /v1/events` would be building the
 * opposite architecture and would have to be unwound. `services/api`'s write endpoints exist
 * (#17) and are not called from here on purpose; wiring them is the sync layer's job, and the
 * sync layer replaces the body of `readEvents`/`writeEvents` without the screen above noticing.
 *
 * AsyncStorage rather than SQLite, for now. ADR-002 names SQLite via WatermelonDB as the
 * eventual store, but that arrives with PowerSync and a schema; a whole-array JSON blob is what
 * a three-method store (`save`/`remove`/`find`) over a few dozen events actually needs, and
 * anything more would be a schema built for a sync engine that is not here yet (CLAUDE.md §7).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { normaliseTags } from '@kairos/ui';
import type { OccurrenceOverride, OccurrencePatch, StoredEvent } from './calendar-store';

/**
 * The key carries the version, so a shape change is a new key rather than a migration.
 *
 * Nothing in P2 is user data worth migrating — it is fixtures plus whatever the owner typed on a
 * dev build — and a migration path written before there is a second shape is a guess about what
 * the second shape will be. When real accounts exist, this is sync's problem, not a key's.
 */
export const EVENTS_KEY = 'kairos.events.v1';

/**
 * Read the stored events, or `null` if there are none to read.
 *
 * `null` means "this device has never been written to" and `[]` means "the user deleted
 * everything". Both open on an empty calendar now that there is no demo calendar to seed.
 */
export async function readEvents(): Promise<StoredEvent[] | null> {
  try {
    return parseStoredEvents(await AsyncStorage.getItem(EVENTS_KEY));
  } catch {
    // A storage read can fail outright — a browser with site data blocked is the ordinary case.
    // Unreadable and never-written are the same thing to a caller: an empty calendar either way.
    return null;
  }
}

/**
 * Write the events, replacing whatever was there. `false` means it did not land.
 *
 * **The answer is returned rather than swallowed**, which is what NFR-9 asks for: a storage
 * failure must be surfaced and retryable, never silent. Until the `Notice` existed there was
 * nowhere to surface it, and a `console.warn` on a phone is not anywhere; now the caller reports
 * it and the shell offers a retry. This is the costly one of the three — an event that failed to
 * save is on the board and gone at the next launch.
 *
 * A boolean rather than a thrown error: every caller's answer to a failure is the same one
 * sentence, none of them can act on *which* exception it was, and a rejected promise from a
 * fire-and-forget write is an unhandled rejection waiting to happen.
 */
export async function writeEvents(events: readonly StoredEvent[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(EVENTS_KEY, JSON.stringify(events));
    return true;
  } catch (error) {
    console.warn('Kairos: could not save events to this device.', error);
    return false;
  }
}

/**
 * Parse what came out of storage, or `null` if it is not a list of events.
 *
 * Every field is checked rather than trusted. The blob is JSON someone else's code wrote — an
 * older build of this app, or a hand-edited `localStorage` on the web target — and a `startMs`
 * that arrives as a string does not fail here, it fails days later as a block drawn in 1970.
 * A blob that fails the check is discarded whole: a half-read calendar is worse than an empty
 * one, because the missing half is invisible.
 */
export function parseStoredEvents(raw: string | null): StoredEvent[] | null {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  if (!parsed.every(isStoredEvent)) return null;
  return parsed.map(withAlertFields);
}

function isStoredEvent(value: unknown): value is StoredEvent {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as Record<string, unknown>;
  return (
    typeof event.id === 'string' &&
    typeof event.title === 'string' &&
    Number.isFinite(event.startMs) &&
    Number.isFinite(event.endMs) &&
    typeof event.allDay === 'boolean' &&
    typeof event.colour === 'string' &&
    typeof event.location === 'string' &&
    typeof event.notes === 'string'
  );
}

/**
 * An event read back from a device that predates alerts, given the fields it is missing.
 *
 * **Not part of `isStoredEvent`, deliberately.** A blob that fails the check is discarded whole,
 * and a calendar written before FR-6 has no `alerts` on any of its events — so requiring the
 * field would have wiped the calendar of every dogfooding phone the moment this shipped, which
 * is the one failure NFR-2 cannot have. Absent means none, the way it does in
 * `settings-storage.ts`, and the key stays `v1` because nothing needs migrating: a field with a
 * correct answer when it is missing is not a shape change.
 *
 * `alarm` (#49) is the second field to arrive this way and takes the same treatment for the same
 * reason — absent means a notification, which is what every event written before it got.
 */
function withAlertFields(event: StoredEvent): StoredEvent {
  const raw = event as { alerts?: unknown; alarm?: unknown };
  const alerts = Array.isArray(raw.alerts)
    ? raw.alerts.filter((offset): offset is number => Number.isFinite(offset))
    : [];
  // `rrule` (#115) is the third field to arrive after the key was minted; absent is a one-off.
  const rrule = typeof (event as { rrule?: unknown }).rrule === 'string' ? event.rrule : null;
  // `exdates` (#116) is the fourth, and stays absent where it was absent — absent means none.
  // `overrides` (ADR-008) is the fifth, the same way.
  const { exdates, overrides, ...rest } = event as StoredEvent & {
    exdates?: unknown;
    overrides?: unknown;
  };
  const cancelled = Array.isArray(exdates)
    ? exdates.filter((start): start is number => Number.isFinite(start))
    : undefined;
  const changed = Array.isArray(overrides) ? overrides.flatMap(readOverride) : undefined;
  // FR-13's own colour and tags (ADR-010) are the sixth and seventh: absent is the calendar's colour
  // and no tags. A colour that is not a hex is dropped the way `0001` refuses one for a calendar.
  const { ownColour, tags } = event as { ownColour?: unknown; tags?: unknown };
  return {
    ...rest,
    alerts,
    alarm: raw.alarm === true,
    ownColour: typeof ownColour === 'string' && HEX_COLOUR.test(ownColour) ? ownColour : null,
    tags: Array.isArray(tags)
      ? normaliseTags(tags.filter((tag): tag is string => typeof tag === 'string'))
      : [],
    rrule,
    ...(cancelled === undefined ? {} : { exdates: cancelled }),
    ...(changed === undefined ? {} : { overrides: changed }),
  };
}

/** `calendar.colour`'s check in `0001_init.sql`, which ADR-010 gives `event.colour` too. */
const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/**
 * One stored override, or none when its key cannot be read. A field of the wrong type is dropped
 * from the patch rather than losing the whole change — the same trade `alerts` makes above.
 */
function readOverride(value: unknown): OccurrenceOverride[] {
  if (typeof value !== 'object' || value === null) return [];
  const { at, patch } = value as { at?: unknown; patch?: unknown };
  if (typeof at !== 'number' || !Number.isFinite(at)) return [];
  const fields = (typeof patch === 'object' && patch !== null ? patch : {}) as Record<
    string,
    unknown
  >;
  const read: OccurrencePatch = {};
  if (typeof fields.title === 'string') read.title = fields.title;
  if (Number.isFinite(fields.startMs)) read.startMs = fields.startMs as number;
  if (Number.isFinite(fields.endMs)) read.endMs = fields.endMs as number;
  if (typeof fields.allDay === 'boolean') read.allDay = fields.allDay;
  if (typeof fields.location === 'string') read.location = fields.location;
  if (typeof fields.notes === 'string') read.notes = fields.notes;
  if (Array.isArray(fields.alerts)) {
    read.alerts = fields.alerts.filter((offset): offset is number => Number.isFinite(offset));
  }
  if (typeof fields.alarm === 'boolean') read.alarm = fields.alarm;
  return [{ at, patch: read }];
}

/** The prefix on an id this client minted, as opposed to one that came from the seed. */
const LOCAL_ID = /^local-(\d+)$/;

/** An id for a locally created event. Local, not a UUID: nothing here is a database key yet. */
export function localId(counter: number): string {
  return `local-${counter}`;
}

/**
 * Where the local id counter has to restart so it cannot mint an id that already exists.
 *
 * The counter used to live only in memory, which was correct while the events did too. Now that
 * they outlive the process, a fresh counter starting at 1 mints `local-1` on top of the
 * `local-1` already on the board — a save that silently overwrites an unrelated event. Reading
 * the counter back off the events themselves keeps the two from ever disagreeing.
 */
export function nextLocalCounter(events: readonly StoredEvent[]): number {
  let highest = 0;
  for (const event of events) {
    const match = LOCAL_ID.exec(event.id);
    if (match !== null) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}
