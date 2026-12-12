/**
 * An event's tasks (#467, ADR-022): "Bring lab coat" on Tuesday's lab.
 *
 * **A task belongs to one occurrence**, named by its event and the occurrence's original start —
 * the key an override names it by (ADR-008) — so a moved occurrence keeps its tasks. It has no due
 * of its own: it is due when that occurrence starts, read here from the event every time, so a
 * moved event never leaves a stale due.
 *
 * **When the occurrence goes, its tasks stay**, standalone and due when it was. The server does it
 * for a delete that arrives through the sync loop (`0015`'s triggers); this device does it for its
 * own deletes too, so a signed-out phone, which has no server, keeps the promise, and one offline
 * shows it at once.
 *
 * Plain functions over the stores' shapes, so the rules are tested without a screen.
 */
import type { EventTaskDraft, OccurrenceScope } from '@kairos/ui';
import type { StoredEvent } from './calendar-store';
import { occurrenceAt, occurrenceId } from './occurrences';
import type { OpenedEvent } from './occurrences';
import type { StoredTask } from './task-store';

/**
 * Every task as the screens draw it: an event's task due at its occurrence's start — with that
 * occurrence's all-day flag, and moved by its override — and carrying the event's title.
 *
 * **One whose occurrence cannot be found is left as stored**: standalone, due at the original
 * start, with no title (ADR-022's trade-off). That is a series shortened or moved as a whole, which
 * changes which starts it has, or an event deleted somewhere the release has not reached yet.
 */
export function resolveTasks(
  tasks: readonly StoredTask[],
  events: readonly StoredEvent[],
  timeZone: string,
): StoredTask[] {
  if (!tasks.some((task) => task.eventId !== undefined)) return tasks as StoredTask[];
  const byId = new Map(events.map((event) => [event.id, event]));
  return tasks.map((task) => {
    if (task.eventId === undefined || task.occurrenceStartMs === undefined) return task;
    const event = byId.get(task.eventId);
    const shown =
      event === undefined ? null : occurrenceAt(event, task.occurrenceStartMs, timeZone);
    if (shown === null) return task;
    return {
      ...task,
      dueMs: shown.startMs,
      allDay: shown.allDay,
      eventTitle: shown.title.trim() === '' ? 'Untitled' : shown.title,
      eventColour: shown.colour,
    };
  });
}

/**
 * The board's occurrences, each carrying its own tasks (#467): an event's tasks are drawn inside
 * it, not in the day's band. An occurrence is found by the id the board draws it under — the
 * event's own for one that does not repeat, `series@start` for one that does. Events with none
 * are passed through as they are, so a memo over them is not defeated by a copy.
 */
export function withTasks<E extends { id: string }>(
  occurrences: readonly E[],
  tasks: readonly StoredTask[],
): E[] {
  const byId = new Map<string, StoredTask[]>();
  for (const task of tasks) {
    if (task.eventTitle === undefined || task.eventId === undefined) continue;
    const keys = [task.eventId, occurrenceId(task.eventId, task.occurrenceStartMs!)];
    for (const key of keys) byId.set(key, [...(byId.get(key) ?? []), task]);
  }
  if (byId.size === 0) return occurrences as E[];
  return occurrences.map((event) => {
    const own = byId.get(event.id);
    return own === undefined ? event : { ...event, tasks: own };
  });
}

/**
 * The tasks a day draws on its own: every one but an event's found task, which `withTasks` puts
 * in its event. One whose event cannot be found is standalone (ADR-022) and is drawn here.
 */
export function standaloneTasks(tasks: readonly StoredTask[]): StoredTask[] {
  return tasks.filter((task) => task.eventTitle === undefined);
}

/**
 * The tasks of the occurrence the editor was opened on: `atMs` is its original start, or `null`
 * for an event that does not repeat, whose tasks are all of its own whatever their key says
 * (`occurrenceAt`).
 */
export function occurrenceTasks(
  tasks: readonly StoredTask[],
  eventId: string,
  atMs: number | null,
): StoredTask[] {
  return tasks.filter(
    (task) => task.eventId === eventId && (atMs === null || task.occurrenceStartMs === atMs),
  );
}

/** Which occurrence an event's tasks belong to: its event, and its original start. */
export interface TaskLink {
  eventId: string;
  occurrenceStartMs: number;
}

/**
 * Where the opened occurrence is once Save has been carried out, for the editor's tasks to
 * belong to (`saved` is what `applyPlan` returned, in the plan's order).
 *
 * - An event that does not repeat (now) is its own occurrence, at its start.
 * - **This event** keeps its original start: an override moves it without renaming it.
 * - **This and following** makes it the first occurrence of the new series, the plan's second save.
 * - **All events** moves the series by what the occurrence was moved by (`seriesDraft`), so its
 *   original start moves by the same.
 */
export function linkAfterSave(
  opened: OpenedEvent,
  scope: OccurrenceScope,
  series: StoredEvent | null,
  saved: readonly StoredEvent[],
): TaskLink | null {
  const event = scope === 'following' && saved.length > 1 ? saved[1] : saved[0];
  if (event === undefined) return null;
  const at = opened.occurrenceStartMs;
  if (event.rrule === null || at === null || series === null || scope === 'following') {
    return { eventId: event.id, occurrenceStartMs: event.startMs };
  }
  if (scope === 'this') return { eventId: event.id, occurrenceStartMs: at };
  return { eventId: event.id, occurrenceStartMs: at + (event.startMs - series.startMs) };
}

/**
 * Where the opened occurrence is when Save wrote only its tasks: nothing about the event changed,
 * so it is where it was. `null` for an event never saved, which has nowhere to be yet.
 */
