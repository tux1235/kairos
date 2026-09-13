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
import type { EventDraft, GridEvent, OccurrenceScope } from '@kairos/ui';
import type { CalendarStore, StoredEvent } from './calendar-store';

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

type Find = (id: string) => StoredEvent | undefined;

/**
 * What a save or a delete does to the store: events to save, each with the cancelled occurrences
 * it should carry (`undefined` keeps what is stored), and ids to remove. Applied in that order.
 */
export interface OccurrencePlan {
  saves: { draft: EventDraft; exdates?: number[] }[];
  removes: string[];
}

/**
 * Which occurrences Save and Delete may apply to, for the editor to ask about (#116).
 *
 * One answer means there is nothing to ask. **`This and following` is not offered on the first
 * occurrence**, where it is the same thing as `All events`; and **`This event` is not offered for a
 * change to the Repeat row**, because one occurrence cannot repeat on a rule of its own.
 */
export function occurrenceScopes(
  opened: OpenedEvent,
  edited: EventDraft,
  find: Find,
): { save: OccurrenceScope[]; remove: OccurrenceScope[] } {
  const series = seriesOf(opened, find);
  if (series === null) return { save: ['all'], remove: ['all'] };
  const first = opened.occurrenceStartMs === series.startMs;
  const scopes: OccurrenceScope[] = first ? ['this', 'all'] : ['this', 'following', 'all'];
  return {
    save: edited.rrule === series.rrule ? scopes : scopes.filter((scope) => scope !== 'this'),
    remove: scopes,
  };
}

/**
 * What Save stores, for an edit made on the occurrence `opened` was opened on (#116).
 *
 * - **This event** cancels the occurrence and saves the edit as an event of its own. It is not
 *   linked back to its series — the owner's call, so no `override_payload` shape has to be agreed
 *   first — so deleting the series later leaves it standing.
 * - **This and following** ends the series just before the occurrence and starts a new one from
 *   the edit, which takes the cancellations after the split with it.
 * - **All events** moves the series by what the occurrence was moved by (`seriesDraft`).
 */
export function planSave(
  opened: OpenedEvent,
  scope: OccurrenceScope,
  find: Find,
  timeZone: string,
): OccurrencePlan {
  const { draft, occurrenceStartMs: at } = opened;
  const series = seriesOf(opened, find);
  if (series === null || at === null) return { saves: [{ draft }], removes: [] };
  const exdates = series.exdates ?? [];
  const moved = draft.startMs - at;

  if (scope === 'this') {
    return {
      saves: [
        { draft: storedDraft(series), exdates: [...exdates, at] },
        { draft: { ...draft, id: null, rrule: null }, exdates: [] },
      ],
      removes: [],
    };
  }

  if (scope === 'following' && at !== series.startMs) {
    const sameRule = draft.rrule === series.rrule;
    return {
      saves: [
        {
          draft: { ...storedDraft(series), rrule: endedBefore(series.rrule, at) },
          exdates: exdates.filter((start) => start < at),
        },
        {
          draft: {
            ...draft,
            id: null,
            rrule:
              sameRule && draft.rrule !== null
                ? countFrom(series, at, draft.rrule, timeZone)
                : draft.rrule,
          },
          // A different rule makes different dates, and a cancellation on one of the old ones would
          // hide nothing — or the wrong thing.
          exdates: sameRule
            ? exdates.filter((start) => start >= at).map((start) => start + moved)
            : [],
        },
      ],
      removes: [],
    };
  }

  const saved = seriesDraft(draft, at, series);
  // The series moved, so its cancellations move with it — left where they were, they would stop
  // matching and every cancelled occurrence would come back.
  if (moved === 0 || exdates.length === 0 || saved.rrule === null)
    return { saves: [{ draft: saved }], removes: [] };
  return { saves: [{ draft: saved, exdates: exdates.map((start) => start + moved) }], removes: [] };
}

/** Carry a plan out against the store: its saves, then its removals. */
export function applyPlan(
  store: { save: CalendarStore['save']; remove: CalendarStore['remove'] },
  plan: OccurrencePlan,
): void {
  for (const { draft, exdates } of plan.saves) store.save(draft, exdates);
  for (const id of plan.removes) store.remove(id);
}

