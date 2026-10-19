/**
 * Between the row PowerSync replicates and the event the board draws.
 *
 * Two shapes exist for good reasons and neither should move to meet the other. `schema.ts`
 * mirrors Postgres because PowerSync replicates columns verbatim; `StoredEvent` is what
 * `@kairos/ui` renders. **Everything lossy or ambiguous about crossing between them is in this
 * file**, and it is pure — no database, no clock — so the awkward cases are ordinary unit tests
 * rather than something only a device can prove.
 */
import { instantToZoned, zonedToInstant } from '@kairos/core';
import { normaliseTags, taskNotes } from '@kairos/ui';
import type { OccurrenceOverride, OccurrencePatch, StoredEvent } from '../calendar-store';
import type { NamedTaskGroup } from '@kairos/ui';
import type { StoredTask } from '../task-store';

/** One replicated `event` row, as SQLite hands it back. Every column may be null (0001 allows). */
export interface EventRow {
  id: string;
  calendar_id: string | null;
  title: string | null;
  start_utc: string | null;
  end_utc: string | null;
  tz: string | null;
  all_day: number | null;
  location: string | null;
  notes: string | null;
  rrule?: string | null;
  /** JSON array text (`0005`). Absent on a row that replicated before the column existed. */
  alerts?: string | null;
  alarm?: number | null;
  /** The event's own colour (`0006`), or null for its calendar's. Absent the same way. */
  colour?: string | null;
  /** JSON array text (`0006`), `text[]` being an array like `alerts`. Absent the same way. */
  tags?: string | null;
}

/**
 * Parse a replicated timestamp to a UTC instant in milliseconds.
 *
 * **This is the seam where calendar bugs live, so it is deliberately strict about one thing:
 * a timestamp with no zone is read as UTC, never as device-local.** `0001_init.sql` stores
 * `timestamptz` and every value crossing this boundary is an absolute instant (SSD §6.4); a
 * naive read would shift every event by the device's offset, which is the failure the SSD names
 * as the single most common source of calendar bugs and is invisible in any zone that happens
 * to be UTC when you test it.
 *
 * Two spellings arrive in practice — `2026-09-11T09:00:00Z` and Postgres's own
 * `2026-09-11 09:00:00+00` — and both mean the same instant. `null` for anything unparseable,
 * so a corrupt row is dropped by the caller rather than drawn at the epoch.
 */
export function parseInstant(value: string | null): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  // Postgres separates date and time with a space; ISO-8601 wants `T`.
  const isoish = trimmed.replace(' ', 'T');
  // A bare `+00` is a valid Postgres offset and not a valid ISO one; `Date.parse` rejects it.
  const zoned = /([+-]\d{2})$/.test(isoish) ? `${isoish}:00` : isoish;
  // No zone marker at all: say UTC rather than letting the runtime assume local.
  const explicit = /(Z|[+-]\d{2}:\d{2})$/.test(zoned) ? zoned : `${zoned}Z`;
  const ms = Date.parse(explicit);
  return Number.isNaN(ms) ? null : ms;
}

/** A UTC instant as the ISO-8601 text the `event` column takes. */
export function formatInstant(ms: number): string {
  return new Date(ms).toISOString();
}

/**
 * The alerts array, or `[]` for anything that is not one.
 *
 * The column is JSON text — PowerSync's spelling of `integer[]` — so malformed content means the
 * row was damaged rather than that the user has an unusual reminder. `[]` loses a reminder and keeps the
 * event; throwing would lose the event too, which is the worse of the two.
 */
export function parseAlerts(value: string | null): number[] {
  if (value === null) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is number => typeof entry === 'number' && Number.isFinite(entry),
    );
  } catch {
    return [];
  }
}

