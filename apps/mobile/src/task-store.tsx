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
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { GridTask, TaskDraft } from '@kairos/ui';
import { useTasks } from './tasks';

/** A task as the store keeps it: what the views draw, plus the event it belongs to, if any. */
export interface StoredTask extends GridTask {
  /**
   * The event whose occurrence it belongs to (ADR-022). Absent for a standalone task. Nothing in
   * the app links one yet — the event editor's TASKS group is #467's second PR — but a linked
   * row read here keeps its link, so a save never writes a due the server would refuse.
   */
  eventId?: string;
}

export interface TaskStore {
  /** `false` until the device's copy has been read. Nothing may be saved before it is true. */
  ready: boolean;
  tasks: StoredTask[];
  /** Create the draft's task, or change the one it names. */
  save: (draft: TaskDraft) => void;
  /** Tick a task done, or open it again. */
  setDone: (id: string, done: boolean) => void;
  remove: (id: string) => void;
}

const TaskStoreContext = createContext<TaskStore | null>(null);

/**
 * One set of tasks for the whole shell, for the reason `CalendarStoreProvider` gives: the board and
 * the Tasks tab each holding a copy would leave one drawing a task the other has just ticked.
 * It sits inside the calendar store, whose answer it follows.
 */
export function TaskStoreProvider({ children }: { children: ReactNode }) {
  const store = useTasks();
  return <TaskStoreContext.Provider value={store}>{children}</TaskStoreContext.Provider>;
}

/** The shell's tasks. Throws outside the provider, because there is no sensible empty one. */
export function useTaskStore(): TaskStore {
  const store = useContext(TaskStoreContext);
  if (store === null) throw new Error('useTaskStore outside TaskStoreProvider');
  return store;
}
