/**
 * The task sheet, as the board and the Tasks tab both open it (#467).
 *
 * One hook rather than the sheet's wiring written out on two screens: opening a task, saving the
 * draft, deleting it and closing are the same four steps wherever a task is pressed, and two
 * copies of them would drift into two answers to "what does Save do" one tab apart.
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskSheet, newTaskDraft } from '@kairos/ui';
import type { TaskDraft } from '@kairos/ui';
import { useHomeTimeZone } from './home-time-zone';
import { useTaskStore } from './task-store';
import type { StoredTask } from './task-store';

export interface TaskEditor {
  /** Open the sheet on a task, or on a new one. */
  open: (task?: StoredTask) => void;
  /** Open the sheet on a new task due on the day that starts at `dayMs`, as a date (#631). */
  openOn: (dayMs: number) => void;
  /** The sheet itself, to be drawn last on the screen so it rises over everything. */
  sheet: ReactElement;
}

export function useTaskEditor(): TaskEditor {
  const store = useTaskStore();
  const timeZone = useHomeTimeZone();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const close = () => setDraft(null);
  const id = draft?.id ?? null;

  return {
    open: (task) =>
      setDraft(
        task === undefined
          ? newTaskDraft()
          : {
              id: task.id,
              title: task.title,
              dueMs: task.dueMs,
              allDay: task.allDay,
              done: task.done,
              ...(task.notes === undefined ? {} : { notes: task.notes }),
              // An event's task is named by its event on the sheet, where the Due rows would be.
              ...(task.eventTitle === undefined ? {} : { event: task.eventTitle }),
              // A group this device no longer has is none, as the Tasks tab files it.
              ...(task.groupId !== undefined && store.groups.some((it) => it.id === task.groupId)
                ? { groupId: task.groupId }
                : {}),
            },
      ),
    openOn: (dayMs) => setDraft({ ...newTaskDraft(), dueMs: dayMs, allDay: true }),
    sheet: (
      <TaskSheet
        draft={draft}
        onChange={setDraft}
        onSave={(saved) => {
          store.save(saved);
          close();
        }}
        onDismiss={close}
        groups={store.groups}
        onDelete={
          id === null
            ? undefined
            : () => {
                store.remove(id);
                close();
              }
        }
        timeZone={timeZone}
        bottomInset={insets.bottom}
        topInset={insets.top}
      />
    ),
  };
}
