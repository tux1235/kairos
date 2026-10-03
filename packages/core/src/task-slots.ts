/**
 * Tasks in true free time (#465, FR-14, D-4): "where could this task fit before it's due?"
 *
 * **Suggestions only.** Motion-style automatic task scheduling is deferred (SSD §5.3), so this
 * returns places a task could go and never puts it anywhere.
 *
 * A task's due is `0015_task.sql`'s, per ADR-022: a UTC instant plus its zone, and for an all-day
 * due a date stored as local midnight in that zone. A timed due is a deadline at that instant;
 * **an all-day due allows the whole of its date**, up to the next local midnight in the due's
 * zone, so a task due Friday can still go on Friday. A linked task's due is its occurrence's
 * start, which the caller reads from the event, as the client does. Whether a task is still open
 * is the caller's to check (`completed_at`).
 *
 * The `task` table has no estimate, so a task without one is assumed to take
 * `DEFAULT_TASK_MINUTES`.
 */
import type { Interval } from './availability.js';
import { civilAt, localDayNumber } from './civil-date.js';
import { findFreeSlots } from './free-time.js';
import { zonedToInstant } from './timezone.js';

/** What a task needs, without an estimate of its own (the `task` table has none). */
export const DEFAULT_TASK_MINUTES = 30;

export interface TaskDue {
  /** UTC instant, milliseconds: `due_utc`. Null: no due. */
  dueMs: number | null;
  /** `due_tz`. Needed for an all-day due. */
  dueTimeZone?: string | null;
  /** `due_all_day`: the due is a date, stored as its local midnight. */
  dueAllDay?: boolean;
  durationMinutes?: number;
}

/** The instant the task must be done by, or null when it has no due. */
export function taskDeadline(task: TaskDue): number | null {
  if (task.dueMs === null) return null;
  if (!task.dueAllDay) return task.dueMs;
  if (!task.dueTimeZone) throw new RangeError('An all-day due needs its time zone');
  const next = civilAt(localDayNumber(task.dueMs, task.dueTimeZone) + 1);
  return zonedToInstant(
    { year: next.year, month: next.month, day: next.day, hour: 0, minute: 0, second: 0 },
    task.dueTimeZone,
  );
}

/**
 * The free intervals from `nowMs` until the task's deadline that hold it, earliest first. Each
 * is a window the task can start anywhere in, as long as it ends inside. `free` is true free
 * time (`computeTrueFreeTime`), covering at least that span. A task with no due, or already
 * overdue, gets none.
 */
export function suggestTaskSlots(
  task: TaskDue,
  free: readonly Interval[],
  nowMs: number,
): Interval[] {
  const deadline = taskDeadline(task);
  if (deadline === null || deadline <= nowMs) return [];
  return findFreeSlots(free, task.durationMinutes ?? DEFAULT_TASK_MINUTES, {
    rangeStart: nowMs,
    rangeEnd: deadline,
  });
}
