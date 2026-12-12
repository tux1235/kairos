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
import { groupNamed, nextGroupPosition, taskNotes } from '@kairos/ui';
import type { NamedTaskGroup, TaskDraft } from '@kairos/ui';
import { useNotices } from './notices';
import type { StoredTask, TaskStore } from './task-store';

/** The key carries the version, so a shape change is a new key rather than a migration. */
export const TASKS_KEY = 'kairos.tasks.v1';

/** The task groups (#537), kept beside the tasks under their own key. */
export const GROUPS_KEY = 'kairos.taskGroups.v1';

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

/** Read the stored groups, or `[]` when there are none or they cannot be read. */
export async function readGroups(): Promise<NamedTaskGroup[]> {
  try {
    return parseStoredGroups(await AsyncStorage.getItem(GROUPS_KEY));
  } catch {
    return [];
  }
}

/** Write the groups, replacing whatever was there. `false` means it did not land. */
export async function writeGroups(groups: readonly NamedTaskGroup[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
    return true;
  } catch (error) {
    console.warn('Kairos: could not save task groups to this device.', error);
    return false;
  }
}

/** Parse stored groups, discarded whole if any fails the check, as `parseStoredTasks` does. */
export function parseStoredGroups(raw: string | null): NamedTaskGroup[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isStoredGroup) ? parsed : [];
  } catch {
    return [];
  }
}

function isStoredGroup(value: unknown): value is NamedTaskGroup {
  if (typeof value !== 'object' || value === null) return false;
  const group = value as Record<string, unknown>;
  return (
    typeof group.id === 'string' &&
    typeof group.name === 'string' &&
    group.name.trim() !== '' &&
    Number.isInteger(group.position)
  );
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
    (task.groupId === undefined || typeof task.groupId === 'string') &&
    (task.notes === undefined || typeof task.notes === 'string') &&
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
  const notes = taskNotes(draft.notes);
  if (draft.event !== undefined && before !== undefined && before.eventId !== undefined) {
    const kept = withoutTitle(before);
    delete kept.notes;
    return withGroup(
      { ...kept, title, done, ...(notes === undefined ? {} : { notes }) },
      draft.groupId,
    );
  }
  return withGroup(
    {
      id,
      title,
      dueMs: draft.dueMs,
      allDay: draft.dueMs !== null && draft.allDay,
      done,
      ...(notes === undefined ? {} : { notes }),
    },
    draft.groupId,
  );
}

/** The task in `groupId`, or in no group when it is absent. */
export function withGroup(task: StoredTask, groupId: string | undefined): StoredTask {
  const kept = { ...task };
  delete kept.groupId;
  return groupId === undefined ? kept : { ...kept, groupId };
}

/**
 * A draft whose `newGroup` is made now (#537): the group, last of `groups`, and the draft in it.
 * A draft with no new group comes back as it was, with nothing to make.
 */
export function makeDraftGroup(
  draft: TaskDraft,
  groups: readonly NamedTaskGroup[],
  newId: () => string,
): { draft: TaskDraft; made: NamedTaskGroup | null } {
  if (draft.newGroup === undefined) return { draft, made: null };
  const made = { id: newId(), name: draft.newGroup, position: nextGroupPosition(groups) };
  const placed: TaskDraft = { ...draft, groupId: made.id };
  delete placed.newGroup;
  return { draft: placed, made };
}

/**
 * A group made on its own, from the Tasks tab (#591): last of `groups`. Nothing for an empty name,
 * or one a group already has, which typing it in a task's Group list would pick instead.
 */
export function makeGroup(
  name: string,
  groups: readonly NamedTaskGroup[],
  newId: () => string,
): NamedTaskGroup | null {
  const trimmed = name.trim();
  if (trimmed === '' || groupNamed(groups, trimmed) !== undefined) return null;
  return { id: newId(), name: trimmed, position: nextGroupPosition(groups) };
}

/** The tasks once `groupId` is deleted: in no group, and otherwise as they were (ADR-028). */
export function releaseGroup(tasks: readonly StoredTask[], groupId: string): StoredTask[] {
  return tasks.map((task) => (task.groupId === groupId ? withGroup(task, undefined) : task));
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
  const [groups, setGroups] = useState<NamedTaskGroup[] | null>(null);
  const { report, clear } = useNotices();
  // What a retry writes: the list as it stands when the button is pressed (`local-calendar-events`).
  const latest = useRef<StoredTask[] | null>(null);
  const latestGroups = useRef<NamedTaskGroup[] | null>(null);
  // The groups as the last change left them, for a save to place a new group after.
  const groupsNow = useRef<NamedTaskGroup[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readTasks(), readGroups()]).then(([stored, storedGroups]) => {
      if (cancelled) return;
      groupsNow.current = storedGroups;
      setGroups(storedGroups);
      setTasks(stored);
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

  const commitGroups = useCallback(
    (change: (current: NamedTaskGroup[]) => NamedTaskGroup[]) => {
      const next = change(groupsNow.current);
      groupsNow.current = next;
      latestGroups.current = next;
      setGroups(next);
      void writeGroups(next).then((ok) => {
        if (ok) clear('tasks');
        else report('tasks', () => writeGroups(latestGroups.current ?? next));
      });
    },
    [report, clear],
  );

  const save = useCallback(
    (given: TaskDraft) => {
      // The group first, so a task is never stored in a group that is not.
      const { draft, made } = makeDraftGroup(given, groupsNow.current, randomUUID);
      if (made !== null) commitGroups((current) => [...current, made]);
      commit((current) => {
        const before = current.find((task) => task.id === draft.id);
        const saved = taskFromDraft(draft, draft.id ?? randomUUID(), before);
        if (before === undefined) return [...current, saved];
        return current.map((task) => (task.id === saved.id ? saved : task));
      });
    },
    [commit, commitGroups],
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

  const addGroup = useCallback(
    (name: string) => {
      const made = makeGroup(name, groupsNow.current, randomUUID);
      if (made !== null) commitGroups((current) => [...current, made]);
    },
    [commitGroups],
  );

  const renameGroup = useCallback(
    (id: string, name: string) =>
      commitGroups((current) =>
        current.map((group) => (group.id === id ? { ...group, name } : group)),
      ),
    [commitGroups],
  );

  const removeGroup = useCallback(
    (id: string) => {
      commitGroups((current) => current.filter((group) => group.id !== id));
      commit((current) => releaseGroup(current, id));
    },
    [commit, commitGroups],
  );

  return {
    ready: tasks !== null && groups !== null,
    tasks: tasks ?? EMPTY,
    groups: groups ?? NO_GROUPS,
    save,
    put,
    setDone,
    remove,
    addGroup,
    renameGroup,
    removeGroup,
  };
}

/** One array rather than a fresh `[]` per render, so a `useMemo` over it is not defeated. */
const EMPTY: StoredTask[] = [];
const NO_GROUPS: NamedTaskGroup[] = [];
