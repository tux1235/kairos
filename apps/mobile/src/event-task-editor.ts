/**
 * The event editor's TASKS group, as the board and search both wire it (#467, ADR-022).
 *
 * One hook for `useTaskEditor`'s reason: the two screens that open the event editor would
 * otherwise hold two copies of what Save and Delete do to an event's tasks, and drift.
 *
 * **The tasks are the editor's draft until the event's own Save** (the shape brief on #467): this
 * holds them beside the event's draft, Save writes both, and Cancel or a dismissed sheet throws
 * both away. Delete leaves the event's stored tasks standalone, due when it was.
 */
import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type { EventTaskDraft, OccurrenceScope } from '@kairos/ui';
import type { StoredEvent } from './calendar-store';
import {
  carriedBySave,
  editorTasks,
  leftByDelete,
  linkAfterSave,
  linkUnchanged,
  occurrenceTasks,
  taskChanges,
} from './event-tasks';
import type { OpenedEvent } from './occurrences';
import { useTaskStore } from './task-store';
import type { StoredTask } from './task-store';

export interface EventTaskEditor {
  /** The editor's own props for its TASKS group. */
  tasks: readonly EventTaskDraft[];
  onTasksChange: (tasks: EventTaskDraft[]) => void;
  keptTasks: number;
  /** The sheet opened on an event: its occurrence's tasks, or none for a new event. */
  open: (opened: OpenedEvent) => void;
  /**
   * Save was pressed: write the group to the occurrence as it now is, and move the series' other
   * tasks with it. `series` is the stored event from before the save; `saved` is what `applyPlan`
   * returned, or `null` when nothing about the event changed and only its tasks are written.
   */
  save: (
    opened: OpenedEvent,
    scope: OccurrenceScope,
    series: StoredEvent | null,
    saved: readonly StoredEvent[] | null,
  ) => void;
  /** The event is about to be deleted: leave its tasks standalone. Call before the delete. */
  release: (opened: OpenedEvent, scope: OccurrenceScope) => void;
}

export function useEventTaskEditor(): EventTaskEditor {
  const store = useTaskStore();
  const [eventId, setEventId] = useState<string | null>(null);
  const [before, setBefore] = useState<StoredTask[]>([]);
  const [edited, setEdited] = useState<EventTaskDraft[]>([]);

  return {
    tasks: edited,
    onTasksChange: setEdited,
    keptTasks: eventId === null ? 0 : store.tasks.filter((task) => task.eventId === eventId).length,
    open: (opened) => {
      const id = opened.draft.id;
      const own = id === null ? [] : occurrenceTasks(store.tasks, id, opened.occurrenceStartMs);
      setEventId(id);
      setBefore(own);
      setEdited(editorTasks(own));
    },
    save: (opened, scope, series, saved) => {
      const link =
        saved === null ? linkUnchanged(opened) : linkAfterSave(opened, scope, series, saved);
      if (link === null) return;
      const changes = taskChanges(before, edited, link, randomUUID);
      const carried =
        saved === null
          ? []
          : carriedBySave(
              store.tasks,
              opened,
              scope,
              series,
              saved,
              new Set(before.map((it) => it.id)),
            );
      const put = [...changes.put, ...carried];
      if (put.length > 0) store.put(put);
      for (const { id, done } of changes.done) store.setDone(id, done);
      for (const id of changes.remove) store.remove(id);
    },
    release: (opened, scope) => {
      const left = leftByDelete(store.tasks, opened, scope);
      if (left.length > 0) store.put(left);
    },
  };
}
