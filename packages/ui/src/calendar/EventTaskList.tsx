import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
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
 * The event editor's TASKS group (#467, ADR-022), as the editor comp prints it (#507): what has to
 * be done for this event, one ruled row each, then an `Add a task` row with a dashed square.
 *
 * A task is added when that row's field is committed — return, or leaving it — with no Add button
 * to find. **Two targets per row, side by side.** The row ticks the task; the cross at the far end
 * takes it off the event, a separate target, because the one press that loses words must not be
 * the press that ticks. It is drawn small and in faint ink, so the list still reads as the comp's. Done is the filled square, the struck title in faint ink, and
 * the checkbox's state for the ear.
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
      <View style={[styles.row, { borderBottomColor: colour.border }]}>
        <View style={[styles.dashed, { borderColor: colour.textFaint }]} />
        <View style={styles.text}>
          <TextField
            label="New task"
            value={typed}
            onChange={(text) => {
              pending.current = text;
              setTyped(text);
            }}
            onCommit={add}
            placeholder="Add a task"
            appearance="flat"
          />
        </View>
      </View>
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
