/**
 * The device's tasks in AsyncStorage (#467) — the store a phone that has never signed in and the
 * web target use, as `local-calendar-events.ts` is for their events (FR-1's local-only mode).
 *
 * The same construction as that store, and the same reasons: the whole list is read on mount and
 * written back on every change, `ready` gates the screen so a save cannot land under the first
 * read, and a write that does not land is stated and retryable (NFR-9).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import type { TaskDraft } from '@kairos/ui';
import { useNotices } from './notices';
import type { StoredTask, TaskStore } from './task-store';

/** The key carries the version, so a shape change is a new key rather than a migration. */
export const TASKS_KEY = 'kairos.tasks.v1';

/** Read the stored tasks, or `[]` when there are none or they cannot be read. */
export async function readTasks(): Promise<StoredTask[]> {
  try {
    return parseStoredTasks(await AsyncStorage.getItem(TASKS_KEY));
  } catch {
    // A browser with site data blocked is the ordinary case, and it reads as no tasks.
    return [];
  }
}

/** Write the tasks, replacing whatever was there. `false` means it did not land. */
export async function writeTasks(tasks: readonly StoredTask[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    return true;
  } catch (error) {
    console.warn('Kairos: could not save tasks to this device.', error);
    return false;
  }
}

/**
 * Parse what came out of storage. Every field is checked rather than trusted, and a list that
 * fails the check is discarded whole, for `parseStoredEvents`' reason: half a list is worse than
 * none, because the missing half is invisible.
 */
export function parseStoredTasks(raw: string | null): StoredTask[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isStoredTask) ? parsed : [];
  } catch {
    return [];
  }
}

function isStoredTask(value: unknown): value is StoredTask {
  if (typeof value !== 'object' || value === null) return false;
  const task = value as Record<string, unknown>;
  return (
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    (task.dueMs === null || Number.isFinite(task.dueMs)) &&
    typeof task.allDay === 'boolean' &&
    typeof task.done === 'boolean' &&
    // An event's task (ADR-022) carries its link whole, or not at all.
    (task.eventId === undefined
      ? task.occurrenceStartMs === undefined
      : typeof task.eventId === 'string' && Number.isFinite(task.occurrenceStartMs))
  );
}

/**
 * A draft as the task it saves to. A title is required before Save is offered; trimmed here.
 *
 * **An event's task keeps its link, and its due stays its event's** (ADR-022): only the title is
 * the sheet's to change. One whose event could not be found was drawn standalone, with the Due
 * rows, so a save of it is what makes it standalone for good.
 */
export function taskFromDraft(draft: TaskDraft, id: string, before?: StoredTask): StoredTask {
  const title = draft.title.trim();
  const done = before?.done ?? draft.done;
  if (draft.event !== undefined && before !== undefined && before.eventId !== undefined) {
    return { ...withoutTitle(before), title, done };
  }
  return { id, title, dueMs: draft.dueMs, allDay: draft.dueMs !== null && draft.allDay, done };
}

/** A stored task as it is kept: never the event title the provider reads for the screens. */
function withoutTitle(task: StoredTask): StoredTask {
  const kept = { ...task };
  delete kept.eventTitle;
  delete kept.eventColour;
  return kept;
}

/** Replace the tasks with these ids, and add the rest. */
export function putTasks(
  current: readonly StoredTask[],
  tasks: readonly StoredTask[],
): StoredTask[] {
  const next = new Map(current.map((task) => [task.id, task]));
  for (const task of tasks) next.set(task.id, withoutTitle(task));
  return [...next.values()];
}

export function useLocalTasks(): TaskStore {
  const [tasks, setTasks] = useState<StoredTask[] | null>(null);
  const { report, clear } = useNotices();
  // What a retry writes: the list as it stands when the button is pressed (`local-calendar-events`).
  const latest = useRef<StoredTask[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readTasks().then((stored) => {
      if (!cancelled) setTasks(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = useCallback(
    (change: (current: StoredTask[]) => StoredTask[]) => {
      setTasks((current) => {
        if (current === null) return current;
        const next = change(current);
        latest.current = next;
        void writeTasks(next).then((ok) => {
          if (ok) clear('tasks');
          else report('tasks', () => writeTasks(latest.current ?? next));
        });
        return next;
      });
    },
    [report, clear],
  );

  const save = useCallback(
    (draft: TaskDraft) => {
      commit((current) => {
        const before = current.find((task) => task.id === draft.id);
        const saved = taskFromDraft(draft, draft.id ?? randomUUID(), before);
        if (before === undefined) return [...current, saved];
        return current.map((task) => (task.id === saved.id ? saved : task));
      });
    },
    [commit],
  );

  const put = useCallback(
    (tasks: readonly StoredTask[]) => commit((current) => putTasks(current, tasks)),
    [commit],
  );

  const setDone = useCallback(
    (id: string, done: boolean) => {
      commit((current) => current.map((task) => (task.id === id ? { ...task, done } : task)));
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => commit((current) => current.filter((task) => task.id !== id)),
    [commit],
  );

  return { ready: tasks !== null, tasks: tasks ?? EMPTY, save, put, setDone, remove };
}

/** One array rather than a fresh `[]` per render, so a `useMemo` over it is not defeated. */
const EMPTY: StoredTask[] = [];
