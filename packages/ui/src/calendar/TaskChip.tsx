import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { TextStyle } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { radius } from '../tokens';
import type { GridTask } from './tasks';

export interface TaskChipProps {
  task: GridTask;
  /** A timed task's clock reading, set in front of the title (`15:00 Lab report`). */
  time?: string;
  /**
   * Whether `time` is drawn. It is always spoken; a column too narrow for it and the title draws
   * the title alone.
   */
  showTime?: boolean;
  /** The square alone: a timed task's mark where it lands on an event block (#531). Still named. */
  markOnly?: boolean;
  /** Opens the task sheet. Without it the chip is a line, not a target: a month cell's. */
  onPress?: () => void;
}

/**
 * A task on the board (#467): **the square and the title, and no calendar colour edge.** An event
 * chip states its calendar's colour on its leading edge; a task has no calendar, so the chip
 * leads with `ChoiceMark`'s square instead, and a task is told from an event by shape rather than
 * by colour (NFR-6). It takes no tint either — an all-day event's chip is tinted with its hue, a
 * task's is bare type on the stock — so the two never read as the same object.
 *
 * A date-only task is in the all-day band, one line a day; a task due at a time is on the grid at
 * that time, on a scrap of stock, and only its square where it lands on an event (#531). On the
 * board it is a **button that opens the task sheet**, the all-day chip's own
 * exception to the 44dp floor, for the same reason. It never ticks in place: a target inside a
 * 24dp chip would have to guess between ticking and opening, so ticking is the Tasks tab's and the
 * agenda's, where a row has room for a 44dp checkbox. In a month cell it is a line and not a target: the cell is (The Cell Is The Target
 * Rule).
 *
 * Done is the tick, the title struck through in muted ink, and `done` in the spoken name.
 */
export function TaskChip({
  task,
  time,
  showTime = true,
  markOnly = false,
  onPress,
}: TaskChipProps) {
  const colour = useColour();
  const label = (
    <>
      <ChoiceMark kind="many" chosen={task.done} small />
      {markOnly ? null : (
        <Text
          variant="caption"
          tone={task.done ? 'faint' : 'default'}
          numberOfLines={1}
          ellipsizeMode="clip"
          style={[styles.title, styles.clipped]}
        >
          {time === undefined || !showTime ? null : (
            <Text variant="caption" tone="faint" numeric style={styles.type}>
              {time + ' '}
            </Text>
          )}
          <Text
            variant="caption"
            tone={task.done ? 'faint' : 'default'}
            style={[styles.type, task.done && styles.struck]}
          >
            {task.title}
          </Text>
        </Text>
      )}
    </>
  );

  if (onPress === undefined) return <View style={styles.line}>{label}</View>;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[task.title, 'task', time, task.done ? 'done' : null]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, pressed && { backgroundColor: colour.surfaceMuted }]}
    >
      {label}
    </Pressable>
  );
}

export interface TaskCountProps {
  tasks: readonly GridTask[];
  /** The square alone, open or ticked: the end of a narrow block's only line (#497). */
  markOnly?: boolean;
}

/**
 * An event's tasks where there is no room to list them (#467): the square, and how many are still
 * open. All of them done is the ticked square on its own. Drawn, never a target — the event around
 * it is — and never spoken here: the event's own name says its tasks.
 */
export function TaskCount({ tasks, markOnly = false }: TaskCountProps) {
  const open = tasks.filter((task) => !task.done).length;
  return (
    <View style={styles.line}>
      <ChoiceMark kind="many" chosen={open === 0} small />
      {open === 0 || markOnly ? null : (
        <Text variant="caption" numeric numberOfLines={1} style={[styles.title, styles.count]}>
          {String(open)}
        </Text>
      )}
    </View>
  );
}

/** What an event's name says of its tasks: `2 tasks, 1 done`. Empty for none. */
export function tasksSpoken(tasks: readonly GridTask[] | undefined): string {
  if (tasks === undefined || tasks.length === 0) return '';
  const done = tasks.filter((task) => task.done).length;
  const count = `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`;
  return done === 0 ? count : `${count}, ${done} done`;
}

const styles = StyleSheet.create({
  // The comps' 14dp line inside an 18dp target. Stacked chips take no slop, so the target is the
  // chip itself, as `AllDayChip` says.
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.sm,
    minHeight: 18,
  },
  // A month cell's line: one caption line, as an event chip is there.
  line: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  // The comps' band type: 9.5dp, heavy.
  title: { flexShrink: 1, fontSize: 9.5, lineHeight: 14, fontWeight: '700' },
  // Cut at the chip's edge as the comp's `Lab rep` is: the web target ignores `ellipsizeMode`.
  clipped: Platform.select({ web: { textOverflow: 'clip' } as TextStyle, default: {} }),
  type: { fontSize: 9.5, fontWeight: '700' },
  count: { fontWeight: '800' },
  struck: { textDecorationLine: 'line-through' },
});
