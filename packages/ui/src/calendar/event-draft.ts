/**
 * The event being edited, and the rules that keep it a valid interval while it is edited.
 *
 * A draft is what the editor holds: a `GridEvent` plus the FR-3 fields the grid does not draw,
 * and an `id` of `null` for one that does not exist yet. Keeping the two apart is what lets the
 * editor be a pure component — it is handed a draft and hands one back, and never learns where
 * events are stored.
 *
 * **Times are UTC instants throughout, and every step is a duration in real minutes.** Stepping
 * a start across a spring-forward boundary therefore moves the wall-clock reading by more than
 * the step, which is correct and is the behaviour the timetable should show: the event moved by
 * the time the user asked for, and the clock is what changed underneath it.
 *
 * The invariant every function here preserves: **`endMs` is after `startMs`**. An interval cannot
 * be made invalid and then reported as invalid — a control that could break it either cannot
 * (moving the start moves the end with it) or reads the other way instead (`setEndTime` puts an
 * end that is not after its start on the following day, which is what "17:00 to 01:00" means).
 */
import { instantToZoned, zonedToInstant } from '@kairos/core';
import type { ParsedEventDraft } from '@kairos/core';
import type { Invitee } from './invitees';
import type { GridEvent } from './month-grid';

/**
 * The unit the grid is cut into. 72dp per hour was chosen so a quarter-hour is exactly one line
 * of caption type, so a touch on open grid lands on the quarter-hour under the finger. It is no
 * longer the unit times are *set* in — the editor's wheels set the minute.
 */
export const SLOT_MINUTES = 15;

/** What a new event is worth before anyone says otherwise. Two slots: long enough to read. */
export const DEFAULT_DURATION_MINUTES = 30;

/** Where a timed event lands when it stops being all-day and has no time of its own to return to. */
const RESUME_HOUR = 9;

/**
 * What an event with no title is called.
 *
 * The alternative — refusing to save until a title exists — puts a disabled button in front of
 * someone who has already said everything they meant to say. A calendar's job is to keep the
 * slot; naming it is optional, and the placeholder says plainly that it has no name rather than
 * leaving a blank row on the board.
 */
export const UNTITLED = '(No title)';

const MS_PER_MINUTE = 60_000;

/** The event as the editor holds it: `GridEvent` plus the FR-3 fields the grid does not draw. */
export interface EventDraft {
  /** `null` until it is saved for the first time. */
  id: string | null;
  title: string;
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
  allDay: boolean;
  location: string;
  notes: string;
  /** The colour it was drawn in when opened, carried through unchanged. */
  colour: string;
  /**
   * The colour chosen for this event itself (FR-13, ADR-010), or `null` to be drawn in its
   * calendar's. The store decides what `null` draws as, because only the store knows the calendar.
   */
  ownColour: string | null;
  /** The names it is filed under (ADR-010), kept as `normaliseTags` leaves them once saved. */
  tags: string[];
  /**
   * The calendar it belongs to (#236, FR-2), or `null` to let the store choose its default.
   *
   * `null` is the only honest opening value for a new event: the editor is handed the calendars
   * to offer, but which one a device falls back to is `defaultCalendarId`'s answer, not the
   * draft's. An existing event always carries the calendar it is already in.
   */
  calendarId: string | null;
  /**
   * When to be told (FR-6), as signed minutes before `startMs` — `alerts.ts` owns the unit.
   *
   * Sorted, unique, and possibly empty. Which offsets are *offered* depends on `allDay`, and
   * that is the editor's business rather than the draft's: what is stored here is already an
   * offset, whichever list it came from.
   */
  alerts: number[];
  /**
   * Whether those alerts arrive as an **alarm** rather than as a notification (#49).
   *
   * One flag for the whole set rather than one per offset: "I cannot miss this" is a fact about
   * the event, not about one of its warnings, and a person who wants the 10-minute alert to
   * sound and the 5-minute one to whisper is describing two different events.
   *
   * It is meaningless with no alerts, and that costs nothing — an empty set schedules nothing to
   * arrive in either voice, so the flag is simply not read. The alerts row says so by not naming
   * an alarm it cannot deliver.
   */
  alarm: boolean;
  /**
   * How it repeats (FR-5): an RFC 5545 RRULE value, or `null` for an event that happens once.
   *
   * Carried as the string it was stored as, so a rule the Repeat row cannot express survives an
   * edit unchanged. `repeat.ts` says how it reads on the row.
   */
  rrule: string | null;
  /**
   * Who it invites (FR-8, #308), less its organiser. The series', like `tags`. Empty for an event
   * that invites nobody — and for one whose calendar cannot send an invitation at all, which the
   * editor says by not offering the row rather than by this being anything else.
   */
  invitees: Invitee[];
}

