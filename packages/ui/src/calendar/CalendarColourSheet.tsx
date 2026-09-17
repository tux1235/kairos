import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { calendarColourName, calendarColours, radius, spacing } from '../tokens';

export interface CalendarColourSheetProps {
  /** The calendar being coloured. `null` closes the sheet. */
  calendar: { name: string; colour: string } | null;
  onChange: (hex: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
}

/**
 * The colour a calendar is drawn in (FR-13), chosen from the palette.
 *
 * **A swatch is the one place a calendar's colour fills a shape**, and it can, because nothing is
 * set on it: The Borrowed Colour Rule keeps user colour from being a ground behind type, and a disc
 * carries no type. Each is a 26dp disc in a 44dp target.
 *
 * **The chosen swatch wears a collar**: a 2dp ring in the cord around the disc, the same ring that
 * marks today, because selection is tension in this world and a ring is the cord's shape. It is
 * a `radio` with `aria-checked` and the colour's name, and the calendar's name and the colour's
 * name are read in words above the grid, so the choice is never the colour alone (NFR-6).
 *
 * **A press applies at once**, so the board behind the sheet is already redrawn when it closes,
 * and `Done` commits nothing — the working-hours picker's construction. A colour a provider chose
 * off the palette leads the grid as `Current colour` until another is chosen, so opening the sheet
 * can never quietly lose it.
 */
export function CalendarColourSheet({
  calendar,
  onChange,
  onDismiss,
  bottomInset,
}: CalendarColourSheetProps) {
  const colour = useColour();
  if (calendar === null) return null;

  const onPalette = calendarColourName(calendar.colour);
  const swatches = [
    ...(onPalette === null ? [{ name: 'Current colour', hex: calendar.colour }] : []),
    ...calendarColours,
  ];

  return (
    <Sheet
      visible
      title="Colour"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={<Button label="Done" variant="quiet" onPress={onDismiss} />}
    >
      <Text variant="body" tone="muted" style={styles.reading}>
        {`${calendar.name} · ${onPalette ?? 'Custom'}`}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Colour" style={styles.grid}>
        {swatches.map((swatch) => {
          const chosen = swatch.hex.toUpperCase() === calendar.colour.toUpperCase();
          return (
            <Pressable
              key={swatch.name}
              accessibilityRole="radio"
              aria-checked={chosen}
              accessibilityLabel={swatch.name}
              onPress={() => onChange(swatch.hex)}
              style={styles.target}
            >
              <View style={[styles.collar, chosen && { borderColor: colour.accent }]}>
                <View style={[styles.disc, { backgroundColor: swatch.hex }]} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reading: { paddingBottom: spacing.md },
  // Five even columns across the sheet, so ten colours are two full rows that span it, and a
  // current colour off the palette starts a third rather than pushing the grid out of line.
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, paddingBottom: spacing.md },
  // A fifth of the row wide and 44dp tall: never under the floor, even on a 320dp phone.
  target: { width: '20%', height: 44, alignItems: 'center', justifyContent: 'center' },
  collar: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: { width: 26, height: 26, borderRadius: radius.pill },
});
