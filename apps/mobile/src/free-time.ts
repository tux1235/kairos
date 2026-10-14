/**
 * True free time on the board (D-4, #471): what `packages/core`'s `computeTrueFreeTime` takes
 * away, said in the board's words.
 *
 * **Core decides what is free** (#464, Dev C's): busy time, then the hours outside the working
 * day, travel, buffers and rests, each piece labelled by why. What this file owns is the question
 * it is asked — the person's own events as the board draws them (`occurrencesIn`, so a cancelled
 * week and a week moved on its own are right) against the settings on this device — and the
 * answer's words: the screened time's labels, the editor's sentence and its free slots.
 *
 * **Every timed event counts as busy, and no all-day one does.** `StoredEvent` carries no
 * `busy_status`, so a timed event takes its time, as the editor's clash check already assumes
 * (`conflicts.ts`); an all-day event (a birthday, a holiday) takes none, the way that check leaves
 * it out (ADR-008). **Working hours apply every day** (owner, 2026-10-08): the board's single range
 * is one list of hours repeated across the week, which leaves the open reconciliation with the
 * DB's per-weekday shape where PROJECT.md has it.
 */
import { computeTrueFreeTime, findFreeSlots, instantToZoned, zonedToInstant } from '@kairos/core';
import type { FreeTimeOptions, Interval, LocatedEvent, WeeklyHours } from '@kairos/core';
import { formatWorkingHours } from '@kairos/ui';
import type { EventDraft, FreeSlot, FreeTimeSettings, NotFreeTime, WorkingHours } from '@kairos/ui';
import { occurrenceOf, occurrencesIn } from './occurrences';
import type { StoredEvent } from './calendar-store';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** How far ahead "Find a time" looks, from the draft's day (owner, 2026-10-08). */
const FIND_DAYS = 14;
/** How many slots it offers: a screenful, earliest first. */
const FIND_COUNT = 6;
/** Slots start on the quarter-hour, the grid's own step, never at 10:07. */
const QUARTER = 15 * MINUTE;

export interface FreeTimeInput {
  /** The person's own events, as the board holds them (overlays already left out). */
  events: readonly StoredEvent[];
  settings: FreeTimeSettings;
  /** `null` when working hours are off (#683): the whole day can be free. */
  workingHours: WorkingHours | null;
  timeZone: string;
}

/** The board's one working-day range, as core's weekly hours: the same hours every day. */
export function weeklyHours(hours: WorkingHours): WeeklyHours {
  const range = [[clock(hours.startHour), clock(hours.endHour)]] as const;
  return { sun: range, mon: range, tue: range, wed: range, thu: range, fri: range, sat: range };
}

function clock(hour: number): string {
  return String(hour).padStart(2, '0') + ':00';
}

function options(input: FreeTimeInput): FreeTimeOptions {
  const { settings } = input;
  return {
    timeZone: input.timeZone,
    workingHours: input.workingHours === null ? undefined : weeklyHours(input.workingHours),
    bufferMinutes: settings.bufferMinutes,
    travelMinutes: settings.travelMinutes,
    recovery: settings.recovery ?? undefined,
  };
}

interface Located extends LocatedEvent {
  title: string;
}

/**
 * The occurrences between `fromMs` and `toMs`, a day wider either side so a trip or a rest that
 * starts outside the window still reaches into it, less the series `exceptId` (the event being
 * edited, which cannot be in its own way).
 */
function located(input: FreeTimeInput, fromMs: number, toMs: number, exceptId?: string | null) {
  const [from, to] = [fromMs - DAY, toMs + DAY];
  return (
    occurrencesIn(input.events, from, to, input.timeZone)
      // `occurrencesIn` passes a one-off through whatever its date, and core's travel rule takes
      // the last place anyone was, however long ago: last week's gym is not where today starts.
      .filter((event) => event.endMs > from && event.startMs < to)
      .filter((event) => exceptId == null || seriesOf(event.id) !== exceptId)
      .map((event): Located => ({
        id: event.id,
        title: event.title,
        startMs: event.startMs,
        endMs: event.endMs,
        allDay: event.allDay,
        // An all-day event is a fact about the day, not time it takes (#471's emulator check):
        // a synced birthday made the whole day busy, so nothing was free and nothing screened.
        busyStatus: event.allDay ? 'free' : 'busy',
        location: event.location,
      }))
  );
}

function seriesOf(id: string): string {
  return occurrenceOf(id)?.seriesId ?? id;
}

/**
 * Everything between `fromMs` and `toMs` that isn't free for a reason other than an event (the
 * events are drawn already), labelled for the board's screened layer. Sorted and disjoint.
 */