/**
 * A new event on open grid.
 *
 * The caller supplies the column's own local midnight and the minute the touch landed on, which
 * is the same minute scale the grid drew itself on — so the new block appears exactly where the
 * finger was, with no second conversion to disagree with the first.
 */
export function draftAtSlot(
  columnStartMs: number,
  startMinute: number,
  colour: string,
  alerts: readonly number[] = [],
): EventDraft {
  const startMs = columnStartMs + startMinute * MS_PER_MINUTE;
  return {
    id: null,
    title: '',
    startMs,
    endMs: startMs + DEFAULT_DURATION_MINUTES * MS_PER_MINUTE,
    allDay: false,
    location: '',
    notes: '',
    colour,
    ownColour: null,
    tags: [],
    calendarId: null,
    // The default alert times FR-15 stores, which is the only place a new event's alerts can
    // come from: the caller reads the settings, the draft is handed the answer.
    alerts: [...alerts],
    // **A new event is never an alarm, and there is deliberately no setting that makes it one.**
    // An alarm is the exception a person asks for on the one event they cannot miss; a default
    // that made every event sound like one would be the noise that gets a calendar's
    // notifications turned off altogether — the same reasoning that leaves all-day events with
    // no default alert at all.
    alarm: false,
    rrule: null,
    invitees: [],
  };
}

/** An existing event, opened for editing. */
export function draftFromEvent(
  event: GridEvent,
  location = '',
  notes = '',
  alerts: readonly number[] = [],
  alarm = false,
  rrule: string | null = null,
  ownColour: string | null = null,
  tags: readonly string[] = [],
  calendarId: string | null = null,
  invitees: readonly Invitee[] = [],
): EventDraft {
  return {
    id: event.id,
    title: event.title,
    startMs: event.startMs,
    endMs: event.endMs,
    allDay: event.allDay,
    location,
    notes,
    colour: event.colour,
    ownColour,
    tags: [...tags],
    calendarId,
    alerts: [...alerts],
    alarm,
    rrule,
    invitees: [...invitees],
  };
}

/**
 * Fold what the parser understood (FR-12) back into the draft being edited.
 *
 * **Only a draft with a start is applied at all.** `parseEventText` reports a `startMs` only
 * when it found *both* a date and a time, and a sentence it half understood is one it should
 * not act on: it still strips a trailing "at <place>" without either, so applying a partial
 * read would move Location on input the parser itself calls unparsed. Returning the draft
 * by identity — not a copy — is the point: nothing changed, so nothing re-renders.
 *
 * The end is the one field that cannot be taken straight across. The parser reports an end only
 * when a duration was said out loud ("for 45m"); otherwise the event keeps the length it already
 * had, for the same reason `setStartTime` does — someone giving a 30-minute meeting a new time
 * is moving a 30-minute meeting.
 *
 * All-day is turned off whenever a start is applied, and that is a correctness fix rather than a
 * courtesy: the sheet hides Starts and Ends while all-day is on, so a parsed clock time left on
 * an all-day draft would be real and invisible at once. Its old length is not a duration anyone
 * chose — it is a whole local day — so the event returns to the default the editor opens with.
 */
export function applyParsedText(draft: EventDraft, parsed: ParsedEventDraft): EventDraft {
  if (parsed.startMs === undefined) return draft;

  const heldDuration = draft.allDay
    ? DEFAULT_DURATION_MINUTES * MS_PER_MINUTE
    : draft.endMs - draft.startMs;

  return {
    ...draft,
    title: parsed.title,
    startMs: parsed.startMs,
    endMs: parsed.endMs ?? parsed.startMs + heldDuration,
    allDay: false,
    location: parsed.location ?? draft.location,
  };
}

/** A wall-clock reading, as the time wheels set it. */
export interface TimeOfDay {
  hour: number;
  minute: number;
}

/** A civil date, as the date wheels set it. No zone: this is the day a person means. */
export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

/** What the start reads on the wall, in the viewer's zone. */
export function startTime(draft: EventDraft, timeZone: string): TimeOfDay {
  return timeOfDay(draft.startMs, timeZone);
}

/** What the end reads on the wall, in the viewer's zone. */
export function endTime(draft: EventDraft, timeZone: string): TimeOfDay {
  return timeOfDay(draft.endMs, timeZone);
}

