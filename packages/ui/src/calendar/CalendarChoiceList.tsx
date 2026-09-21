import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing, wash } from '../tokens';

export interface CalendarChoiceListProps {
  /** The accessible name prefixed onto every choice: `Calendar, Work`. */
  label: string;
  /** The calendars to offer, already filtered to the writable ones by the caller. */
  calendars: readonly { id: string; name: string; colour: string }[];
  /** The calendar chosen, or `null` for the one the store would pick. */
  value: string | null;
  onChange: (calendarId: string) => void;
}

/**
 * Which calendar an event is in (#236, FR-2), on the editor's docked plane.
 *
 * **A calendar is drawn the way `CalendarList` and `TransferSheet` draw one** — its name beside a
 * 3dp mark in its own colour, never a filled row. The Borrowed Colour Rule is the reason: these
 * hues arrive from user data and from providers, cannot promise 4.5:1 behind a label, and a
 * column of ten filled rows would put ten competing hues beside the one blue that means
 * something here.
 *
 * **A chosen row is a loaded member**, the same `field` wash every chosen row on this plane
 * takes, so selection is carried by ground and weight rather than by the calendar's own colour —
 * which is already spoken for as identity.
 *
 * **There is no zero.** `Colour` has one because "the calendar's" is a real answer distinct from
 * any colour; here the equivalent would be "whichever the store picks", which is not a choice a
 * reader can hold — an event on a calendar they cannot name is the thing this row exists to fix.
 * Until one is chosen the row reads `Default` and no member is loaded.
 */
export function CalendarChoiceList({ label, calendars, value, onChange }: CalendarChoiceListProps) {
  const colour = useColour();

  return (
    <ScrollView
      accessibilityRole="radiogroup"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}>
        {calendars.map((calendar, index) => {
          const chosen = calendar.id === value;
          return (
            <Pressable
              key={calendar.id}
              accessibilityRole="radio"
              aria-checked={chosen}
              accessibilityLabel={`${label}, ${calendar.name}`}
              onPress={() => {
                if (!chosen) onChange(calendar.id);
              }}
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
              <View style={[styles.mark, { backgroundColor: calendar.colour }]} />
              <Text
                variant="body"
                tone={chosen ? 'onField' : 'default'}
                numberOfLines={1}
                style={[styles.name, chosen ? styles.chosen : null]}
              >
                {calendar.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // `RepeatList`'s group: hairlines divide the rows, one rule closes the set.
  group: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  // `CalendarList`'s mark: 3dp, one body line tall, never a ground.
  mark: { width: 3, height: 20 },
  name: { flex: 1 },
  chosen: { fontWeight: '700' },
});
