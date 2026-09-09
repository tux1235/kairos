import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { WHEEL_HEIGHT, WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing, wash } from '../tokens';
import { formatAlert, toggleAlert } from './alerts';

export interface AlertListProps {
  /**
   * The accessible name of the set, prefixed onto every row: `Alerts, 30 minutes before`.
   *
   * The same construction `Wheel` uses on its rows, and for the same reason — a row of a picker
   * has to say which picker it belongs to, because a screen reader meets it on its own.
   */
  label: string;
  /** The offsets offered, in order. `alertOffsets(allDay, startHour)`. */
  offsets: readonly number[];
  /** The offsets currently on the event. */
  value: readonly number[];
  onChange: (alerts: number[]) => void;
  /** Which list this is. It decides how a row reads, not which rows there are. */
  allDay: boolean;
  locale?: string;
}

/**
 * The alerts an event carries, chosen from the ones it may carry (FR-6).
 *
 * **A list rather than a wheel, because an event may have several alerts.** A wheel rests on one
 * value; the whole of FR-6's first clause is that a person can ask to be told twice. So the
 * control is the one shape in this world that can hold more than one answer at a time, and the
 * rows behave like the wheel's do — 44dp, every one of them a button, because a picker only a
 * finger can spin is a picker a screen reader cannot reach.
 *
 * **A chosen row is a loaded member**, the `field` plate washed along its load with `onField`
 * ink — the same "this one is on" the segmented control's live cell and the switch already use.
 * Not the wheel's accent band: a band marks *the* resting row, and two of them stacked on
 * adjacent rows would read as one thick rule around a group rather than as two choices. State
 * is carried by ground, by weight and by `aria-checked` — never by colour alone (NFR-6).
 *
 * It is capped at the wheel's own height and scrolls past it, so the docked plane it sits on is
 * the same size whichever picker is open, and the form behind it does not resize under the
 * reader when they move between rows.
 */
export function AlertList({ label, offsets, value, onChange, allDay, locale }: AlertListProps) {
  const colour = useColour();
  const reading = { allDay, locale };

  // The empty set, which is a state of the whole list rather than one of its rows.
  const none = value.length === 0;

  return (
    <View style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}>
      <ScrollView>
        {/* **The list's zero, and not a peer of its offsets.** Unticking every row has always
            produced the empty set and the row behind has always read it back as `None` — so the
            state existed and only the way to see it or reach it did not (device pass,
            2026-09-09). It is closed off from the offsets with the 2dp `borderStrong` rod rather
            than the hairline that divides them, because a hairline separates peers and "no
            alerts" is not a peer of "10 minutes before"; and it is drawn as a loaded member when
            it holds, because "on" is one idea in this world and None-is-on should look no
            different from ten-minutes-is-on.

            Not a tick row: a checkbox that cannot be unticked is a lie about what it is, and
            unticking None would have no meaning to give. Not a `Clear` button either — an action
            performs the state without ever showing it, and the invisible state was the finding. */}
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={none}
          accessibilityLabel={label + ', None'}
          // A no-op when it already holds, which is what its own pressed ground says back.
          onPress={() => onChange([])}
          style={({ pressed }) => [
            styles.row,
            styles.none,
            { borderBottomColor: colour.borderStrong },
            none && { backgroundColor: colour.field, ...wash(colour.field, colour.fieldLift) },
            pressed && !none && { backgroundColor: colour.surfaceMuted },
            pressed && none && { backgroundColor: colour.fieldPressed },
          ]}
        >
          <Text
            variant="body"
            tone={none ? 'onField' : 'default'}
            numberOfLines={1}
            style={none ? styles.chosen : null}
          >
            None
          </Text>
        </Pressable>

        {offsets.map((offset, index) => {
          const chosen = value.includes(offset);
          const text = formatAlert(offset, reading);
          return (
            <Pressable
              key={offset}
              accessibilityRole="checkbox"
              // `aria-checked` rather than `accessibilityState`, the same way `Segmented`
              // carries selection: `react-native-web` drops some of that state silently, and
              // the one channel a screen reader has here is not a good place to find out.
              aria-checked={chosen}
              accessibilityLabel={label + ', ' + text}
              onPress={() => onChange(toggleAlert(value, offset))}
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // The wheel group's own construction: the sheet's paper inside a hairline, capped at the
  // height of a wheel so one plane is not taller than another.
  group: {
    borderWidth: 1,
    borderRadius: radius.sm,
    // So a chosen row's plate takes the group's corner instead of squaring it off.
    overflow: 'hidden',
    maxHeight: WHEEL_HEIGHT,
  },
  row: { minHeight: WHEEL_ITEM_HEIGHT, justifyContent: 'center', paddingHorizontal: spacing.md },
  // The rod, not a hairline: this is where the list's zero ends and its choices begin.
  none: { borderBottomWidth: 2 },
  chosen: { fontWeight: '700' },
});
