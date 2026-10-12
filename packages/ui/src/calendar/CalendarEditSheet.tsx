import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { calendarColourName, spacing } from '../tokens';
import { ColourPalette } from './ColourPalette';

export interface CalendarEditSheetProps {
  /**
   * The calendar being edited. `null` closes the sheet. `renamable` is a calendar made in the app
   * (#385): a mirrored calendar's name is its provider's, and the account's own is its account's.
   */
  calendar: { name: string; colour: string; renamable: boolean; overlay: boolean } | null;
  onChange: (hex: string) => void;
  /** Draw it as somebody else's schedule, or as the person's own again (#655). */
  onOverlayChange: (overlay: boolean) => void;
  /** A new name, trimmed, only when it differs from the old one and is not empty. */
  onRename: (name: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
}

/**
 * A calendar's own settings (FR-13, FR-2), opened from its row's pencil (the icons pass, #385).
 *
 * **The colour** is chosen from the palette (`ColourPalette`, which the editor shares for an
 * event's own colour), read in words above the grid so the choice is never the colour alone
 * (NFR-6), and **applied at once**, so the board behind the sheet is already redrawn when it
 * closes — the working-hours picker's construction.
 *
 * **The name** is offered only for a calendar made in the app, and **committed when the sheet
 * closes**, not per key: a name is one change, and a write per key would queue a sync per letter.
 * Left empty it keeps the old name, which the sheet says before it happens rather than after.
 * Where the name is not offered, the sheet says which calendars can be renamed.
 *
 * **Overlay** (#655, ADR-033) turns any calendar into somebody else's schedule and back, applied
 * at once like the colour: an overlay draws as a track and is never a clash or busy time.
 */
export function CalendarEditSheet(props: CalendarEditSheetProps) {
  if (props.calendar === null) return null;
  // The caller keys this by the calendar's id, so a second calendar opens on its own name.
  return <Editing {...props} calendar={props.calendar} />;
}

function Editing({
  calendar,
  onChange,
  onOverlayChange,
  onRename,
  onDismiss,
  bottomInset,
}: CalendarEditSheetProps & { calendar: NonNullable<CalendarEditSheetProps['calendar']> }) {
  const [name, setName] = useState(calendar.name);
  const trimmed = name.trim();
  const colourName = calendarColourName(calendar.colour) ?? 'Custom';

  const close = () => {
    if (calendar.renamable && trimmed !== '' && trimmed !== calendar.name) onRename(trimmed);
    onDismiss();
  };

  return (
    <Sheet
      visible
      title="Edit calendar"
      onDismiss={close}
      bottomInset={bottomInset}
      footer={<Button label="Done" variant="quiet" onPress={close} />}
    >
      {calendar.renamable ? (
        <>
          <Field label="Name">
            <TextField label="Name" value={name} onChange={setName} placeholder={calendar.name} />
          </Field>
          {trimmed === '' ? (
            <Text variant="caption" tone="muted" style={styles.note}>
              {`A calendar needs a name. Left empty, it stays ${calendar.name}.`}
            </Text>
          ) : null}
          <Text variant="body" tone="muted" style={styles.reading}>
            {colourName}
          </Text>
        </>
      ) : (
        <>
          <Text variant="body" tone="muted">
            {`${calendar.name} · ${colourName}`}
          </Text>
          <Text variant="caption" tone="muted" style={styles.reading}>
            Only a calendar made in Kairos can be renamed.
          </Text>
        </>
      )}
      <ColourPalette value={calendar.colour} onChange={onChange} />
      <Field
        label="Overlay"
        below={
          <Text variant="caption" tone="muted">
            Draws it as somebody else’s schedule, beside your events. It is never a clash or busy
            time.
          </Text>
        }
      >
        <Switch label="Overlay" value={calendar.overlay} onChange={onOverlayChange} />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: spacing.xs },
  reading: { paddingTop: spacing.sm, paddingBottom: spacing.md },
});
