import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { calendarColourName, calendarColours, spacing } from '../tokens';
import { ColourPalette } from './ColourPalette';

export interface NewCalendarSheetProps {
  visible: boolean;
  /** The names already taken, so the sheet can say when one is being reused. */
  existingNames: readonly string[];
  onCreate: (name: string, colour: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/** `0001_init.sql`'s own default, so a calendar made here opens on the same colour one made
 *  anywhere else does. */
const DEFAULT_COLOUR = calendarColours[0].hex;

/**
 * A calendar of this account's own (#236, FR-2), made from Settings -> Calendar.
 *
 * **Name and colour are settled together, in that order**, because a calendar is the thing
 * `Colour`'s zero defers to: an event reading `Calendar colour` is reading this choice, so
 * leaving the colour to a second visit would create the calendar in a blue the reader never
 * chose and then ask them to find it again. `ColourPalette` is the same grid
 * `CalendarColourSheet` and the editor use — one palette, three places.
 *
 * **The action names the calendar** — `Create Reading group` — the rule `ClearCalendarSheet` set
 * and `TransferSheet` repeats. It is disabled until there is a name, because a calendar with no
 * name is a row the list cannot draw.
 *
 * **A duplicate name is said, not refused.** Two calendars may legitimately share one (a personal
 * and a work "Training"), and `0001_init.sql` puts no uniqueness on it; what the reader needs is
 * to know before pressing, not to be stopped.
 */
export function NewCalendarSheet({
  visible,
  existingNames,
  onCreate,
  onDismiss,
  bottomInset,
  topInset,
}: NewCalendarSheetProps) {
  const [name, setName] = useState('');
  const [colour, setColour] = useState<string>(DEFAULT_COLOUR);

  const trimmed = name.trim();
  const taken = existingNames.some((it) => it.toLowerCase() === trimmed.toLowerCase());

  const close = () => {
    setName('');
    setColour(DEFAULT_COLOUR);
    onDismiss();
  };

  return (
    <Sheet
      visible={visible}
      title="New calendar"
      onDismiss={close}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={close} />
          <Button
            label={trimmed === '' ? 'Create' : `Create ${trimmed}`}
            disabled={trimmed === ''}
            onPress={() => {
              onCreate(trimmed, colour);
              setName('');
              setColour(DEFAULT_COLOUR);
            }}
          />
        </>
      }
    >
      <Field label="Name">
        <TextField label="Name" value={name} onChange={setName} placeholder="Reading group" />
      </Field>

      {/* The colour is read in words beside the grid, never carried by the swatch alone (NFR-6) —
          `CalendarColourSheet`'s own line, which is where a reader has met this pair before. */}
      <Text variant="body" tone="muted" style={styles.reading}>
        {taken
          ? `A calendar is already called ${trimmed}. · ${calendarColourName(colour) ?? 'Custom'}`
          : (calendarColourName(colour) ?? 'Custom')}
      </Text>
      <ColourPalette value={colour} onChange={setColour} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reading: { paddingTop: spacing.md, paddingBottom: spacing.sm },
});