/**
 * The tags on this row, as an event keeps them (ADR-010).
 *
 * The same JSON text `parseAlerts` reads, and the same trade on damage: the tags are lost, the
 * event is not. `normaliseTags` because the column's own rule is only that no tag is null or
 * empty — ADR-010 leaves trimmed and unique-ignoring-case to the client, so a row written by
 * another client can hold spellings this board does not, and reading is where they are made
 * to hold.
 */
export function parseTags(value: string | null): string[] {
  if (value === null) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return normaliseTags(parsed.filter((entry): entry is string => typeof entry === 'string'));
  } catch {
    return [];
  }
}

/**
 * How an instant on this row reads on the board, which works in the home zone.
 *
 * **ADR-008 decision 1: an all-day event's dates are read in its own `tz`.** It is stored as
 * midnight to midnight there, and the board draws every all-day event as midnight to midnight in
 * the home zone, so the same wall-clock time is carried from one zone to the other and the dates
 * survive. Read in the home zone instead, an event authored in Auckland lands a day early in
 * Zagreb. A timed event is one instant for everybody and is left alone.
 *
 * A zone this client cannot read keeps the instant as stored: possibly a day off, never lost.
 * Saving such an event back writes it in the home zone (`toEventWrite`), with the same dates.
 */
export function boardInstant(row: EventRow, homeZone: string): (ms: number) => number {
  const zone = row.tz;
  if (row.all_day !== 1 || zone === null || zone === homeZone) return (ms) => ms;
  return (ms) => {
    try {
      return zonedToInstant(instantToZoned(ms, zone), homeZone);
    } catch {
      return ms;
    }
  };
}

/**
 * A replicated row, as the board's event.
 *
 * `null` when the row cannot be drawn — no start, no end, or an unparseable one. A calendar
 * silently omitting an event is bad; drawing it at 1970 is worse, and the caller reports the
 * count rather than swallowing it.
 *
 * `colour` is the owning `calendar` row's, which the caller supplies because it has the calendar
 * in hand and this function will not query. It is what the event is **drawn** in unless the event
 * chose its own (`0006`, ADR-010), which replaces it; the choice itself stays on `ownColour`, so
 * an event that has not chosen follows its calendar when that changes colour. `homeZone` is the
 * zone the board is drawn in (`boardInstant`).
 */
export function toStoredEvent(row: EventRow, colour: string, homeZone: string): StoredEvent | null {
  const startMs = parseInstant(row.start_utc);
  const endMs = parseInstant(row.end_utc);
  if (startMs === null || endMs === null) return null;
  const read = boardInstant(row, homeZone);
  return {
    id: row.id,
    ...(row.calendar_id === null ? {} : { calendarId: row.calendar_id }),
    title: row.title ?? '',
    startMs: read(startMs),
    endMs: read(endMs),
    allDay: row.all_day === 1,
    // An own colour replaces its calendar's, which is what `colour` means everywhere else on the
    // board (`EventEditor`'s `ownColour ?? zeroColour`). Drawing the calendar's here instead put a
    // coloured event in the editor with its colour and on the board without it.
    colour: row.colour ?? colour,
    location: row.location ?? '',
    notes: row.notes ?? '',
    alerts: parseAlerts(row.alerts ?? null),
    alarm: row.alarm === 1,
    // FR-13's own colour and tags (ADR-010, `0006`). Absent on a row that replicated before the
    // columns existed, which reads as the calendar's colour and no tags — what it meant then.
    ownColour: row.colour ?? null,
    tags: parseTags(row.tags ?? null),
    // Empty and absent both mean an event that happens once.
    rrule: row.rrule === undefined || row.rrule === null || row.rrule === '' ? null : row.rrule,
  };
}

/**
 * One `event_exception` row carrying an `override_payload`, as the occurrence it changes
 * (ADR-008 decision 3, `openapi.yaml`'s `EventOverride`).
 *
 * The payload is a partial patch in wire spelling; the patch keeps only what the board draws, so
 * `url`, `busy_status` and `tz` stay on the row and out of it. Its instants — the key and any new
 * start or end — are read the way the series' are (`boardInstant`), so an all-day occurrence of a
 * series from another zone keeps its date. `null` for a payload that is not a JSON object or an
 * occurrence that cannot be placed: the generated occurrence is drawn, and nothing is lost but
 * the change.
 */
