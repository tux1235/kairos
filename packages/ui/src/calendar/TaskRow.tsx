import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { MIN_TARGET, inkFor, radius } from '../tokens';
import type { GridTask } from './tasks';

export interface TaskRowProps {
  task: GridTask;
  /**
   * The muted line under the title: when it is due (`Tue 6 Oct`), or its event
   * (`Chemistry lab · 14:00`). The agenda leaves the date out, because the row sits under the
   * day's own head.
   */
  detail?: string;
  /** A timed task's clock reading, after the detail on the same line. */
  time?: string;
  /** Its event's colour, printed as a dot before the detail: the task is that event's (#467). */
  eventColour?: string;
  /** Due before today and not done: the square and the detail in red, as the Tasks comp has it. */
  overdue?: boolean;
  /** The checkbox was pressed: tick it done, or open it again. */
  onToggle: () => void;
  /** The rest of the row was pressed: open the task sheet. */
  onPress: () => void;
}

/**
 * One task, as the Tasks comp prints it (#507): a 22dp key-ink square, the title heavy, what it
 * is due with on a muted line under it. **The Tasks tab and the agenda draw the same row**, the
 * way they share `EventRow`.
 *
 * Two targets, side by side and never nested. **The checkbox is its own target** at the leading
 * edge, so ticking a task is one press that cannot open anything; the rest of the row opens the
 * task sheet. **Done is said three ways**: the filled square with its tick, the title struck
 * through in faint ink, and `done` in what a screen reader hears. Overdue is the square and the
 * detail in red, and `overdue` in the name (NFR-6).
 *
 * **A task with notes ends its muted line in the editor's note mark** (#762, owner through
 * `shape`, 2026-10-19), and `has notes` in its name: there is something inside, without the list
 * growing to show it. One with no date has the mark alone on the line.
 */
export function TaskRow({
  task,
  detail,
  time,
  eventColour,
  overdue = false,
  onToggle,
  onPress,
}: TaskRowProps) {
  const { colour, scheme } = useTheme();
  const line = [detail, time].filter((part) => part !== undefined && part !== '').join(' · ');
  const late = overdue && !task.done;
  const hasNotes = task.notes !== undefined;
  const spoken = [
    task.title,
    detail,
    time,
    late ? 'overdue' : null,
    task.done ? 'done' : null,
    hasNotes ? 'has notes' : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={[styles.row, { borderTopColor: colour.border }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: task.done }}
        aria-checked={task.done}
        accessibilityLabel={task.title}
        onPress={onToggle}
        hitSlop={CHECK_SLOP}
        style={styles.check}
      >
        {({ pressed }) => (
          <View style={[styles.mark, pressed && { backgroundColor: colour.surfaceMuted }]}>
            <ChoiceMark kind="many" chosen={task.done} large alarm={late} />
          </View>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={spoken}
        onPress={onPress}
        style={({ pressed }) => [styles.body, pressed && { backgroundColor: colour.surfaceMuted }]}
      >
        <Text
          variant="heading"
          tone={task.done ? 'faint' : 'default'}
          numberOfLines={2}
          style={task.done ? styles.struck : null}
        >
          {task.title}
        </Text>
        {line === '' && !hasNotes ? null : (
          <View style={styles.detailLine}>
            {eventColour === undefined ? null : (
              <View style={[styles.dot, { backgroundColor: inkFor(eventColour, scheme) }]} />
            )}
            {line === '' ? null : (
              <Text
                variant="caption"
                tone={late ? 'danger' : 'muted'}
                numeric
                numberOfLines={1}
                style={styles.detail}
              >
                {hasNotes ? `${line} ·` : line}
              </Text>
            )}
            {hasNotes ? <Icon name="note" ink={colour.textMuted} size={13} weight={2.2} /> : null}
          </View>
        )}
      </Pressable>
    </View>
  );
}

/** The checkbox's drawn column, grown to the touch floor into the margin. */
const CHECK_WIDTH = 36;
const CHECK_SLOP = { left: MIN_TARGET - CHECK_WIDTH, top: 0, bottom: 0, right: 0 };

const styles = StyleSheet.create({
  // A hairline above each row, as the comp rules its lists; no fixed height, Dynamic Type grows it.
  row: { flexDirection: 'row', alignItems: 'flex-start', borderTopWidth: 1, minHeight: 48 },
  // The 22dp square on the list's edge, under the group head's first letter, and the title 14dp
  // after it, as the comp sets them; the slop takes the target to the floor.
  check: { width: CHECK_WIDTH, minHeight: MIN_TARGET, alignItems: 'flex-start', paddingTop: 11 },
  mark: { margin: -4, padding: 4 },
  body: { flex: 1, paddingVertical: 10, minHeight: MIN_TARGET, borderRadius: radius.sm },
  struck: { textDecorationLine: 'line-through' },
  detailLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dot: { width: 9, height: 9, borderRadius: radius.pill },
  // It gives way to the note mark after it, never the other way round.
  detail: { flexShrink: 1, fontSize: 12.5, lineHeight: 16 },
});
