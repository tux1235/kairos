/**
 * A repeating event, as the occurrences the board draws (FR-5, #115).
 *
 * **A repeating event is stored once, as its series, and expanded only for the window being
 * looked at.** The expansion is `packages/core`'s `expandRecurrence` — covered by the golden files
 * NFR-3 asks for — and nothing here does date arithmetic of its own beyond keeping an all-day
 * occurrence a whole local day. What this file owns is the window, the name an occurrence goes by,
 * and how an edit made on one occurrence moves its series.
 *
 * **The rule is held in the home zone.** `StoredEvent` has no zone of its own, and this client
 * writes the home zone into `event.tz` whenever it saves, so for everything the phone authors the
 * two are the same. An event authored in another zone (P3's providers) would keep its wall-clock
 * time in the wrong zone across a DST change that only one of the two zones has; PROJECT.md
 * carries that as debt rather than widening `StoredEvent` before anything needs it.
 */
import { expandRecurrence, instantToZoned, parseRRule, zonedToInstant } from '@kairos/core';
import { draftFromEvent } from '@kairos/ui';
import type { EventDraft, GridEvent } from '@kairos/ui';
import type { StoredEvent } from './calendar-store';

const DAY_MS = 86_400_000;

/**
 * How far ahead search looks for a repeating event's next occurrence. A little over a year, so a
 * yearly birthday is found and a daily rule is not expanded for a decade.
 */
const SEARCH_HORIZON_MS = 400 * DAY_MS;

/**
 * Between an occurrence's id and the series it belongs to. Event ids are uuids or `local-n`, so
 * the separator can never be part of one.
 */
const SEPARATOR = '@';

/** What an occurrence's id says: which series, and which of its starts. `null` for a plain id. */
export function occurrenceOf(id: string): { seriesId: string; startMs: number } | null {
  const at = id.lastIndexOf(SEPARATOR);
  if (at === -1) return null;
  const startMs = Number(id.slice(at + 1));
  if (!Number.isFinite(startMs)) return null;
  return { seriesId: id.slice(0, at), startMs };
}

/**
 * The events to draw between `fromMs` (inclusive) and `toMs` (exclusive).
 *
 * An event that does not repeat is passed through as it is — the view builders already decide
 * what falls in their range. A repeating one becomes each occurrence that **overlaps** the window,
 * so an overnight block that began before it still shows its morning.
 *
 * **A rule the engine refuses is drawn as the event it was stored as.** `parseRRule` throws on
 * what it does not support rather than guessing; hiding the appointment in answer would be the
 * worse failure, and its first instance is at least true.
 */
export function occurrencesIn(
  events: readonly StoredEvent[],
  fromMs: number,
  toMs: number,
  timeZone: string,
): StoredEvent[] {
  const drawn: StoredEvent[] = [];
  for (const event of events) {
    const starts = startsOf(event, fromMs, toMs, timeZone);
    if (starts === null) {
      drawn.push(event);
      continue;
    }
    for (const startMs of starts) drawn.push(occurrence(event, startMs, timeZone));
  }
  return drawn;
}

/**
 * The occurrence search lists a repeating event under: the first one that has not ended yet.
 *
 * The series itself when it does not repeat, when every occurrence is over, or when its rule
 * cannot be read — the same fallback the board makes.
 */
export function nextOccurrence(event: StoredEvent, nowMs: number, timeZone: string): StoredEvent {
  const starts = startsOf(event, nowMs, nowMs + SEARCH_HORIZON_MS, timeZone);
  const first = starts?.[0];
  return first === undefined ? event : occurrence(event, first, timeZone);
}

/** A tapped event, open in the editor: the draft, and which occurrence it was opened on. */
export interface OpenedEvent {
  draft: EventDraft;
  /** The start of the occurrence that was tapped, or `null` for an event that does not repeat. */
  occurrenceStartMs: number | null;
}

/**
 * Open what was tapped — a block, an agenda row or a search result — in the editor.
 *
 * The draft is the **stored** event's (`find`), under the series' id, so Save and Delete act on
 * what is stored; its times are the tapped occurrence's, so the sheet reads the day that was
 * tapped. The grid never draws location, notes or alerts, which is why they are looked up.
 */