/** What Delete does, pressed on the occurrence `opened` was opened on (#116). */
export function planDelete(
  opened: OpenedEvent,
  scope: OccurrenceScope,
  find: Find,
): OccurrencePlan {
  const { draft, occurrenceStartMs: at } = opened;
  const series = seriesOf(opened, find);
  if (series === null || at === null) {
    return { saves: [], removes: draft.id === null ? [] : [draft.id] };
  }
  const exdates = series.exdates ?? [];

  if (scope === 'this') {
    return { saves: [{ draft: storedDraft(series), exdates: [...exdates, at] }], removes: [] };
  }
  if (scope === 'following' && at !== series.startMs) {
    return {
      saves: [
        {
          draft: { ...storedDraft(series), rrule: endedBefore(series.rrule, at) },
          exdates: exdates.filter((start) => start < at),
        },
      ],
      removes: [],
    };
  }
  return { saves: [], removes: [series.id] };
}

/**
 * The draft to save, for an edit made on the occurrence that started at `occurrenceStartMs` and
 * applied to the whole series.
 *
 * **The series moves by what the occurrence was moved by** — the owner's call on #115 — so a tap
 * on the third week, a change of time, and Save shift every week rather than dragging the series'
 * start forward to the week that happened to be open.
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

/** The stored series `opened` is an occurrence of, or `null` for anything that does not repeat. */
function seriesOf(opened: OpenedEvent, find: Find): StoredEvent | null {
  if (opened.occurrenceStartMs === null || opened.draft.id === null) return null;
  const series = find(opened.draft.id);
  return series === undefined || series.rrule === null ? null : series;
}

/** A stored event as the draft that would save it unchanged. */
function storedDraft(event: StoredEvent): EventDraft {
  return draftFromEvent(event, event.location, event.notes, event.alerts, event.alarm, event.rrule);
}

/**
 * `rule`, ended just before the occurrence starting at `atMs`.
 *
 * `UNTIL` is inclusive (RFC 5545 §3.3.10), so it is set a second earlier, and written in UTC — the
 * form the engine requires of an `UNTIL` with a time. It replaces any `COUNT` or `UNTIL` the rule
 * had, since the two cannot be combined and the earlier end is the one that now holds.
 */
function endedBefore(rule: string | null, atMs: number): string | null {
  if (rule === null) return null;
  const until = new Date(atMs - 1000)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  return [...withoutParts(rule, ['COUNT', 'UNTIL']), 'UNTIL=' + until].join(';');
}

/**
 * `rule` for a series continuing `series` from `atMs`: a `COUNT` gives up the occurrences already
 * had before the split, so the two halves still add up to the count that was set.
 *
 * Counted on the raw pattern, without cancellations — an excluded date still uses up a `COUNT`
 * slot (RFC 5545 §3.8.5.1), which is what `expandRecurrence` does too.
 */
function countFrom(series: StoredEvent, atMs: number, rule: string, timeZone: string): string {
  const count = /(?:^|;)COUNT=(\d+)/.exec(rule);
  if (count === null) return rule;
  let before: number;
  try {
    before = expandRecurrence(
      instantToZoned(series.startMs, timeZone),
      timeZone,
      parseRRule(rule),
      {
        rangeEnd: atMs,
      },
    ).length;
  } catch {
    return rule;
  }
  return [...withoutParts(rule, ['COUNT']), 'COUNT=' + Math.max(1, Number(count[1]) - before)].join(
    ';',
  );
}

function withoutParts(rule: string, names: readonly string[]): string[] {
  return rule.split(';').filter((part) => !names.includes(part.split('=')[0] ?? ''));
}

/**
 * The starts of `event`'s occurrences overlapping the window; `null` when it is not a series.
 * A cancelled occurrence (#116) is not one of them.
 */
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
    const starts = expandRecurrence(instantToZoned(event.startMs, timeZone), timeZone, rule, {
      // An occurrence overlaps the window when it starts before the window ends and ends after
      // it begins — so the lower bound is on the start, one duration earlier.
      rangeStart: fromMs - duration + 1,
      rangeEnd: toMs,
    });
    const cancelled = event.exdates ?? [];
    return cancelled.length === 0 ? starts : starts.filter((start) => !cancelled.includes(start));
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
