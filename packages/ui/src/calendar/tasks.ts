/**
 * Tasks on the calendar surface (#467, FR-14): which local day a task is due on, the order a
 * day's tasks take, the Tasks tab's groups, and the task sheet's due.
 *
 * View logic, not domain logic — the seam `month-grid.ts`, `time-grid.ts` and `agenda.ts` sit on.
 * An event's task (ADR-022) reaches the views already due at its occurrence's start; `apps/mobile`
 * reads that from the event.
 * **A task is a point in time, not a member**: it has no duration, so it never takes space on the
 * time grid and only ever lands on one day.
 *
 * A due arrives as an instant already read for the board, the way an all-day event's does
 * (ADR-008): a timed due is the instant itself, and a date-only one is that date's midnight in the
 * home zone (`apps/mobile`'s mapping carries a due set in another zone across). So one rule places
 * both — the instant's local day in the viewer's zone — and nothing here reads a naive local time.
 */
import { civilAt, civilKey, instantToZoned, localDayNumber, zonedToInstant } from '@kairos/core';
import { clockFormat } from './clock';
import type { CivilDate, TimeOfDay } from './event-draft';

/** A task as the views consume it. */
export interface GridTask {
  id: string;
  title: string;
  /** UTC instant it is due at, read for the board (see the file header), or `null` for none. */
  dueMs: number | null;
  /** Due on a date rather than at a time: `dueMs` is that date's local midnight. */
  allDay: boolean;
  done: boolean;
  /** The event it belongs to (ADR-022), or absent for a standalone task. */
  eventId?: string;
  /** The group it is in (#537, ADR-028), or absent for none. */
  groupId?: string;
  /** Its notes as typed, line breaks kept (#762), or absent for none. */
  notes?: string;
}

/**
 * A group a person made for their tasks (#537, ADR-028): renamed and deleted from its head on the
 * Tasks tab, chosen in the task sheet. `position` orders the groups; a new one goes last.
 */
export interface NamedTaskGroup {
  id: string;
  name: string;
  position: number;
}