export function linkUnchanged(opened: OpenedEvent): TaskLink | null {
  const { draft, occurrenceStartMs } = opened;
  if (draft.id === null) return null;
  return { eventId: draft.id, occurrenceStartMs: occurrenceStartMs ?? draft.startMs };
}

/**
 * The series' other tasks, moved by a save the way its overrides are (`planSave`), so they still
 * name their occurrences. `skip` is the editor's own tasks, which `taskChanges` writes.
 *
 * - **All events** moves every original start by what the series moved by.
 * - **This and following** gives the occurrences after the split to the new series, moved the
 *   same way, when the rule is kept — a different rule makes different dates, and its tasks are
 *   left to be drawn standalone, as `planSave` leaves its overrides.
 */
export function carriedBySave(
  tasks: readonly StoredTask[],
  opened: OpenedEvent,
  scope: OccurrenceScope,
  series: StoredEvent | null,
  saved: readonly StoredEvent[],
  skip: ReadonlySet<string>,
): StoredTask[] {
  const at = opened.occurrenceStartMs;
  if (series === null || series.rrule === null || at === null) return [];
  const own = tasks.filter(
    (task) =>
      task.eventId === series.id && task.occurrenceStartMs !== undefined && !skip.has(task.id),
  );
  const move = (task: StoredTask, eventId: string, by: number): StoredTask =>
    relinked(task, { eventId, occurrenceStartMs: task.occurrenceStartMs! + by });

  if (scope === 'all') {
    const event = saved[0];
    if (event === undefined || event.rrule === null) return [];
    const by = event.startMs - series.startMs;
    return by === 0 ? [] : own.map((task) => move(task, event.id, by));
  }
  const next = saved[1];
  if (scope !== 'following' || next === undefined || opened.draft.rrule !== series.rrule) return [];
  const by = next.startMs - at;
  return own.filter((task) => task.occurrenceStartMs! > at).map((task) => move(task, next.id, by));
}

/**
 * A task as stored on `link`: due at its key until it is read from the event again. It keeps its
 * group (#537) and its notes (#762), which have nothing to do with its event: this is a whole
 * write, so what it leaves out is cleared.
 */
function relinked(task: StoredTask, link: TaskLink): StoredTask {
  return {
    id: task.id,
    title: task.title,
    dueMs: link.occurrenceStartMs,
    allDay: false,
    done: task.done,
    eventId: link.eventId,
    occurrenceStartMs: link.occurrenceStartMs,
    ...(task.groupId === undefined ? {} : { groupId: task.groupId }),
    ...(task.notes === undefined ? {} : { notes: task.notes }),
  };
}

/** What the editor's TASKS group asks the store to do on Save. */
export interface TaskChanges {
  /** New tasks, and existing ones whose occurrence moved: written whole (`TaskStore.put`). */
  put: StoredTask[];
  /** Ticked or opened again in the editor. */
  done: { id: string; done: boolean }[];
  /** Taken off the event in the editor. */
  remove: string[];
}

/**
 * The editor's tasks, as changes to the stored ones it was opened with. `newId` names a task added
 * in the editor; `link` is where they all belong once the event is saved (`linkAfterSave`).
 */
export function taskChanges(
  before: readonly StoredTask[],
  edited: readonly EventTaskDraft[],
  link: TaskLink,
  newId: () => string,
): TaskChanges {
  const linked = (task: StoredTask): StoredTask => relinked(task, link);
  const kept = new Set(edited.flatMap((task) => (task.id === null ? [] : [task.id])));
  const changes: TaskChanges = {
    put: [],
    done: [],
    remove: before.filter((task) => !kept.has(task.id)).map((task) => task.id),
  };
  for (const task of edited) {
    if (task.id === null) {
      changes.put.push(linked({ id: newId(), title: task.title, done: task.done } as StoredTask));
      continue;
    }
    const stored = before.find((it) => it.id === task.id);
    if (stored === undefined) continue;
    if (stored.eventId !== link.eventId || stored.occurrenceStartMs !== link.occurrenceStartMs) {
      changes.put.push(linked({ ...stored, done: task.done }));
    }
    if (stored.done !== task.done) changes.done.push({ id: task.id, done: task.done });
  }
  return changes;
}

/**
 * The tasks a delete leaves behind (ADR-022): standalone, due when their occurrence was — the
 * moved start, if it had been moved — with its all-day flag. `tasks` are the store's, read from
 * the events (`resolveTasks`), so the due is still known before the event goes.
 *
 * Deleting the whole event, or one that does not repeat, leaves all of its tasks; **This event**,
 * the opened occurrence's; **This and following**, its and every later one's.
 */
export function leftByDelete(
  tasks: readonly StoredTask[],
  opened: OpenedEvent,
  scope: OccurrenceScope,
): StoredTask[] {
  const eventId = opened.draft.id;
  if (eventId === null) return [];
  const at = opened.occurrenceStartMs;
  return tasks
    .filter((task) => {
      if (task.eventId !== eventId) return false;
      if (at === null || scope === 'all') return true;
      const key = task.occurrenceStartMs ?? 0;
      return scope === 'this' ? key === at : key >= at;
    })
    .map(standalone);
}

/** A task as it is once its event has gone: its due as last read, no link, its group and notes. */
export function standalone(task: StoredTask): StoredTask {
  return {
    id: task.id,
    title: task.title,
    dueMs: task.dueMs,
    allDay: task.allDay,
    done: task.done,
    ...(task.groupId === undefined ? {} : { groupId: task.groupId }),
    ...(task.notes === undefined ? {} : { notes: task.notes }),
  };
}

/** The editor's draft of an occurrence's tasks. */
export function editorTasks(tasks: readonly StoredTask[]): EventTaskDraft[] {
  return tasks.map((task) => ({ id: task.id, title: task.title, done: task.done }));
}