export function toOverride(
  series: EventRow,
  recurrenceId: string | null,
  payload: string | null,
  homeZone: string,
): OccurrenceOverride | null {
  const at = parseInstant(recurrenceId);
  if (at === null || payload === null) return null;
  let wire: unknown;
  try {
    wire = JSON.parse(payload);
  } catch {
    return null;
  }
  if (typeof wire !== 'object' || wire === null || Array.isArray(wire)) return null;
  const fields = wire as Record<string, unknown>;

  const readKey = boardInstant(series, homeZone);
  const readTime = boardInstant(
    {
      ...series,
      tz: typeof fields.tz === 'string' ? fields.tz : series.tz,
      all_day: typeof fields.all_day === 'boolean' ? (fields.all_day ? 1 : 0) : series.all_day,
    },
    homeZone,
  );
  const patch: OccurrencePatch = {};
  if (typeof fields.title === 'string') patch.title = fields.title;
  const startMs = typeof fields.start_utc === 'string' ? parseInstant(fields.start_utc) : null;
  if (startMs !== null) patch.startMs = readTime(startMs);
  const endMs = typeof fields.end_utc === 'string' ? parseInstant(fields.end_utc) : null;
  if (endMs !== null) patch.endMs = readTime(endMs);
  if (typeof fields.all_day === 'boolean') patch.allDay = fields.all_day;
  // `location` and `notes` are nullable on the wire and never null on the board.
  if (typeof fields.location === 'string' || fields.location === null)
    patch.location = fields.location ?? '';
  if (typeof fields.notes === 'string' || fields.notes === null) patch.notes = fields.notes ?? '';
  if (Array.isArray(fields.alerts)) {
    patch.alerts = fields.alerts.filter(
      (entry): entry is number => typeof entry === 'number' && Number.isFinite(entry),
    );
  }
  if (typeof fields.alarm === 'boolean') patch.alarm = fields.alarm;
  return { at: readKey(at), patch };
}

/** Payload fields a provider may set that this client neither draws nor writes, so keeps. */
const KEPT_PAYLOAD_FIELDS = ['url', 'busy_status'];

/**
 * A patch as the `override_payload` to write (`EventOverride`): only the fields it holds, in wire
 * spelling. `previous` is the payload being replaced, whose `url` and `busy_status` are carried
 * over rather than blanked — the same care `saveSyncedEvent` takes over `etag`. Its `tz` is not:
 * the series is written in the home zone in the same save (`toEventWrite`), and so are these
 * instants.
 */
export function toOverridePayload(patch: OccurrencePatch, previous: string | null): string {
  const wire: Record<string, unknown> = {};
  if (patch.title !== undefined) wire.title = patch.title;
  if (patch.startMs !== undefined) wire.start_utc = formatInstant(patch.startMs);
  if (patch.endMs !== undefined) wire.end_utc = formatInstant(patch.endMs);
  if (patch.allDay !== undefined) wire.all_day = patch.allDay;
  if (patch.location !== undefined) wire.location = patch.location;
  if (patch.notes !== undefined) wire.notes = patch.notes;
  if (patch.alerts !== undefined) wire.alerts = patch.alerts;
  if (patch.alarm !== undefined) wire.alarm = patch.alarm;
  try {
    const old: unknown = previous === null ? null : JSON.parse(previous);
    if (typeof old === 'object' && old !== null && !Array.isArray(old)) {
      for (const field of KEPT_PAYLOAD_FIELDS) {
        if (field in old) wire[field] = (old as Record<string, unknown>)[field];
      }
    }
  } catch {
    // An unreadable previous payload has nothing worth keeping.
  }
  return JSON.stringify(wire);
}