export function openEvent(
  tapped: GridEvent,
  find: (id: string) => StoredEvent | undefined,
): OpenedEvent {
  const occurrence = occurrenceOf(tapped.id);
  const stored = find(occurrence?.seriesId ?? tapped.id);
  return {
    draft: draftFromEvent(
      { ...tapped, id: stored?.id ?? tapped.id },
      stored?.location,
      stored?.notes,
      stored?.alerts,
      stored?.alarm,
      stored?.rrule ?? null,
    ),
    occurrenceStartMs: occurrence === null || stored === undefined ? null : occurrence.startMs,
  };
}

/** What Save stores for a draft `openEvent` opened: the series, moved per `seriesDraft`. */
export function draftToSave(
  opened: OpenedEvent,
  find: (id: string) => StoredEvent | undefined,
): EventDraft {
  const { draft, occurrenceStartMs } = opened;
  const series = draft.id === null ? undefined : find(draft.id);
  if (occurrenceStartMs === null || series === undefined) return draft;
  return seriesDraft(draft, occurrenceStartMs, series);
}

/**
 * The draft to save, for an edit made on the occurrence that started at `occurrenceStartMs`.
 *
 * Every edit is to the whole series in this version (#116 is the per-occurrence half). **The
 * series moves by what the occurrence was moved by** — the owner's call on #115 — so a tap on the
 * third week, a change of time, and Save shift every week rather than dragging the series' start
 * forward to the week that happened to be open.
 *
 * An event that stops repeating is saved where it was shown: the person was looking at that date
 * when they said it happens once.
 */
export function seriesDraft(
  draft: EventDraft,
  occurrenceStartMs: number,
  series: StoredEvent,
): EventDraft {
  if (draft.rrule === null) return draft;
  const startMs = series.startMs + (draft.startMs - occurrenceStartMs);
  return { ...draft, startMs, endMs: startMs + (draft.endMs - draft.startMs) };
}

/** The starts of `event`'s occurrences overlapping the window; `null` when it is not a series. */
function startsOf(
  event: StoredEvent,
  fromMs: number,
  toMs: number,
  timeZone: string,
): number[] | null {
  if (event.rrule === null) return null;
  try {
    const rule = parseRRule(event.rrule);
    const duration = event.endMs - event.startMs;
    return expandRecurrence(instantToZoned(event.startMs, timeZone), timeZone, rule, {
      // An occurrence overlaps the window when it starts before the window ends and ends after
      // it begins — so the lower bound is on the start, one duration earlier.
      rangeStart: fromMs - duration + 1,
      rangeEnd: toMs,
    });
  } catch {
    return null;
  }
}

/** One occurrence of `series`, starting at `startMs`. */
function occurrence(series: StoredEvent, startMs: number, timeZone: string): StoredEvent {
  return {
    ...series,
    id: series.id + SEPARATOR + startMs,
    startMs,
    endMs: series.allDay
      ? wholeDaysLater(startMs, series.endMs - series.startMs, timeZone)
      : startMs + (series.endMs - series.startMs),
  };
}

/**
 * The local midnight a whole number of days after `startMs`.
 *
 * An all-day event is stored as local midnight to local midnight, so its length in milliseconds
 * is 23 or 25 hours when it was saved across a DST change. Adding that length to every occurrence
 * would put the end of each one an hour off midnight; counting days does not.
 */
function wholeDaysLater(startMs: number, durationMs: number, timeZone: string): number {
  const days = Math.max(1, Math.round(durationMs / DAY_MS));
  const start = instantToZoned(startMs, timeZone);
  const civil = new Date(Date.UTC(start.year, start.month - 1, start.day + days));
  return zonedToInstant(
    {
      year: civil.getUTCFullYear(),
      month: civil.getUTCMonth() + 1,
      day: civil.getUTCDate(),
      hour: 0,
      minute: 0,
      second: 0,
    },
    timeZone,
  );
}
