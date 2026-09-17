import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { calendarColourName, spacing } from '../tokens';
import { ColourPalette } from './ColourPalette';

export interface CalendarColourSheetProps {
  /** The calendar being coloured. `null` closes the sheet. */
  calendar: { name: string; colour: string } | null;
  onChange: (hex: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
}

/**
 * The colour a calendar is drawn in (FR-13), chosen from the palette (`ColourPalette`, which the
 * editor shares for an event's own colour).
 *
 * The calendar's name and the colour's name are read in words above the grid, so the choice is
 * never the colour alone (NFR-6).
 *
 * **A press applies at once**, so the board behind the sheet is already redrawn when it closes,
 * and `Done` commits nothing — the working-hours picker's construction.
 */
export function CalendarColourSheet({
  calendar,
  onChange,
  onDismiss,
  bottomInset,
}: CalendarColourSheetProps) {
  if (calendar === null) return null;

  return (
    <Sheet
      visible
      title="Colour"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={<Button label="Done" variant="quiet" onPress={onDismiss} />}
    >
      <Text variant="body" tone="muted" style={styles.reading}>
        {`${calendar.name} · ${calendarColourName(calendar.colour) ?? 'Custom'}`}
      </Text>
      <ColourPalette value={calendar.colour} onChange={onChange} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reading: { paddingBottom: spacing.md },
});
