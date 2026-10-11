import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { TextField } from '../components/TextField';
import { spacing } from '../tokens';

/** One room as the sheet edits it, as typed. */
export interface RoomSheetValue {
  name: string;
  /** What a session asks for by name: `Exam hall`, `Gym`. */
  kind: string;
  /** As typed. The screen reads it as a whole number of seats. */
  seats: string;
}

export interface RoomSheetProps {
  visible: boolean;
  isNew: boolean;
  value: RoomSheetValue;
  onChange: (value: RoomSheetValue) => void;
  onSave: () => void;
  onDelete: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * One room of a Schedule Job (#362). A session names a **kind** rather than a room, and the
 * solver picks which room of that kind it gets — so two exam halls are two rows of one kind.
 */
export function RoomSheet({
  visible,
  isNew,
  value,
  onChange,
  onSave,
  onDelete,
  onDismiss,
  bottomInset,
  topInset,
}: RoomSheetProps) {
  return (
    <Sheet
      visible={visible}
      title={isNew ? 'New room' : 'Edit room'}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          {isNew ? null : (
            <View style={styles.deleteSlot}>
              <Button label="Delete" variant="danger" onPress={onDelete} />
            </View>
          )}
          <View style={styles.pair}>
            <Button label="Cancel" variant="quiet" onPress={onDismiss} />
            <Button label="Save" onPress={onSave} />
          </View>
        </>
      }
    >
      <Field label="Name">
        <TextField
          label="Name"
          value={value.name}
          onChange={(name) => onChange({ ...value, name })}
          placeholder="Hall A"
        />
      </Field>
      <Field label="Kind">
        <TextField
          label="Kind"
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind })}
          placeholder="Exam hall"
        />
      </Field>
      <Field label="Seats" last>
        <TextField
          label="Seats"
          kind="number"
          value={value.seats}
          onChange={(seats) => onChange({ ...value, seats })}
          placeholder="60"
        />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  deleteSlot: { marginRight: 'auto' },
  // Cancel and Save stay together, and go under Delete when the three don't fit a line (#647).
  pair: { flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
});
