import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { clockFormat } from './clock';
import type { FreeSlot } from './free-time';

export interface FreeSlotListProps {
  /** The accessible name prefixed onto every row: `Find a time, Thu 9 Oct 13:00`. */
  label: string;
  slots: readonly FreeSlot[];
  /** A slot was chosen: the event starts at its start and keeps its length. */
  onChoose: (slot: FreeSlot) => void;
  /** How far ahead was looked, said when nothing fits. */
  days: number;
  timeZone: string;
  locale?: string;
}

/**
 * "When could I fit this?" (D-4, #471): the next free windows that hold the event's length,
 * opened under the editor's Find a time row.
 *
 * `RepeatList`'s construction without its marks: hairline rows straight on the paper, inside a
 * rule above and below, each a button. There is no chosen row, because a slot is an action, not
 * a setting — pressing one moves the event's times above and closes the list, and the times are
 * where it can be undone. Each row says when the window opens, in heavy figures, and how long it
 * stays free, so a person choosing between two can see which has room either side.
 */
export function FreeSlotList({
  label,
  slots,
  onChoose,
  days,
  timeZone,
  locale,
}: FreeSlotListProps) {
  const colour = useColour();
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  });
  const clock = clockFormat(locale, timeZone);

  if (slots.length === 0) {
    return (
      <Text variant="caption" tone="muted" style={styles.none}>
        {`Nothing free that long in the next ${days} days.`}
      </Text>
    );
  }

  return (
    <View style={[styles.group, { borderColor: colour.border }]}>
      {slots.map((slot, index) => {
        const when = `${day.format(new Date(slot.startMs))} ${clock.format(new Date(slot.startMs))}`;
        const until = `free until ${clock.format(new Date(slot.endMs))}`;
        return (
          <Pressable
            key={slot.startMs}
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${when}, ${until}`}
            onPress={() => onChoose(slot)}
            style={({ pressed }) => [
              styles.row,
              index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
              pressed && { backgroundColor: colour.surfaceMuted },
            ]}
          >
            <Text variant="body" numeric numberOfLines={1} style={styles.when}>
              {when}
            </Text>
            <Text variant="caption" tone="muted" numeric numberOfLines={1}>
              {until}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderTopWidth: 1, borderBottomWidth: 1 },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  when: { flexShrink: 1, fontWeight: '800' },
  none: { paddingVertical: spacing.sm },
});
