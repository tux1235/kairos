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
 * The invariant every function here preserves: `endMs` is at least one slot after `startMs`.
 * An interval cannot be made invalid and then reported as invalid — the control that would
 * break it is the control that refuses, which is why `canShiftEnd` exists alongside `shiftEnd`.
 */
import { instantToZoned, zonedToInstant } from '@kairos/core';
import type { GridEvent } from './month-grid';

/**
 * The unit the grid is cut into. 72dp per hour was chosen so a quarter-hour is exactly one line
 * of caption type, so the quarter-hour is also the unit times are set in.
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
  /** The owning calendar's colour, carried through unchanged: FR-13 picks it, not this editor. */
  colour: string;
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
  };
}

/** An existing event, opened for editing. */
export function draftFromEvent(event: GridEvent, location = '', notes = ''): EventDraft {
  return {
    id: event.id,
    title: event.title,
    startMs: event.startMs,
    endMs: event.endMs,
    allDay: event.allDay,
    location,
    notes,
    colour: event.colour,
  };
}

/** Moving the start moves the end with it: the user asked to move the event, not to stretch it. */
export function shiftStart(draft: EventDraft, deltaMinutes: number): EventDraft {
  const delta = deltaMinutes * MS_PER_MINUTE;
  return { ...draft, startMs: draft.startMs + delta, endMs: draft.endMs + delta };
}

/** Whether the end can take this step without crossing its own start. */
export function canShiftEnd(draft: EventDraft, deltaMinutes: number): boolean {
  return draft.endMs + deltaMinutes * MS_PER_MINUTE >= draft.startMs + SLOT_MINUTES * MS_PER_MINUTE;
}

/**
 * Moving the end changes the duration, and stops one slot after the start.
 *
 * The stop is silent because the control that would break the interval is the control that
 * refuses: `canShiftEnd` disables the step before it is ever taken, so nothing here has to
 * explain a rejection the user was not allowed to make.
 */
export function shiftEnd(draft: EventDraft, deltaMinutes: number): EventDraft {
  const floor = draft.startMs + SLOT_MINUTES * MS_PER_MINUTE;
  return { ...draft, endMs: Math.max(floor, draft.endMs + deltaMinutes * MS_PER_MINUTE) };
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