/** The civil day the event starts on, in the viewer's zone. */
export function startDate(draft: EventDraft, timeZone: string): CivilDate {
  const zoned = instantToZoned(draft.startMs, timeZone);
  return { year: zoned.year, month: zoned.month, day: zoned.day };
}

/**
 * Set the start's time of day. The event keeps the length it had.
 *
 * Keeping the duration rather than the end is the same decision the old stepper made: someone
 * moving a 30-minute meeting from 09:00 to 11:00 is moving a 30-minute meeting, and an end that
 * stayed put would silently make it two and a half hours long.
 */
export function setStartTime(draft: EventDraft, time: TimeOfDay, timeZone: string): EventDraft {
  const zoned = instantToZoned(draft.startMs, timeZone);
  const startMs = zonedToInstant({ ...zoned, ...time, second: 0 }, timeZone);
  return { ...draft, startMs, endMs: startMs + (draft.endMs - draft.startMs) };
}

/**
 * Set the end's time of day, on the day the event starts — or the next one.
 *
 * An end at or before its own start is not an error to report; on a calendar it is the ordinary
 * way of saying the event runs past midnight, which is why the editor already labels an end
 * that falls on another day. So the roll to the next day is the reading, not a repair, and the
 * interval stays valid without any control ever having to refuse.
 */
export function setEndTime(draft: EventDraft, time: TimeOfDay, timeZone: string): EventDraft {
  const day = startDate(draft, timeZone);
  const sameDay = zonedToInstant({ ...day, ...time, second: 0 }, timeZone);
  if (sameDay > draft.startMs) return { ...draft, endMs: sameDay };

  const next = plusOneDay(day);
  return { ...draft, endMs: zonedToInstant({ ...next, ...time, second: 0 }, timeZone) };
}

/**
 * Move the event to another civil date. Its time of day and its length come with it.
 *
 * The date is resolved through the zone rather than by adding days of milliseconds, so an event
 * moved across a DST boundary keeps the wall-clock time it was set at — which is what a person
 * moving a 09:00 meeting to next Sunday means by it.
 */
export function setDate(draft: EventDraft, date: CivilDate, timeZone: string): EventDraft {
  const zoned = instantToZoned(draft.startMs, timeZone);
  const startMs = zonedToInstant({ ...zoned, ...date }, timeZone);
  return { ...draft, startMs, endMs: startMs + (draft.endMs - draft.startMs) };
}

function timeOfDay(instantMs: number, timeZone: string): TimeOfDay {
  const zoned = instantToZoned(instantMs, timeZone);
  return { hour: zoned.hour, minute: zoned.minute };
}

/** Civil arithmetic: no zone is involved, so UTC is just a convenient calendar. */
function plusOneDay(date: CivilDate): CivilDate {
  const moved = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
  return {
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
    day: moved.getUTCDate(),
  };
}

/**
 * Turning all-day on and off.
 *
 * On, the event takes the whole local day it started in — local midnight to the next local
 * midnight, resolved through the zone rather than by adding 24 hours, so a DST day is genuinely
 * 23 or 25 hours long. Off, it returns to a plain morning slot: the wall-clock time it used to
 * have is not recoverable once it has been rounded to a day, and inventing one would be a guess
 * dressed as a memory.
 */
export function setAllDay(draft: EventDraft, allDay: boolean, timeZone: string): EventDraft {
  if (allDay === draft.allDay) return draft;
  const day = instantToZoned(draft.startMs, timeZone);

  if (allDay) {
    const startMs = zonedToInstant({ ...day, hour: 0, minute: 0, second: 0 }, timeZone);
    const endMs = zonedToInstant(
      { ...instantToZoned(startMs + 36 * 3_600_000, timeZone), hour: 0, minute: 0, second: 0 },
      timeZone,
    );
    return { ...draft, allDay, startMs, endMs };
  }

  const startMs = zonedToInstant({ ...day, hour: RESUME_HOUR, minute: 0, second: 0 }, timeZone);
  return {
    ...draft,
    allDay,
    startMs,
    endMs: startMs + DEFAULT_DURATION_MINUTES * MS_PER_MINUTE,
  };
}

/**
 * The draft as the board will carry it.
 *
 * `id` is supplied by the caller for a new event, because minting one is the store's job — the
 * editor does not decide what an event is called in a database it cannot see.
 */
export function toEvent(draft: EventDraft, id: string): GridEvent {
  return {
    id: draft.id ?? id,
    title: draft.title.trim() === '' ? UNTITLED : draft.title.trim(),
    startMs: draft.startMs,
    endMs: draft.endMs,
    allDay: draft.allDay,
    colour: draft.colour,
  };
}