/** The groups in the order the Tasks tab shows them: by position, then name, then id. */
export function orderGroups<G extends NamedTaskGroup>(groups: readonly G[]): G[] {
  return [...groups].sort(
    (a, b) => a.position - b.position || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
}

/** The group a typed name already names, read without case or the spaces around it. */
export function groupNamed<G extends NamedTaskGroup>(
  groups: readonly G[],
  name: string,
): G | undefined {
  const wanted = name.trim().toLowerCase();
  return groups.find((group) => group.name.trim().toLowerCase() === wanted);
}

/** Where a new group goes: after every one there is. */
export function nextGroupPosition(groups: readonly NamedTaskGroup[]): number {
  return groups.reduce((last, group) => Math.max(last, group.position + 1), 0);
}

/** The local day a task is due on, `YYYY-MM-DD` in `timeZone`, or `null` when it has no due. */
export function taskDayKey(task: GridTask, timeZone: string): string | null {
  if (task.dueMs === null) return null;
  const civil = civilAt(localDayNumber(task.dueMs, timeZone));
  return civilKey(civil.year, civil.month, civil.day);
}

/**
 * The order a day's tasks take: date-only first, then timed ones by time, then by title and id so
 * a morning of tasks does not shuffle between renders. Undated tasks sort last. An event's tasks
 * come after the instant's own, together, in the order the list hands them over: its checklist's
 * (the sort is stable, and this says nothing between two of them).
 *
 * Time order already puts a date-only due first, because it is its day's midnight; only a timed
 * due at that same instant needs telling apart.
 */
export function compareGridTasks(a: GridTask, b: GridTask): number {
  if ((a.dueMs === null) !== (b.dueMs === null)) return a.dueMs === null ? 1 : -1;
  if (a.dueMs !== null && b.dueMs !== null) {
    if (a.dueMs !== b.dueMs) return a.dueMs - b.dueMs;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  }
  const aEvent = a.eventId ?? '';
  const bEvent = b.eventId ?? '';
  if (aEvent !== bEvent) return aEvent < bEvent ? -1 : 1;
  if (aEvent !== '') return 0;
  const byTitle = a.title.localeCompare(b.title);
  return byTitle !== 0 ? byTitle : a.id.localeCompare(b.id);
}

/**
 * The tasks due on each local day, keyed by day number and in `compareGridTasks`' order. A task
 * with no due is on no day. The three builders file these under their own days.
 */
export function tasksByDayNumber<T extends GridTask>(
  tasks: readonly T[],
  timeZone: string,
): Map<number, T[]> {
  const byDay = new Map<number, T[]>();
  for (const task of [...tasks].sort(compareGridTasks)) {
    if (task.dueMs === null) continue;
    const day = localDayNumber(task.dueMs, timeZone);
    const bucket = byDay.get(day);
    if (bucket === undefined) byDay.set(day, [task]);
    else bucket.push(task);
  }
  return byDay;
}

/** One group of the Tasks tab: `overdue`, `today`, a later `YYYY-MM-DD`, or `none` for no date. */
export interface TaskGroup<T extends GridTask = GridTask> {
  key: 'overdue' | 'today' | 'none' | string;
  tasks: T[];
}

/**
 * The Tasks tab's open tasks in groups — **Overdue**, **Today**, one per later date, **No date** —
 * and its done tasks kept apart, for the collapsed `Done` group.
 *
 * An open task past its day goes to Overdue here, which is where it gets attention. On the board
 * it stays on the day it was due and is never moved to today.
 *
 * **A task in one of `named` is listed there instead** (#537, ADR-028), once, under the groups the
 * person made, which come first and in their order; each keeps its head while it has nothing open,
 * so it can still be renamed or deleted. A task whose group is not among them — deleted on another
 * device, its tasks not yet released here — is in no group. Done tasks stay together under Done.
 */
export function groupTasks<T extends GridTask, G extends NamedTaskGroup = NamedTaskGroup>(
  tasks: readonly T[],
  todayKey: string,
  timeZone: string,
  named: readonly G[] = [],
): { named: { group: G; tasks: T[] }[]; open: TaskGroup<T>[]; done: T[] } {
  const overdue: T[] = [];
  const today: T[] = [];
  const later = new Map<string, T[]>();
  const none: T[] = [];
  const done: T[] = [];
  const inGroup = new Map(orderGroups(named).map((group) => [group.id, [] as T[]]));

  for (const task of [...tasks].sort(compareGridTasks)) {
    if (task.done) {
      done.push(task);
      continue;
    }
    const grouped = task.groupId === undefined ? undefined : inGroup.get(task.groupId);
    if (grouped !== undefined) {
      grouped.push(task);
      continue;
    }
    const day = taskDayKey(task, timeZone);
    if (day === null) none.push(task);
    else if (day < todayKey) overdue.push(task);
    else if (day === todayKey) today.push(task);
    else later.set(day, [...(later.get(day) ?? []), task]);
  }

  const open: TaskGroup<T>[] = [
    { key: 'overdue', tasks: overdue },
    { key: 'today', tasks: today },
    ...[...later].map(([key, dayTasks]) => ({ key, tasks: dayTasks })),
    { key: 'none', tasks: none },
  ];
  const byId = new Map(named.map((group) => [group.id, group]));
  return {
    named: [...inGroup].map(([id, members]) => ({ group: byId.get(id)!, tasks: members })),
    open: open.filter((group) => group.tasks.length > 0),
    done,
  };
}

/**
 * How a due reads on a row: `Tue 6 Oct`, or `Tue 6 Oct · 15:00` when it has a time. Empty for no
 * due. The date is the due's local day in `timeZone`; the time is the one clock (`clock.ts`).
 */
export function taskDueLabel(
  task: Pick<GridTask, 'dueMs' | 'allDay'>,
  timeZone: string,
  locale?: string,
): string {
  if (task.dueMs === null) return '';
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(task.dueMs));
  if (task.allDay) return date;
  return `${date} · ${clockFormat(locale, timeZone).format(new Date(task.dueMs))}`;
}

/**
 * How an event's task reads on a row: `Chemistry lab · Tue 14:00`, the event and when it starts.
 * An all-day event's has no time. The date is left to the group head above the row.
 */
export function eventTaskLabel(
  eventTitle: string,
  task: Pick<GridTask, 'dueMs' | 'allDay'>,
  timeZone: string,
  locale?: string,
): string {
  if (task.dueMs === null) return eventTitle;
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone }).format(
    new Date(task.dueMs),
  );
  const when = task.allDay
    ? day
    : `${day} ${clockFormat(locale, timeZone).format(new Date(task.dueMs))}`;
  return `${eventTitle} · ${when}`;
}

/** What the task sheet edits. `id` is `null` for a task that does not exist yet. */
export interface TaskDraft {
  id: string | null;
  title: string;
  dueMs: number | null;
  allDay: boolean;
  done: boolean;
  /**
   * The title of the event the task belongs to (ADR-022), or absent for a standalone task. An
   * event's task has no due of its own, so the sheet names the event where the Due rows would be.
   */
  event?: string;
  /** The group it is in (#537), or absent for none. */
  groupId?: string;
  /** Its notes as typed (#762), or absent for none. */
  notes?: string;
  /**
   * A group typed in the sheet that does not exist yet, made when the task is saved, so a sheet
   * dismissed leaves no group behind. Never set beside `groupId`.
   */
  newGroup?: string;
}

