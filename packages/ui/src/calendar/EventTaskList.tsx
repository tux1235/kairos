import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing } from '../tokens';
import type { EventTaskDraft } from './tasks';

export interface EventTaskListProps {
  /** The event's tasks, in the order they were added. */
  value: readonly EventTaskDraft[];
  onChange: (tasks: EventTaskDraft[]) => void;
  /** The `Add a task` row was pressed: the editor opens its `New task` pop-up (#694). */
  onAdd: () => void;
  /**
   * A muted line under the list. A repeating event's tasks belong to the one occurrence the sheet
   * was opened on, and this is where the editor says which.
   */
  note?: string;
}

/**
 * The event editor's TASKS group (#467, ADR-022), as the editor comp prints it (#507): what has to
 * be done for this event, one ruled row each, then an `Add a task` row with a dashed square.
 *
 * That row opens the editor's `New task` pop-up (#694), as every other choice on the sheet opens
 * one (#657): a field at the sheet's foot sat under the keyboard. **Two targets per row, side by side.** The row ticks the task; the cross at the far end
 * takes it off the event, a separate target, because the one press that loses words must not be
 * the press that ticks. It is drawn small and in faint ink, so the list still reads as the comp's. Done is the filled square, the struck title in faint ink, and
 * the checkbox's state for the ear.
 *
 * Nothing here is written. The list is the editor's draft, kept or thrown away with the event's
 * own Save and Cancel.
 */
export function EventTaskList({ value, onChange, onAdd, note }: EventTaskListProps) {
  const colour = useColour();

  return (
    <>
      {value.map((task, index) => (
        <View
          key={task.id ?? `new-${index}`}
          style={[styles.row, { borderBottomColor: colour.border }]}
        >
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: task.done }}
            aria-checked={task.done}
            accessibilityLabel={task.title}
            onPress={() =>
              onChange(value.map((it, at) => (at === index ? { ...it, done: !it.done } : it)))
            }
            style={({ pressed }) => [
              styles.tick,
              pressed && { backgroundColor: colour.surfaceMuted },
            ]}
          >
            <ChoiceMark kind="many" chosen={task.done} medium />
            {/* The person's own words, so never caps (The Caps Names Things Rule). */}
            <Text
              variant="body"
              tone={task.done ? 'faint' : 'default'}
              numberOfLines={2}
              style={[styles.text, task.done && styles.struck]}
            >
              {task.title}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${task.title}`}
            onPress={() => onChange(value.filter((_, at) => at !== index))}
            style={({ pressed }) => [
              styles.remove,
              pressed && { backgroundColor: colour.surfaceMuted },
            ]}
          >
            <Icon name="close" ink={colour.textFaint} size={14} />
          </Pressable>
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={onAdd}
        style={({ pressed }) => [
          styles.row,
          styles.add,
          { borderBottomColor: colour.border },
          pressed && { backgroundColor: colour.surfaceMuted },
        ]}
      >
        <View style={[styles.dashed, { borderColor: colour.textFaint }]} />
        <Text variant="body" tone="muted" style={styles.text}>
          Add a task
        </Text>
      </Pressable>
      {note === undefined ? null : (
        <Text variant="caption" tone="muted" style={styles.note}>
          {note}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // The comp's 38dp row, grown to the touch floor; hairlines between, none boxing the set.
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, gap: 12 },
  tick: {
    flex: 1,
    minHeight: MIN_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  text: { flex: 1, fontSize: 15.5 },
  // The tick row's height and inset, so the dashed square sits under the ticked ones.
  add: { minHeight: MIN_TARGET, paddingVertical: spacing.xs },
  struck: { textDecorationLine: 'line-through' },
  remove: {
    width: MIN_TARGET,
    minHeight: MIN_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The empty square the next task will be ticked in, cut dashed.
  dashed: { width: 18, height: 18, borderWidth: 2, borderStyle: 'dashed' },
  note: { paddingTop: spacing.xs },
});
