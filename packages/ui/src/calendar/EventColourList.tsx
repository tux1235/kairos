import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';
import { ColourPalette } from './ColourPalette';

/** What the zero reads, on the plane and on the editor's row. */
export const CALENDAR_COLOUR = 'Calendar colour';

export interface EventColourListProps {
  /** The accessible name prefixed onto every choice: `Colour, Green`. */
  label: string;
  /** The event's own colour, or `null` for its calendar's. */
  value: string | null;
  /** The calendar's colour, drawn on the zero so it says which colour "the calendar's" is. */
  calendarColour: string;
  onChange: (ownColour: string | null) => void;
}

/**
 * An event's own colour (FR-13, ADR-010): its calendar's, or one from the palette.
 *
 * **`Calendar colour` is the list's zero**, the way `None` is on the alerts and `Never` on Repeat:
 * not a peer of the ten, because it is not a colour but "no colour of its own", which keeps
 * following the calendar if the calendar's changes. It is a row rather than an eleventh disc for
 * that reason — a disc in Blue beside the palette's Blue would be two identical choices that mean
 * different things. Chosen, it wears `ChoiceMark`'s ring like every single choice (#350); the disc on
 * it shows which colour the calendar's is, and the words say it is the calendar's.
 *
 * Below it is the palette the calendar colour sheet uses (`ColourPalette`), in the same
 * radiogroup, so a screen reader hears one choice of eleven rather than two groups.
 */
export function EventColourList({ label, value, calendarColour, onChange }: EventColourListProps) {
  const colour = useColour();
  const zero = value === null;

  return (
    <ColourPalette
      label={label}
      value={value}
      onChange={onChange}
      leading={
        <View style={[styles.group, { borderColor: colour.border }]}>
          <Pressable
            accessibilityRole="radio"
            aria-checked={zero}
            accessibilityLabel={label + ', ' + CALENDAR_COLOUR}
            onPress={() => {
              if (!zero) onChange(null);
            }}
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: colour.surfaceMuted },
            ]}
          >
            <ChoiceMark kind="one" chosen={zero} />
            <View style={[styles.disc, { backgroundColor: calendarColour }]} />
            <Text variant="body" numberOfLines={1} style={zero ? styles.chosen : null}>
              {CALENDAR_COLOUR}
            </Text>
          </Pressable>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  // `RepeatList`'s group, holding one row, with the palette's first row a step below it.
  // Hairline rows straight on the paper, a rule above and below the set (#507): no plate.
  group: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    marginBottom: spacing.md,
  },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  // A swatch at the size of a line of body type: it names a colour and is not one to press.
  disc: { width: 14, height: 14, borderRadius: radius.pill },
  chosen: { fontWeight: '700' },
});
