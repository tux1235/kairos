import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing, wash } from '../tokens';
import { REPEAT_PRESETS, describeRepeat, repeatOf, ruleFor } from './repeat';
import type { Repeat, RepeatReading } from './repeat';

export interface RepeatListProps {
  /** The accessible name prefixed onto every row: `Repeat, Weekly on Thursday`. */
  label: string;
  /** The event's rule as it is stored. */
  value: string | null;
  onChange: (rule: string | null) => void;
  /** The event's start, which is the day each choice is said against. */
  startMs: number;
  reading: RepeatReading;
}

/**
 * How often an event happens (FR-5) — one answer, chosen from four.
 *
 * **`AlertList`'s construction, with one answer instead of a set.** The same 44dp rows, every one
 * a button, the same group inside a hairline on the docked plane — a person who has set an alert
 * has already learnt this control. A chosen row is a loaded member for the reason it is there, and
 * the rows are **radios** rather than checkboxes, because pressing a second one takes the first
 * away, and a screen reader should say so before the press rather than after it.
 *
 * `Never` is the list's zero, closed off with the rod the way `None` is on the alerts: "happens
 * once" is not a peer of "every week".
 *
 * **A rule the four choices cannot say is shown, held, as a fifth row** — `Custom` — rather than
 * read as `Never` or rounded to its nearest choice. It came from somewhere else (the server, an
 * import) and the board draws it faithfully; the sheet's job is to not destroy it. It is never
 * offered on its own, because there is nothing on this phone to build one with, so pressing it is
 * a no-op that still takes its ground, and the line under the group says what happens to it.
 */
export function RepeatList({ label, value, onChange, startMs, reading }: RepeatListProps) {
  const colour = useColour();
  const held = repeatOf(value);
  const rows: Repeat[] = held === 'custom' ? [...REPEAT_PRESETS, 'custom'] : [...REPEAT_PRESETS];

  return (
    <>
      <View
        accessibilityRole="radiogroup"
        style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}
      >
        {rows.map((repeat, index) => {
          const chosen = repeat === held;
          const text = describeRepeat(repeat, startMs, reading);
          return (
            <Pressable
              key={repeat}
              accessibilityRole="radio"
              aria-checked={chosen}
              accessibilityLabel={label + ', ' + text}
              onPress={() => {
                // Pressing the held row, or `Custom`, changes nothing — and says nothing upward.
                if (chosen || repeat === 'custom') return;
                onChange(ruleFor(repeat));
              }}
              style={({ pressed }) => [
                styles.row,
                index === 0
                  ? { borderBottomWidth: 2, borderBottomColor: colour.borderStrong }
                  : index > 1 && { borderTopWidth: 1, borderTopColor: colour.border },
                chosen && {
                  backgroundColor: colour.field,
                  ...wash(colour.field, colour.fieldLift),
                },
                pressed && !chosen && { backgroundColor: colour.surfaceMuted },
                pressed && chosen && { backgroundColor: colour.fieldPressed },
              ]}
            >
              <Text
                variant="body"
                tone={chosen ? 'onField' : 'default'}
                numberOfLines={1}
                style={chosen ? styles.chosen : null}
              >
                {text}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {held === 'custom' ? (
        <Text variant="caption" tone="muted" style={styles.note}>
          Set outside this app, and kept as it is unless you choose another.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  row: { minHeight: WHEEL_ITEM_HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.md },
  chosen: { fontWeight: '700' },
  note: { paddingTop: spacing.sm },
});
