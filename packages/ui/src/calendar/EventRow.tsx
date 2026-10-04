import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, spacing } from '../tokens';
import { OverlayMark } from './OverlayMark';
import type { SearchableEvent } from './search';
import { tagged } from './tags';

export interface EventRowProps {
  event: SearchableEvent;
  /**
   * The caption above the reading: which day it falls on.
   *
   * Search needs it — its two groups run across weeks and a row has nothing else to date it by.
   * The agenda omits it, because the row already sits under a day head and repeating the date on
   * every row under it is the list saying the same thing twice.
   */
  day?: string;
  /** The reading, in tabular body type: a clock time, a range, or `All-day`. */
  time: string;
  onPress: () => void;
}

/**
 * One event, as a row rather than a card. **Search and the agenda are the same row** — the same
 * component, not two that look alike.
 *
 * That is not only economy. A list of events is one object in this product, so a change to how an
 * event reads in a list is one change; two components would drift, and the drift would show up as
 * search and agenda disagreeing about what an event looks like on screens one tap apart.
 *
 * The world divides by rules and not by boxes, so these are the same hairline-separated rows a
 * form is built from, and the same rows a timetable is. Cards would put a border round every
 * event, and a scroll of them reads as a grid of cells.
 *
 * **The calendar's colour is stated at the leading edge, 3dp, and nowhere else** — the borrowed
 * colour rule, in the form the month view's chips take, because a row has no duration to carry
 * the edge along. It is never a fill: an arbitrary user hue cannot promise 4.5:1 for a label
 * sitting on it.
 *
 * **Pressed is a rule, not a ground.** The month view's cells settled this: the row already sits
 * on a ground and carries a borrowed hue, so a pressed ground would need a value for every
 * combination, where the header's own 2dp rod reads identically over all of them. It is drawn as
 * an overlay so nothing on the row shifts 2dp under the finger.
 */
export function EventRow({ event, day, time, onPress }: EventRowProps) {
  const colour = useColour();
  const place = event.location?.trim() ?? '';
  const tags = event.tags ?? [];
  // Where and what it is filed under share the muted line: both describe the event rather than
  // time it, and a second caption line would make a list of short rows twice as tall (FR-13). An
  // overlay's event names the overlay first (#470): whose schedule it is, in words (NFR-6).
  const overlay = event.overlay?.name ?? '';
  const detail = [overlay, place, tags.join(', ')].filter(Boolean).join(' · ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        overlay === '' ? event.title : `${overlay}: ${event.title}`,
        day,
        time,
        place,
        tagged(tags),
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={[styles.row, { borderBottomColor: colour.border }]}
    >
      {({ pressed }) => (
        <>
          {/* An overlay's event leads with the overlay's rod, the person's own with the square
              edge: two shapes, so mine and theirs part before their colours do (#470). */}
          {event.overlay === undefined ? (
            <View style={[styles.edge, { backgroundColor: event.colour }]} />
          ) : (
            <OverlayMark colour={event.colour} />
          )}
          <View style={styles.text}>
            <Text variant="body" numberOfLines={1}>
              {event.title}
            </Text>
            {detail === '' ? null : (
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {detail}
              </Text>
            )}
          </View>
          <View style={styles.when}>
            {day === undefined ? null : (
              <Text variant="caption" tone="muted" numeric numberOfLines={1}>
                {day}
              </Text>
            )}
            <Text variant="body" numeric numberOfLines={1}>
              {time}
            </Text>
          </View>
          {pressed ? <View style={[styles.pressed, { borderColor: colour.borderStrong }]} /> : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    paddingVertical: spacing.sm,
    // The row has no fixed height — Dynamic Type grows it — but it clears the target floor even
    // at the smallest scale, where two caption lines on their own would not.
    minHeight: MIN_TARGET,
  },
  // The calendar's colour, stated once, at the edge the event leads with.
  edge: { width: 3, alignSelf: 'stretch', minHeight: 28 },
  text: { flex: 1, gap: 2 },
  // The reading never yields to the title: a row whose time is ellipsized is a row that has
  // stopped being a timetable.
  when: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  // The header's rule, turned into a press — the month view's own construction. Absolute so it
  // costs the row's contents no room and nothing shifts 2dp under the finger.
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
