import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, spacing } from '../tokens';
import type { GridTask } from './tasks';

export interface TaskRowProps {
  task: GridTask;
  /**
   * The muted line under the title: when it is due (`Tue 6 Oct · 15:00`). The Tasks tab draws it;
   * the agenda leaves it out, because the row sits under the day's own head.
   */
  detail?: string;
  /** The reading at the far end, in tabular body type: a timed task's clock time in the agenda. */
  time?: string;
  /** The checkbox was pressed: tick it done, or open it again. */
  onToggle: () => void;
  /** The rest of the row was pressed: open the task sheet. */
  onPress: () => void;
}

/**
 * One task, as a row (#467): **the Tasks tab and the agenda draw the same row**, the way search and
 * the agenda share `EventRow` — a list of tasks is one object in this product.
 *
 * Two targets, side by side and never nested. **The checkbox is its own 44dp target** at the
 * leading edge, `ChoiceMark`'s square, so ticking a task is one press that cannot open anything;
 * the rest of the row opens the task sheet. A task has no calendar colour, so the row has no
 * leading edge: the square stands where an event's colour does, which is what tells a task from an
 * event by shape rather than by colour (NFR-6).
 *
 * **Done is said three ways**: the tick, the title struck through in muted ink, and `done` in what
 * a screen reader hears. Pressed is the 2dp `borderStrong` overlay `EventRow` uses.
 */
export function TaskRow({ task, detail, time, onToggle, onPress }: TaskRowProps) {
  const colour = useColour();
  const spoken = [task.title, detail, time, task.done ? 'done' : null].filter(Boolean).join(', ');

  return (
    <View style={[styles.row, { borderBottomColor: colour.border }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: task.done }}
        aria-checked={task.done}
        accessibilityLabel={task.title}
        onPress={onToggle}
        style={styles.check}
      >
        {({ pressed }) => (
          <View style={[styles.mark, pressed && { backgroundColor: colour.surfaceMuted }]}>
            <ChoiceMark kind="many" chosen={task.done} />
          </View>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={spoken}
        onPress={onPress}
        style={styles.body}
      >
        {({ pressed }) => (
          <>
            <View style={styles.text}>
              <Text
                variant="body"
                tone={task.done ? 'muted' : 'default'}
                numberOfLines={1}
                style={task.done ? styles.struck : null}
              >
                {task.title}
              </Text>
              {detail === undefined || detail === '' ? null : (
                <Text variant="caption" tone="muted" numeric numberOfLines={1}>
                  {detail}
                </Text>
              )}
            </View>
            {time === undefined ? null : (
              <Text variant="body" tone={task.done ? 'muted' : 'default'} numeric numberOfLines={1}>
                {time}
              </Text>
            )}
            {pressed ? (
              <View style={[styles.pressed, { borderColor: colour.borderStrong }]} />
            ) : null}
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // A hairline-divided row, no fixed height: Dynamic Type grows it.
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, minHeight: MIN_TARGET },
  // The target floor, with the 20dp square at its centre. It stands where an event row's 3dp
  // colour edge does, so a task's title starts further in than an event's: the square is what
  // tells the two apart, and it needs the target's width.
  check: {
    width: MIN_TARGET,
    minHeight: MIN_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { width: 32, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  body: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    // No right padding, as on `EventRow`: a task's time and an event's share one right edge,
    // the agenda being a timetable read down that column.
    paddingVertical: spacing.sm,
  },
  text: { flex: 1, gap: 2 },
  struck: { textDecorationLine: 'line-through' },
  pressed: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    pointerEvents: 'none',
  },
});
