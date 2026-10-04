import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet } from '../components/Sheet';
import { clockFormat } from './clock';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing } from '../tokens';
import type { GridEvent } from './month-grid';
import { OverlayMark } from './OverlayMark';

export interface EventPickerProps {
  /** Two or more events whose touch targets overlapped. Empty or one closes the sheet. */
  events: readonly GridEvent[];
  onSelect: (event: GridEvent) => void;
  onDismiss: () => void;
  timeZone: string;
  locale?: string;
  bottomInset?: number;
}

/**
 * Which of these did you mean?
 *
 * A 15-minute block is 18dp tall and carries a 44dp touch target, so consecutive short events
 * have overlapping targets. Every other answer to that is a guess: nearest-centre resolution
 * opens the wrong event on a stacked morning and gives the user no way to tell it did, and
 * shrinking the target below the minimum makes the short events unreachable instead of
 * ambiguous. Asking costs one tap and is never wrong.
 *
 * It appears only where the ambiguity is real — the hit test resolves lanes horizontally first,
 * so a busy day is not ambiguous everywhere, only where blocks genuinely stack.
 */
export function EventPicker({
  events,
  onSelect,
  onDismiss,
  timeZone,
  locale,
  bottomInset,
}: EventPickerProps) {
  const colour = useColour();
  const clock = clockFormat(locale, timeZone);

  if (events.length < 2) return null;

  return (
    <Sheet
      visible
      title={`${events.length} events here`}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
    >
      {events.map((event, index) => (
        <Pressable
          key={event.id}
          accessibilityRole="button"
          accessibilityLabel={`${named(event)}, ${clock.format(new Date(event.startMs))} to ${clock.format(new Date(event.endMs))}`}
          onPress={() => onSelect(event)}
          style={({ pressed }) => [
            styles.row,
            index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          {/* The same 3dp edge the block carries on the board, so the row and the thing it
              refers to are recognisably the same object — and an overlay's rod for a lesson in
              its lane (#470), which is the touch this sheet most often has to settle. */}
          {event.overlay === undefined ? (
            <View style={[styles.edge, { backgroundColor: event.colour }]} />
          ) : (
            <OverlayMark colour={event.colour} />
          )}
          <Text variant="body" numeric tone="muted" numberOfLines={1} style={styles.time}>
            {clock.format(new Date(event.startMs))}
          </Text>
          <Text variant="body" numberOfLines={1} style={styles.title}>
            {named(event)}
          </Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

/** An overlay's event is named with its overlay first, so mine and theirs part in words (#470). */
function named(event: GridEvent): string {
  return event.overlay === undefined ? event.title : `${event.overlay.name}: ${event.title}`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TARGET,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  edge: { width: 3, alignSelf: 'stretch', minHeight: 20 },
  time: { minWidth: 56 },
  title: { flexShrink: 1 },
});
