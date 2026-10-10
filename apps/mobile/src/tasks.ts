/**
 * Where a phone's tasks live (#467, ADR-002, NFR-2): the device's SQLite through PowerSync when the
 * calendar does, AsyncStorage when it does not.
 *
 * **Which one answers is the calendar store's answer**, not a second decision: a phone signed in,
 * or holding an account's calendar after signing out (#106), reads and writes SQLite, and one that
 * has never had an account keeps its tasks with its events in AsyncStorage (`local-tasks.ts`). So
 * the board never draws tasks from one place beside events from another.
 *
 * **Nothing is stranded at sign-in**: the first render signed in moves the local tasks into the
 * account, each under a fresh id, and empties the local list only once every write has landed —
 * the handover `calendar-events.ts` makes for events. An event's task crosses standalone, due when
 * its occurrence starts: its event crosses under a fresh id too, which this handover cannot know.
 * Its groups (#537) cross with it, each under a fresh id, and the tasks crossing stay in them.
 *
 * The web sibling is `tasks.web.ts`, which has no sync, for the reason `calendar-events.web.ts`
 * gives.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type { NamedTaskGroup, TaskDraft } from '@kairos/ui';
import { useAuth } from './auth/session';
import { useCalendarStore } from './calendar-store';
import { useHomeTimeZone } from './home-time-zone';
import { readEvents } from './event-storage';
import { resolveTasks, standalone } from './event-tasks';
import {
  makeDraftGroup,
  makeGroup,
  putTasks,
  readGroups,
  readTasks,
  releaseGroup,
  taskFromDraft,
  useLocalTasks,
  writeGroups,
  writeTasks,
} from './local-tasks';
import { useNotices } from './notices';
import { powerSync } from './sync/system';
import {
  fileSyncedTasks,
  putSyncedTasks,
  readSyncedGroups,
  readSyncedTasks,
  removeSyncedGroup,
  removeSyncedTask,
  renameSyncedGroup,
  saveSyncedTask,
  setSyncedTaskDone,
} from './sync/synced-tasks';
import type { StoredTask, TaskStore } from './task-store';

export function useTasks(): TaskStore {
  const local = useLocalTasks();
  const calendar = useCalendarStore();
  const { status, userId } = useAuth();
  const tz = useHomeTimeZone();
  const { report, clear } = useNotices();
  const synced = calendar.source !== 'device';
  const signedIn = status === 'signed-in' && userId !== null;

  const [tasks, setTasks] = useState<StoredTask[] | null>(null);
  const [groups, setGroups] = useState<NamedTaskGroup[] | null>(null);
  const handedOver = useRef(false);

  /**
   * Read the device's tasks, and again whenever the table changes — this device's own writes and
   * replication alike, which is what makes a task ticked on the other phone show here.
   */
  useEffect(() => {
    if (!signedIn) handedOver.current = false;
    if (!synced) {
      setTasks(null);
      setGroups(null);
      return;
    }
    const db = powerSync();
    let cancelled = false;
    // Swallowed, for `calendar-events.ts`' reason: the database may already be closing under the
    // cleanup, the rows are durable, and the next change to the table asks again.
    const refresh = (): void =>
      void Promise.all([readSyncedTasks(db, tz), readSyncedGroups(db)]).then(
        ([read, readGroups]) => {
          if (cancelled) return;
          setGroups(readGroups);
          setTasks(read);
        },
        () => undefined,
      );
    refresh();
    const dispose = db.onChange({ onChange: refresh }, { tables: ['task', 'task_group'] });
    return () => {
      cancelled = true;
      dispose();
    };
  }, [synced, signedIn, tz]);

  useEffect(() => {
    if (!signedIn || !synced || handedOver.current) return;
    handedOver.current = true;
    const db = powerSync();
    void (async () => {
      try {
        // Both read before anything is written: the events' own handover empties their list,
        // and an event's task needs its event to know when it is due.
        const [stored, storedGroups, events] = await Promise.all([
          readTasks(),
          readGroups(),
          readEvents(),
        ]);
        if (stored.length === 0 && storedGroups.length === 0) return;
        const crossing = resolveTasks(stored, events ?? [], tz).map(standalone);
        // Kept here first, standalone with their dues, so a crossing that fails and is retried at
        // the next launch does not need events that have crossed already.
        if (stored.some((task) => task.eventId !== undefined)) await writeTasks(crossing);
        const groupIds = new Map(storedGroups.map((group) => [group.id, randomUUID()]));
        const crossed = crossing.map((task) => ({ ...task, id: randomUUID() }));
        await putSyncedTasks(db, crossed, tz);
        // The groups after the tasks, in their own transaction, as every filing is written.
        await fileSyncedTasks(
          db,
          storedGroups.map((group) => ({ ...group, id: groupIds.get(group.id)! })),
          crossed.flatMap((task) => {
            const groupId = task.groupId === undefined ? undefined : groupIds.get(task.groupId);
            return groupId === undefined ? [] : [{ taskId: task.id, groupId }];
          }),
        );
        await writeTasks([]);
        await writeGroups([]);
      } catch {
        // Left in place, and tried again at the next launch: nothing was lost.
        handedOver.current = false;
      }
    })();
  }, [signedIn, synced, tz]);

  /** Apply a change to the board at once, then write it; a failed write is stated (NFR-9). */
  const apply = useCallback(
    (change: (current: StoredTask[]) => StoredTask[], write: () => Promise<void>) => {
      setTasks((current) => (current === null ? current : change(current)));
      const attempt = (): Promise<boolean> =>
        write().then(
          () => true,
          () => false,
        );
      void attempt().then((ok) => (ok ? clear('tasks') : report('tasks', attempt)));
    },
    [report, clear],
  );

  const save = useCallback(
    (given: TaskDraft) => {
      const { draft, made } = makeDraftGroup(given, groups ?? [], randomUUID);
      const before = tasks?.find((task) => task.id === draft.id);
      const saved = taskFromDraft(draft, draft.id ?? randomUUID(), before);
      const refiled = saved.groupId !== before?.groupId;
      if (made !== null) setGroups((current) => (current === null ? current : [...current, made]));
      apply(
        (current) =>
          before === undefined
            ? [...current, saved]
            : current.map((task) => (task.id === saved.id ? saved : task)),
        async () => {
          const db = powerSync();
          await saveSyncedTask(db, saved, tz);
          // Its group in a transaction of its own (`fileSyncedTasks`), and only when it changed.
          if (refiled) {
            await fileSyncedTasks(db, made === null ? [] : [made], [
              { taskId: saved.id, groupId: saved.groupId ?? null },
            ]);
          }
        },
      );
    },
    [tasks, groups, tz, apply],
  );

  const put = useCallback(
    (changed: readonly StoredTask[]) =>
      apply(
        (current) => putTasks(current, changed),
        () => putSyncedTasks(powerSync(), changed, tz),
      ),
    [tz, apply],
  );

  const setDone = useCallback(
    (id: string, done: boolean) =>
      apply(
        (current) => current.map((task) => (task.id === id ? { ...task, done } : task)),
        () => setSyncedTaskDone(powerSync(), id, done),
      ),
    [apply],
  );

  const remove = useCallback(
    (id: string) =>
      apply(
        (current) => current.filter((task) => task.id !== id),
        () => removeSyncedTask(powerSync(), id),
      ),
    [apply],
  );

  const addGroup = useCallback(
    (name: string) => {
      const made = makeGroup(name, groups ?? [], randomUUID);
      if (made === null) return;
      setGroups((current) => (current === null ? current : [...current, made]));
      apply(
        (current) => current,
        () => fileSyncedTasks(powerSync(), [made], []),
      );
    },
    [groups, apply],
  );

  const renameGroup = useCallback(
    (id: string, name: string) => {
      setGroups((current) =>
        current === null
          ? current
          : current.map((group) => (group.id === id ? { ...group, name } : group)),
      );
      apply(
        (current) => current,
        () => renameSyncedGroup(powerSync(), id, name),
      );
    },
    [apply],
  );

  const removeGroup = useCallback(
    (id: string) => {
      setGroups((current) =>
        current === null ? current : current.filter((group) => group.id !== id),
      );
      apply(
        (current) => releaseGroup(current, id),
        () => removeSyncedGroup(powerSync(), id),
      );
    },
    [apply],
  );

  if (!calendar.ready) return { ...local, ready: false, tasks: EMPTY, groups: NO_GROUPS };
  if (!synced) return local;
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
