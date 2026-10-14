import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { spacing } from '../tokens';
import { clockFormat } from './clock';
import { TaskRow } from './TaskRow';
import type { GridTask } from './tasks';

export interface DayTasksSheetProps {
  /** UTC instant of the day's local midnight. Names the sheet: `Tasks · Tue 6 Oct`. */
  dayMs: number;
  /** The day's tasks, date-only and timed, as the board has them. Open ones are listed first. */
  tasks: readonly GridTask[];
  timeZone: string;
  locale?: string;
  /** The checkbox was pressed: tick it done, or open it again. */
  onToggle: (task: GridTask) => void;
  /** The rest of a row was pressed: open the task sheet. */
  onSelect: (task: GridTask) => void;
  /** `New task`: open the task sheet on a new task due this day. */
  onNew: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * A day's tasks, from the count in the board's band (#631).
 *
 * The band gives them one line a day, `3 tasks`, so it never grows over the grid; this is where
 * they are read and ticked. The rows are the Tasks tab's and the agenda's `TaskRow`, with no date
 * on them: the sheet's name says the day; a timed one says its time, as in the agenda (#672).
 * Done ones sit at the foot, as on a month cell.
 */
export function DayTasksSheet({
  dayMs,
  tasks,
  timeZone,
  locale,
  onToggle,
  onSelect,
  onNew,
  onDismiss,
  bottomInset,
  topInset,
}: DayTasksSheetProps) {
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(dayMs));
  const clock = clockFormat(locale, timeZone);
  const ordered = [...tasks.filter((task) => !task.done), ...tasks.filter((task) => task.done)];

  return (
    <Sheet
      visible
      title={`Tasks · ${day}`}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={<Button label="New task" onPress={onNew} />}
    >
      {ordered.length === 0 ? (
        <Text variant="note" tone="muted" style={styles.empty}>
          Nothing due this day.
        </Text>
      ) : (
        ordered.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            time={task.allDay ? undefined : clock.format(new Date(task.dueMs!))}
            onToggle={() => onToggle(task)}
            onPress={() => onSelect(task)}
          />
        ))
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  empty: { paddingVertical: spacing.sm },
});
