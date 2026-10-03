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
import { draftFromEvent, tagsIn } from '@kairos/ui';
import type { EventDraft, GridEvent, Invitee, OccurrenceScope } from '@kairos/ui';
import type {
  CalendarStore,
  OccurrenceOverride,
  OccurrencePatch,
  StoredEvent,
} from './calendar-store';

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

/** The id the board draws one occurrence of a series under: the series, and the start the rule gave it. */
export function occurrenceId(seriesId: string, startMs: number): string {
  return seriesId + SEPARATOR + startMs;
}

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
    const occurrences = occurrencesOf(event, fromMs, toMs, timeZone);
    if (occurrences === null) drawn.push(event);
    else drawn.push(...occurrences);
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
  return occurrencesOf(event, nowMs, nowMs + SEARCH_HORIZON_MS, timeZone)?.[0] ?? event;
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
 * tapped. The grid never draws location, notes or alerts, which is why they are looked up — on
 * the occurrence as changed, when it was changed on its own (ADR-008).
 */
export function openEvent(
  tapped: GridEvent,
  find: (id: string) => StoredEvent | undefined,
): OpenedEvent {
  const occurrence = occurrenceOf(tapped.id);
  const stored = find(occurrence?.seriesId ?? tapped.id);
  const patch = stored?.overrides?.find((it) => it.at === occurrence?.startMs)?.patch;
  const shown = stored === undefined ? undefined : { ...stored, ...patch };
  return {
    draft: draftFromEvent(
      { ...tapped, id: stored?.id ?? tapped.id },
      shown?.location,
      shown?.notes,
      shown?.alerts,
      shown?.alarm,
      stored?.rrule ?? null,
      // The series' own, never an occurrence's (ADR-010 decision 3).
      stored?.ownColour ?? null,
      stored?.tags,
      // #236: the calendar it is already in, so the editor's row reads it rather than `Default`
      // and a save that changed nothing cannot move the event.
      stored?.calendarId ?? null,
      // #308: the series', like its tags — Google invites people to the whole series.
      stored?.invitees,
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
  /** `exdates` and `overrides` each replace the series' own when given, and keep them when not. */
  saves: { draft: EventDraft; exdates?: number[]; overrides?: OccurrenceOverride[] }[];
  removes: string[];
}

/**
 * Which occurrences Save and Delete may apply to, for the editor to ask about (#116).
 *
 * One answer means there is nothing to ask. **`This and following` is not offered on the first
 * occurrence**, where it is the same thing as `All events`; and **`This event` is not offered for a
 * change to the Repeat row**, because one occurrence cannot repeat on a rule of its own.
 *
 * **A change to only the colour or tags is not asked about at all** (owner, 2026-09-17): both
 * belong to the series (ADR-010 decision 3), so every answer would change every week, and a
 * question whose answers all do the same thing is not a question. Who is invited is the same
 * (#308): an invitation goes to the whole series.
 */
export function occurrenceScopes(
  opened: OpenedEvent,
  edited: EventDraft,
  find: Find,
  timeZone: string,
): { save: OccurrenceScope[]; remove: OccurrenceScope[] } {
  const series = seriesOf(opened, find);
  if (series === null) return { save: ['all'], remove: ['all'] };
  const first = opened.occurrenceStartMs === series.startMs;
  const scopes: OccurrenceScope[] = first ? ['this', 'all'] : ['this', 'following', 'all'];
  const at = opened.occurrenceStartMs ?? series.startMs;
  const save = onlyFiledDifferently(series, occurrence(series, at, timeZone), edited)
    ? ['all' as const]
    : edited.rrule === series.rrule
      ? scopes
      : scopes.filter((scope) => scope !== 'this');
  return { save, remove: scopes };
}

/**
 * What Save stores, for an edit made on the occurrence `opened` was opened on (#116).
 *
 * - **This event** saves what the edit changed as an override on the series (ADR-008 decision 3):
 *   only the fields that differ from the occurrence the rule makes, so a later edit to the series
 *   still reaches the rest, and deleting the series takes it along. An edit that changes nothing
 *   leaves no override.
 * - **This and following** ends the series just before the occurrence and starts a new one from
 *   the edit, which takes the cancellations and overrides after the split with it.
 * - **All events** moves the series by what the occurrence was moved by (`seriesDraft`), and its
 *   cancellations' and overrides' keys with it, so they still name their occurrences.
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
  // Measured from where the occurrence was shown, which is its own start once it was moved on its
  // own (ADR-008) — from the rule's start instead, the move would be applied to every week.
  const shown = series.overrides?.find((it) => it.at === at)?.patch.startMs ?? at;
  const moved = draft.startMs - shown;

  const overrides = series.overrides ?? [];
  const keepOverrides = (list: OccurrenceOverride[]) =>
    series.overrides === undefined && list.length === 0 ? {} : { overrides: list };

  if (scope === 'this') {
    const others = overrides.filter((it) => it.at !== at);
    const patch = changesFrom(occurrence({ ...series, overrides: [] }, at, timeZone), draft);
    return {
      saves: [
        {
          // Colour and tags belong to the series (ADR-010 decision 3), so a change to either is made
          // there even from one occurrence: an override cannot carry it.
          draft: {
            ...storedDraft(series),
            ownColour: draft.ownColour,
            tags: draft.tags,
            // Who is invited is the series' too (#308): an invitation is to every week.
            invitees: draft.invitees,
          },
          overrides: Object.keys(patch).length === 0 ? others : [...others, { at, patch }],
        },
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
          ...keepOverrides(overrides.filter((it) => it.at < at)),
        },
        {
          draft: {
            ...draft,
            id: null,
            // On the rule's own time, moved by the edit: the same as the draft's unless the
            // occurrence had been moved on its own.
            startMs: at + moved,
            endMs: at + moved + (draft.endMs - draft.startMs),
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
          // The opened occurrence's own override is not carried: the edit is the new series now.
          ...keepOverrides(
            sameRule
              ? overrides
                  .filter((it) => it.at > at)
                  .map((it) => ({ at: it.at + moved, patch: it.patch }))
              : [],
          ),
        },
      ],
      removes: [],
    };
  }

  const saved = seriesDraft(draft, shown, series);
  // The series moved, so its cancellations and overrides move with it — left where they were,
  // they would stop matching and every cancelled or changed occurrence would come back as generated.
  if (moved === 0 || saved.rrule === null) return { saves: [{ draft: saved }], removes: [] };
  return {
    saves: [
      {
        draft: saved,
        ...(exdates.length === 0 ? {} : { exdates: exdates.map((start) => start + moved) }),
        ...(overrides.length === 0
          ? {}
          : { overrides: overrides.map((it) => ({ at: it.at + moved, patch: it.patch })) }),
      },
    ],
    removes: [],
  };
}

/**
 * Whether `edited` changes the series' colour, tags or invitees and nothing else: nothing about `shown`, the
 * occurrence as it was opened, and not the rule.
 */
function onlyFiledDifferently(
  series: StoredEvent,
  shown: StoredEvent,
  edited: EventDraft,
): boolean {
  const filed =
    (edited.ownColour ?? null) !== series.ownColour ||
    // As sets: pressing tags on and off can leave the same ones in another order.
    tagsIn([series]).join(',').toLowerCase() !== tagsIn([edited]).join(',').toLowerCase() ||
    !sameInvitees(series.invitees ?? [], edited.invitees);
  return (
    filed && edited.rrule === series.rrule && Object.keys(changesFrom(shown, edited)).length === 0
  );
}

/**
 * What `draft` changes about `generated`, the occurrence as its rule makes it: the fields an
 * override holds (ADR-008). Location and notes are compared as the store saves them, trimmed.
 */
function changesFrom(generated: StoredEvent, draft: EventDraft): OccurrencePatch {
  const patch: OccurrencePatch = {};
  if (draft.title !== generated.title) patch.title = draft.title;
  if (draft.startMs !== generated.startMs) patch.startMs = draft.startMs;
  if (draft.endMs !== generated.endMs) patch.endMs = draft.endMs;
  if (draft.allDay !== generated.allDay) patch.allDay = draft.allDay;
  if (draft.location.trim() !== generated.location) patch.location = draft.location.trim();
  if (draft.notes.trim() !== generated.notes) patch.notes = draft.notes.trim();
  if (draft.alerts.join() !== generated.alerts.join()) patch.alerts = [...draft.alerts];
  if (draft.alarm !== generated.alarm) patch.alarm = draft.alarm;
  return patch;
}

/**
 * Carry a plan out against the store: its saves, then its removals. Returns the saved events in
 * the plan's order, so a new event's id is known to the tasks saved with it (#467).
 */
export function applyPlan(
  store: { save: CalendarStore['save']; remove: CalendarStore['remove'] },
  plan: OccurrencePlan,
): StoredEvent[] {
  const saved = plan.saves.map(({ draft, exdates, overrides }) =>
    store.save(draft, exdates, overrides),
  );
  for (const id of plan.removes) store.remove(id);
  return saved;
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
  const overrides = series.overrides;

  if (scope === 'this') {
    return {
      saves: [
        {
          draft: storedDraft(series),
          exdates: [...exdates, at],
          // `0005`: an occurrence is cancelled or changed, never both.
          ...(overrides === undefined ? {} : { overrides: overrides.filter((it) => it.at !== at) }),
        },
      ],
      removes: [],
    };
  }
  if (scope === 'following' && at !== series.startMs) {
    return {
      saves: [
        {
          draft: { ...storedDraft(series), rrule: endedBefore(series.rrule, at) },
          exdates: exdates.filter((start) => start < at),
          ...(overrides === undefined ? {} : { overrides: overrides.filter((it) => it.at < at) }),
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
  return draftFromEvent(
    event,
    event.location,
    event.notes,
    event.alerts,
    event.alarm,
    event.rrule,
    event.ownColour,
    event.tags,
    event.calendarId ?? null,
    event.invitees,
  );
}

/** Whether two lists invite the same addresses, in any order. Replies are the provider's. */
export function sameInvitees(a: readonly Invitee[], b: readonly Invitee[]): boolean {
  const key = (list: readonly Invitee[]) =>
    list
      .map((it) => it.email.toLowerCase())
      .sort()
      .join(',');
  return key(a) === key(b);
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

/**
 * `event`'s occurrences overlapping the window, in order; `null` when it is not a series.
 *
 * **An occurrence changed on its own is drawn where it now is** (ADR-008 decision 3). One moved
 * out of the window is left out, and one moved into it from a start outside it is found by asking
 * the rule whether it makes that start at all — an override naming a start the rule does not make
 * is not an appointment, and inventing one would be worse than ignoring it.
 */
function occurrencesOf(
  event: StoredEvent,
  fromMs: number,
  toMs: number,
  timeZone: string,
): StoredEvent[] | null {
  const starts = startsOf(event, fromMs, toMs, timeZone);
  if (starts === null) return null;
  const overridden = new Set((event.overrides ?? []).map((it) => it.at));
  const movedIn = [...overridden].filter(
    (at) => !starts.includes(at) && isOccurrence(event, at, timeZone),
  );
  return [...starts, ...movedIn]
    .filter((at) => {
      if (!overridden.has(at)) return true;
      const drawn = occurrence(event, at, timeZone);
      return drawn.startMs < toMs && drawn.endMs > fromMs;
    })
    .map((at) => occurrence(event, at, timeZone))
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * The occurrence of `event` whose original start is `atMs`, as drawn — moved and changed by its
 * override (ADR-008) — or `null` when the rule makes no such start or it was cancelled. What an
 * event's task is due at (ADR-022, #467).
 *
 * **An event that does not repeat is its own one occurrence, whatever `atMs` says.** The server
 * keeps a task's key equal to the event's start when it moves, but a move made on this device
 * reaches the key only once it has been round the server, and a signed-out device has no server.
 */
export function occurrenceAt(
  event: StoredEvent,
  atMs: number,
  timeZone: string,
): StoredEvent | null {
  if (event.rrule === null) return event;
  return isOccurrence(event, atMs, timeZone) ? occurrence(event, atMs, timeZone) : null;
}

/** Whether `event`'s rule makes an occurrence starting at `atMs` that was not cancelled. */
function isOccurrence(event: StoredEvent, atMs: number, timeZone: string): boolean {
  if (event.rrule === null || (event.exdates ?? []).includes(atMs)) return false;
  try {
    return expandRecurrence(
      instantToZoned(event.startMs, timeZone),
      timeZone,
      parseRRule(event.rrule),
      { rangeStart: atMs, rangeEnd: atMs + 1 },
    ).includes(atMs);
  } catch {
    return false;
  }
}

/** One occurrence of `series`, starting at `startMs`, with its own changes if it has any. */
function occurrence(series: StoredEvent, startMs: number, timeZone: string): StoredEvent {
  const generated = {
    ...series,
    id: occurrenceId(series.id, startMs),
    startMs,
    endMs: series.allDay
      ? wholeDaysLater(startMs, series.endMs - series.startMs, timeZone)
      : startMs + (series.endMs - series.startMs),
  };
  const patch = series.overrides?.find((it) => it.at === startMs)?.patch;
  return patch === undefined ? generated : { ...generated, ...patch };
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
