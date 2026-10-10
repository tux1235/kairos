/**
 * The shell's tasks (#467, FR-14): the shape they are kept in, and the context every screen reads
 * them from.
 *
 * **Where they actually live is `tasks.ts`**, which has a `.web.ts` sibling, the way
 * `calendar-events.ts` does: a phone signed in to an account reads and writes the device's SQLite
 * through PowerSync, and a phone that has never signed in, or the web target, keeps them in
 * AsyncStorage (`local-tasks.ts`). Which one answers follows the calendar store's own answer, so
 * the board's tasks and its events always come from the same place.
 */
import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { GridTask, NamedTaskGroup, TaskDraft } from '@kairos/ui';
import { useCalendarStore } from './calendar-store';
import { resolveTasks } from './event-tasks';
import { useHomeTimeZone } from './home-time-zone';
import { useTasks } from './tasks';

/**
 * A task as the store keeps it: what the views draw, plus the event occurrence it belongs to, if
 * any (ADR-022).
 *
 * **A linked task has no due of its own.** As stored, its `dueMs` is its occurrence's original
 * start and it is not all-day — ADR-022's reading of one whose occurrence cannot be found. The
 * provider below reads the real due from the event before any screen sees it.
 */
export interface StoredTask extends GridTask {
  /** The event whose occurrence it belongs to. Absent for a standalone task. */
  eventId?: string;
  /**
   * That occurrence's original start (ADR-022): the key an override names it by. Present exactly
   * when `eventId` is.
   */
  occurrenceStartMs?: number;
  /**
   * The event's title, when its occurrence was found: set by the provider, never stored. A linked
   * task without it is drawn standalone, at its occurrence's original start.
   */
  eventTitle?: string;
  /** That event's colour, set and never stored with the title: the Tasks tab's dot (#507). */
  eventColour?: string;
}

export interface TaskStore {
  /** `false` until the device's copy has been read. Nothing may be saved before it is true. */
  ready: boolean;
  tasks: StoredTask[];
  /** The person's task groups (#537, ADR-028), in no particular order (`orderGroups` sorts). */
  groups: NamedTaskGroup[];
  /**
   * Create the draft's task, or change the title and due of the one it names. A draft that names
   * no event, for a task that had one, leaves the event: it is standalone from then on. Its group
   * is the draft's, and a `newGroup` is made here, with the task, and goes last.
   */
  save: (draft: TaskDraft) => void;
  /**
   * Write these tasks whole — link and due as given, and done for a new one. What the event editor
   * saves (#467): its new tasks, ones that moved with their event, and the ones an event's delete
   * leaves behind.
   */
  put: (tasks: readonly StoredTask[]) => void;
  /** Tick a task done, or open it again. */
  setDone: (id: string, done: boolean) => void;
  remove: (id: string) => void;
  /**
   * Make a group with nothing in it yet, from the Tasks tab (#591). A name a group already has
   * makes nothing.
   */
  addGroup: (name: string) => void;
  /** Rename a group. The name is trimmed and not empty: the sheet holds Save back until it is. */
  renameGroup: (id: string, name: string) => void;
  /** Delete a group. Its tasks stay, in no group (ADR-028). */
  removeGroup: (id: string) => void;
}

const TaskStoreContext = createContext<TaskStore | null>(null);

/**
 * One set of tasks for the whole shell, for the reason `CalendarStoreProvider` gives: the board and
 * the Tasks tab each holding a copy would leave one drawing a task the other has just ticked.
 * It sits inside the calendar store, whose answer it follows.
 *
 * **An event's task is due when its occurrence starts** (ADR-022), so it is read from the events
 * here, once, and every screen gets the same answer: the board, the Tasks tab and the sheet.
 */
export function TaskStoreProvider({ children }: { children: ReactNode }) {
  const store = useTasks();
  const calendar = useCalendarStore();
  const timeZone = useHomeTimeZone();
  const tasks = useMemo(
    () => resolveTasks(store.tasks, calendar.events, timeZone),
    [store.tasks, calendar.events, timeZone],
  );
  const value = useMemo(() => ({ ...store, tasks }), [store, tasks]);
  return <TaskStoreContext.Provider value={value}>{children}</TaskStoreContext.Provider>;
}

/** The shell's tasks. Throws outside the provider, because there is no sensible empty one. */
export function useTaskStore(): TaskStore {
  const store = useContext(TaskStoreContext);
  if (store === null) throw new Error('useTaskStore outside TaskStoreProvider');
  return store;
}