export function notFreeTime(input: FreeTimeInput, fromMs: number, toMs: number): NotFreeTime[] {
  const events = located(input, fromMs, toMs);
  const result = computeTrueFreeTime(
    events,
    { rangeStart: fromMs, rangeEnd: toMs },
    options(input),
  );
  return result.removed.flatMap((piece): NotFreeTime[] =>
    piece.reason === 'busy'
      ? []
      : [{ ...piece, reason: piece.reason, label: labelFor(piece.reason, piece, events) }],
  );
}

function labelFor(reason: NotFreeTime['reason'], piece: Interval, events: readonly Located[]) {
  switch (reason) {
    case 'outside_hours':
      return 'Outside hours';
    case 'buffer':
      return 'Buffer';
    case 'recovery':
      return 'Rest';
    case 'travel': {
      const place = nextPlaced(piece, events)?.location?.trim();
      return place ? `Travel to ${place}` : 'Travel';
    }
  }
}

/** The event a trip is for: the first one with a place that starts once the trip is over. */
function nextPlaced(piece: Interval, events: readonly Located[]): Located | undefined {
  return events
    .filter((event) => !event.allDay && event.location?.trim() && event.startMs >= piece.endMs)
    .sort((a, b) => a.startMs - b.startMs)[0];
}

/** The timed event nearest a piece of time: the one a buffer or a rest belongs to. */
function nearest(piece: Interval, events: readonly Located[]): Located | undefined {
  const distance = (event: Located) =>
    Math.max(0, event.startMs - piece.endMs, piece.startMs - event.endMs);
  return events
    .filter((event) => !event.allDay)
    .sort((a, b) => distance(a) - distance(b) || a.startMs - b.startMs)[0];
}

/**
 * Why the draft's time isn't free, as the editor says it beside its clashes (D-4: "saying why
 * time isn't free when asked"). The draft's own events are clashes and say so on their own, so
 * this is only the rest. `null` when it is all free, or the draft is all-day.
 */
export function whyNotFree(draft: EventDraft, input: FreeTimeInput): string | null {
  if (draft.allDay || draft.endMs <= draft.startMs) return null;
  const events = located(input, draft.startMs, draft.endMs, draft.id);
  // Computed over the draft's days, not the draft alone, so a trip or a buffer keeps the full
  // extent that says which event it belongs to.
  const result = computeTrueFreeTime(
    events,
    { rangeStart: draft.startMs - DAY, rangeEnd: draft.endMs + DAY },
    options(input),
  );
  const piece = result.removed.find(
    (it) => it.reason !== 'busy' && it.startMs < draft.endMs && it.endMs > draft.startMs,
  );
  if (piece === undefined) return null;
  const minutes = Math.round((piece.endMs - piece.startMs) / MINUTE);
  switch (piece.reason) {
    case 'outside_hours':
      return input.workingHours === null
        ? null
        : `Outside your working hours, ${formatWorkingHours(input.workingHours)}.`;
    case 'travel': {
      const to = nextPlaced(piece, events);
      return to === undefined
        ? 'In travel time.'
        : `In the travel time before ${to.title} (${input.settings.travelMinutes} min).`;
    }
    case 'buffer': {
      const by = nearest(piece, events);
      return by === undefined
        ? 'In the time kept clear around events.'
        : `In the ${input.settings.bufferMinutes} min kept clear around ${by.title}.`;
    }
    case 'recovery':
      return `In the ${minutes} min rest after a long stretch of events.`;
    default:
      return null;
  }
}

/**
 * "When could I fit this?" (D-4): the next free windows that hold the draft's length, from its
 * day (or from now, if that day has begun) over `FIND_DAYS`, earliest first. Each starts on a
 * quarter-hour. The draft's own event is left out, so moving an event can find its own time.
 */
export function freeSlots(draft: EventDraft, input: FreeTimeInput, nowMs: number): FreeSlot[] {
  const length = draft.endMs - draft.startMs;
  if (draft.allDay || length <= 0) return [];
  const from = Math.max(startOfDay(draft.startMs, input.timeZone), roundUp(nowMs));
  const to = from + FIND_DAYS * DAY;
  const events = located(input, from, to, draft.id);
  const { free } = computeTrueFreeTime(events, { rangeStart: from, rangeEnd: to }, options(input));
  return findFreeSlots(free, length / MINUTE)
    .map((slot) => ({ startMs: roundUp(slot.startMs), endMs: slot.endMs }))
    .filter((slot) => slot.endMs - slot.startMs >= length)
    .slice(0, FIND_COUNT);
}

function roundUp(ms: number): number {
  return Math.ceil(ms / QUARTER) * QUARTER;
}

function startOfDay(ms: number, timeZone: string): number {
  const at = instantToZoned(ms, timeZone);
  return zonedToInstant({ ...at, hour: 0, minute: 0, second: 0 }, timeZone);
}