/**
 * The sheet's Group choice: an existing group, a new one by name, or none. A typed name that an
 * existing group already has picks that group rather than making a second of the same name.
 */
export function setTaskGroup(
  draft: TaskDraft,
  choice: { id: string } | { name: string } | null,
  groups: readonly NamedTaskGroup[],
): TaskDraft {
  const next = { ...draft };
  delete next.groupId;
  delete next.newGroup;
  if (choice === null) return next;
  if ('id' in choice) return { ...next, groupId: choice.id };
  const name = choice.name.trim();
  if (name === '') return draft;
  const existing = groupNamed(groups, name);
  return existing === undefined ? { ...next, newGroup: name } : { ...next, groupId: existing.id };
}

/**
 * One task in the event editor's TASKS group. `id` is `null` for one added since the sheet
 * opened: nothing is written until the event's own Save.
 */
export interface EventTaskDraft {
  id: string | null;
  title: string;
  done: boolean;
}

/** Notes as a task keeps them (#762): as typed, or absent when there is nothing but space. */
export function taskNotes(text: string | null | undefined): string | undefined {
  return text === null || text === undefined || text.trim() === '' ? undefined : text;
}

/** A new task: no title, no due, open. */
export function newTaskDraft(): TaskDraft {
  return { id: null, title: '', dueMs: null, allDay: false, done: false };
}

/**
 * The sheet's `Due` switch. On, the task is due today, as a date; off, it has no due.
 *
 * Today rather than tomorrow or the next working day: the switch says "this has a day", and the
 * date row under it is one press away from any other.
 */
export function setTaskDue(
  draft: TaskDraft,
  on: boolean,
  timeZone: string,
  nowMs: number,
): TaskDraft {
  if (!on) return { ...draft, dueMs: null, allDay: false };
  if (draft.dueMs !== null) return draft;
  const today = instantToZoned(nowMs, timeZone);
  return { ...draft, dueMs: midnight(today, timeZone), allDay: true };
}

/**
 * The sheet's `Time` switch. On, the task is due at 09:00 on its day — the hour an event takes
 * when it stops being all-day (`event-draft.ts`); off, it is due on that date, all day.
 */
export function setTaskTimed(draft: TaskDraft, on: boolean, timeZone: string): TaskDraft {
  if (draft.dueMs === null || on === !draft.allDay) return draft;
  const day = taskDueDate(draft, timeZone);
  if (!on) return { ...draft, dueMs: midnight(day, timeZone), allDay: true };
  return {
    ...draft,
    dueMs: zonedToInstant({ ...day, hour: TIMED_HOUR, minute: 0, second: 0 }, timeZone),
    allDay: false,
  };
}

/**
 * Move the due to another civil date. A timed due keeps its wall-clock time, resolved through the
 * zone rather than by adding days of milliseconds, so it survives a DST change.
 */
export function setTaskDate(draft: TaskDraft, date: CivilDate, timeZone: string): TaskDraft {
  if (draft.dueMs === null) return draft;
  if (draft.allDay) return { ...draft, dueMs: midnight(date, timeZone) };
  const time = taskDueTime(draft, timeZone);
  return { ...draft, dueMs: zonedToInstant({ ...date, ...time, second: 0 }, timeZone) };
}

/** Set the time of day a timed due is at, on the day it is already on. */
export function setTaskTime(draft: TaskDraft, time: TimeOfDay, timeZone: string): TaskDraft {
  if (draft.dueMs === null || draft.allDay) return draft;
  const day = taskDueDate(draft, timeZone);
  return { ...draft, dueMs: zonedToInstant({ ...day, ...time, second: 0 }, timeZone) };
}

/** The civil date the due is on, in the viewer's zone. Today's, for a draft with no due. */
export function taskDueDate(draft: TaskDraft, timeZone: string): CivilDate {
  const zoned = instantToZoned(draft.dueMs ?? Date.now(), timeZone);
  return { year: zoned.year, month: zoned.month, day: zoned.day };
}

/** The wall-clock time the due is at, in the viewer's zone. */
export function taskDueTime(draft: TaskDraft, timeZone: string): TimeOfDay {
  const zoned = instantToZoned(draft.dueMs ?? Date.now(), timeZone);
  return { hour: zoned.hour, minute: zoned.minute };
}

/** Where a due lands when its time is turned on. */
const TIMED_HOUR = 9;

/**
 * A civil date's local midnight. In the zones that spring forward at midnight, 00:00 does not
 * exist; `zonedToInstant` lands on 01:00, which is when that day genuinely starts.
 */
function midnight(date: CivilDate, timeZone: string): number {
  return zonedToInstant({ ...date, hour: 0, minute: 0, second: 0 }, timeZone);
}