/** A cancelled `event_exception` row: which series, and which of its occurrences. */
export interface CancelledRow {
  event_id: string | null;
  recurrence_id: string | null;
}

/**
 * The cancelled occurrences of each series, by event id (#116), in order.
 *
 * A row whose instant cannot be read is skipped rather than failing the calendar: the occurrence
 * it meant to hide is drawn, which is the recoverable one of the two mistakes.
 */
export function exdatesByEvent(rows: readonly CancelledRow[]): Map<string, number[]> {
  const byEvent = new Map<string, number[]>();
  for (const row of rows) {
    const startMs = parseInstant(row.recurrence_id);
    if (row.event_id === null || startMs === null) continue;
    byEvent.set(row.event_id, [...(byEvent.get(row.event_id) ?? []), startMs]);
  }
  for (const starts of byEvent.values()) starts.sort((a, b) => a - b);
  return byEvent;
}

/** The columns of an `event` row this client writes. Server-owned ones are absent, not blank. */
export interface EventWrite {
  id: string;
  calendar_id: string;
  title: string;
  start_utc: string;
  end_utc: string;
  tz: string;
  all_day: number;
  location: string;
  notes: string;
  rrule: string | null;
  /** JSON array text, as the column holds it on the device. */
  alerts: string;
  alarm: number;
  /** The event's own colour, or null for its calendar's (ADR-010). */
  colour: string | null;
  /** JSON array text, like `alerts` — `tags` is `text[]` (ADR-010). */
  tags: string;
}

/**
 * The board's event as the row to write.
 *
 * `tz` is passed in rather than read from the event because `StoredEvent` has no zone — the
 * board works in instants — and the column is `NOT NULL`. The caller's answer is the home zone
 * (`useHomeTimeZone`), which is what authoring in the app means. It is also the zone a repeating
 * event's wall-clock time is held in (`occurrences.ts`).
 *
 * `rrule` is the Repeat row's (#115), written as the event carries it — which, for a rule the row
 * cannot express, is exactly as it was read. The reminders are the event's own since `0005`
 * (ADR-008), so they are written with it, and so are its colour and tags since `0006` (ADR-010) —
 * both the series', never one occurrence's. `url`, `busy_status`, `etag` and both timestamps are
 * left to their `0001` defaults or to whatever already replicated: this client must not
 * overwrite a provider's `etag` with a blank.
 */
export function toEventWrite(event: StoredEvent, calendarId: string, tz: string): EventWrite {
  return {
    id: event.id,
    calendar_id: calendarId,
    title: event.title,
    start_utc: formatInstant(event.startMs),
    end_utc: formatInstant(event.endMs),
    tz,
    all_day: event.allDay ? 1 : 0,
    location: event.location,
    notes: event.notes,
    rrule: event.rrule,
    alerts: JSON.stringify(event.alerts),
    alarm: event.alarm ? 1 : 0,
    colour: event.ownColour,
    tags: JSON.stringify(event.tags),
  };
}

/** One replicated `task` row (`0015`, #455), as SQLite hands it back. */
export interface TaskRow {
  id: string;
  title: string | null;
  due_utc: string | null;
  due_tz: string | null;
  /** Postgres `boolean` → 0/1. */
  due_all_day: number | null;
  event_id: string | null;
  occurrence_start_utc: string | null;
  completed_at: string | null;
  /** `0020`'s group (#537), or null. */
  group_id: string | null;
  /** `0028`'s notes (#762), or null. */
  notes: string | null;
}

/**
 * A replicated task, as the board's (#467, ADR-022).
 *
 * **A date-only due is a date, read in the zone it was set in** — ADR-008's all-day rule, which
 * `0015` follows: it is stored as midnight in `due_tz`, and is carried to the home zone's midnight
 * of the same date, as `boardInstant` carries an all-day event. A timed due is one instant for
 * everybody and is left alone. Done is `completed_at` being set.
 *
 * **A linked task has no due of its own** (ADR-022 decision 4): its due is its occurrence's start,
 * which `resolveTasks` reads from the event. Kept here as ADR-022 says to draw one whose
 * occurrence cannot be found: due at `occurrence_start_utc`, not all-day.
 *
 * `null` for a row that cannot be drawn: no title, or a due that does not parse.
 */
