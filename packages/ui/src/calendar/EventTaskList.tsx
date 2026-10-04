import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing } from '../tokens';
import type { EventTaskDraft } from './tasks';

export interface EventTaskListProps {
  /** The event's tasks, in the order they were added. */
  value: readonly EventTaskDraft[];
  onChange: (tasks: EventTaskDraft[]) => void;
  /**
   * A muted line under the list. A repeating event's tasks belong to the one occurrence the sheet
   * was opened on, and this is where the editor says which.
   */
  note?: string;
}

/**
 * The event editor's TASKS group (#467, ADR-022): what has to be done for this event, ticked off
 * where the event is read.
 *
 * **`TagList`'s construction**: the boxed field first, so adding is the first thing under the row
 * however long the list is, and a task is added when the field is committed — return, or leaving
 * it — with no Add button to find. The rows below are checkboxes wearing `ChoiceMark`'s square,
 * the mark a task wears everywhere else, so "Bring lab coat" here is the same object as the row on
 * the Tasks tab.
 *
 * **Two targets per row, side by side.** The row ticks the task, the way a `TagList` row chooses
 * its tag. The cross at the far end takes the task off the event: a separate 44dp target in muted
 * ink, because the one press that loses words must not be the press that ticks. Done is the tick,
 * the struck title in muted ink, and the checkbox's state for the ear.
 *
 * Nothing here is written. The list is the editor's draft, kept or thrown away with the event's
 * own Save and Cancel.
 */
export function EventTaskList({ value, onChange, note }: EventTaskListProps) {
  const colour = useColour();
  const [typed, setTyped] = useState('');
  // The field commits twice on return (blur and submit), so the text is read from here and
  // emptied at once: the second commit then finds nothing to add.
  const pending = useRef('');

  const add = () => {
    const title = pending.current.trim();
    pending.current = '';
    setTyped('');
    if (title !== '') onChange([...value, { id: null, title, done: false }]);
  };

  return (
    <>
      <TextField
        label="New task"
        value={typed}
        onChange={(text) => {
          pending.current = text;
          setTyped(text);
        }}
        onCommit={add}
        placeholder="Add a task"
      />
      {value.length === 0 ? null : (
        <View
          style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}
        >
          {value.map((task, index) => (
            <View
              // A task added here has no id until Save, so its place stands in for one.
              key={task.id ?? `new-${index}`}
              style={[
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
              ]}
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
                <ChoiceMark kind="many" chosen={task.done} />
                {/* The person's own words, so never caps (The Caps Names Things Rule). */}
                <Text
                  variant="body"
                  tone={task.done ? 'muted' : 'default'}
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
                <Icon name="close" ink={colour.textMuted} size={16} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {note === undefined ? null : (
        <Text variant="caption" tone="muted" style={styles.note}>
          {note}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // `TagList`'s group, a step below the field. It grows the form rather than scrolling inside it.
  group: {
    borderWidth: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  tick: {
    flex: 1,
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
  },
  text: { flexShrink: 1 },
  struck: { textDecorationLine: 'line-through' },
  // The floor's target, its cross drawn smaller than the square so the tick stays the row's mark.
  remove: {
    width: MIN_TARGET,
    minHeight: WHEEL_ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { paddingTop: spacing.xs },
});