export function toStoredTask(row: TaskRow, homeZone: string): StoredTask | null {
  if (row.title === null || row.title.trim() === '') return null;
  const linked = row.event_id !== null;
  const raw = linked ? row.occurrence_start_utc : row.due_utc;
  const due = parseInstant(raw);
  if (raw !== null && due === null) return null;
  const allDay = !linked && row.due_all_day === 1;
  const zone = row.due_tz;
  let dueMs = due;
  if (due !== null && allDay && zone !== null && zone !== homeZone) {
    try {
      dueMs = zonedToInstant(instantToZoned(due, zone), homeZone);
    } catch {
      // A zone this client cannot read keeps the instant: possibly a day off, never lost.
    }
  }
  return {
    id: row.id,
    title: row.title,
    dueMs,
    allDay,
    done: row.completed_at !== null,
    ...(linked && due !== null ? { eventId: row.event_id!, occurrenceStartMs: due } : {}),
    ...(row.group_id === null ? {} : { groupId: row.group_id }),
    ...(taskNotes(row.notes) === undefined ? {} : { notes: row.notes! }),
  };
}

/** One replicated `task_group` row (`0020`, #537), as SQLite hands it back. */
export interface TaskGroupRow {
  id: string;
  name: string | null;
  position: number | null;
}

/** A replicated group, or `null` for one with no name to show (the server refuses a blank one). */
export function toTaskGroup(row: TaskGroupRow): NamedTaskGroup | null {
  if (row.name === null || row.name.trim() === '') return null;
  return { id: row.id, name: row.name, position: row.position ?? 0 };
}

/** The columns of a `task` row a save writes. `completed_at` is the tick's own write. */
export interface TaskWrite {
  title: string;
  due_utc?: string | null;
  due_tz?: string | null;
  due_all_day?: number;
  event_id?: string | null;
  occurrence_start_utc?: string | null;
  notes: string | null;
}

/**
 * The board's task, as the columns a save writes.
 *
 * The due is written in the home zone, which is what setting it in the app means — the zone
 * `toEventWrite` is handed for an event. Instant and zone come together or not at all (`0015`'s
 * `task_due_whole`). **A linked task writes its title and notes alone**: its due is its event's, and
 * `task_linked_has_no_due` refuses one of its own. A standalone one clears the link, so a task
 * whose event could not be found becomes standalone when it is saved with a due.
 */
export function toTaskWrite(task: StoredTask, tz: string): TaskWrite {
  const notes = taskNotes(task.notes) ?? null;
  if (task.eventId !== undefined) return { title: task.title, notes };
  return {
    title: task.title,
    notes,
    due_utc: task.dueMs === null ? null : formatInstant(task.dueMs),
    due_tz: task.dueMs === null ? null : tz,
    due_all_day: task.dueMs !== null && task.allDay ? 1 : 0,
    event_id: null,
    occurrence_start_utc: null,
  };
}

/**
 * The board's task as every column a whole write sets (`putSyncedTasks`, #467): a linked task's
 * link and no due, or a standalone one's due and no link.
 */
export function toTaskPut(task: StoredTask, tz: string): TaskWrite {
  if (task.eventId === undefined || task.occurrenceStartMs === undefined) {
    return toTaskWrite({ ...task, eventId: undefined }, tz);
  }
  return {
    title: task.title,
    notes: taskNotes(task.notes) ?? null,
    due_utc: null,
    due_tz: null,
    due_all_day: 0,
    event_id: task.eventId,
    occurrence_start_utc: formatInstant(task.occurrenceStartMs),
  };
}
