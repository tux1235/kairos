import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { spacing } from '../tokens';

export interface TaskGroupSheetProps {
  /**
   * The group whose Edit was pressed, with how many tasks are in it, done ones included. `null`
   * closes the sheet. The caller keys this by the group's id, so a second group opens on its name.
   */
  group: { id: string; name: string; count: number } | null;
  /** A new name, trimmed, only when it differs from the old one and is not empty. */
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * A task group's own sheet (#537, ADR-028), opened from `Edit` on its head on the Tasks tab.
 *
 * **Renaming** is the Name field and Save, held back while the name is empty: a group needs a name,
 * and the server refuses a blank one. **Deleting** is the ruled `danger` button at the foot, which
 * asks in this same sheet rather than stacking a second (Sheets: a choice opens in place). The
 * question says what happens to the tasks, because that is what a person deleting a group worries
 * about: **they stay**, under their dates (the owner's decision on #537). The action names the
 * group, `DeleteCalendarSheet`'s rule, so the reader checks it against the one they meant.
 */
export function TaskGroupSheet(props: TaskGroupSheetProps) {
  if (props.group === null) return null;
  return <Editing {...props} group={props.group} />;
}

function Editing({
  group,
  onRename,
  onDelete,
  onDismiss,
  bottomInset,
  topInset,
}: TaskGroupSheetProps & { group: NonNullable<TaskGroupSheetProps['group']> }) {
  const [name, setName] = useState(group.name);
  const [deleting, setDeleting] = useState(false);
  const trimmed = name.trim();

  if (deleting) {
    return (
      <Sheet
        visible
        title="Delete group"
        onDismiss={onDismiss}
        bottomInset={bottomInset}
        topInset={topInset}
        footer={
          <>
            <View style={styles.pair}>
              <Button label="Cancel" variant="quiet" onPress={() => setDeleting(false)} />
              <Button
                label={`Delete ${group.name}`}
                variant="danger"
                onPress={() => onDelete(group.id)}
              />
            </View>
          </>
        }
      >
        <Text variant="body" style={styles.sentence}>
          {taskGroupDeleteNote(group.count)}
        </Text>
      </Sheet>
    );
  }

  return (
    <Sheet
      visible
      title="Edit group"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <View style={styles.deleteSlot}>
            <Button label="Delete" variant="danger" onPress={() => setDeleting(true)} />
          </View>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label="Save"
            disabled={trimmed === ''}
            onPress={() => {
              if (trimmed !== group.name) onRename(group.id, trimmed);
              onDismiss();
            }}
          />
        </>
      }
    >
      <Field label="Name" last>
        <TextField label="Name" value={name} onChange={setName} placeholder={group.name} />
      </Field>
    </Sheet>
  );
}

export interface NewTaskGroupSheetProps {
  visible: boolean;
  /** The name, trimmed and not empty. */
  onMake: (name: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * A new task group, made from the Tasks tab (owner, 2026-10-10, #591): before, a group could be
 * made only from inside a task. Edit group's sheet without Delete: a Name, and `Make` held back
 * while it is empty. The group is drawn as an empty head, and tasks are filed into it from their
 * sheets. A name a group already has makes nothing (the store's rule, as typing one in a task's
 * Group list picks that group).
 *
 * **A typed name is kept until a group is made from it** (#649), as the sign-in sheet keeps a typed
 * address: a tap on the board above the sheet closed it and lost the name, the complaint #591 was
 * about ("it cancels too easily"). Open it again and the name is there.
 */
export function NewTaskGroupSheet({ visible, ...props }: NewTaskGroupSheetProps) {
  const [name, setName] = useState('');
  if (!visible) return null;
  return <Making {...props} name={name} setName={setName} />;
}

function Making({
  onMake,
  onDismiss,
  bottomInset,
  topInset,
  name,
  setName,
}: Omit<NewTaskGroupSheetProps, 'visible'> & { name: string; setName: (name: string) => void }) {
  const trimmed = name.trim();
  const make = () => {
    if (trimmed === '') return;
    onMake(trimmed);
    setName('');
    onDismiss();
  };
  return (
    <Sheet
      visible
      title="New group"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label="Make" disabled={trimmed === ''} onPress={make} />
        </>
      }
    >
      <Field label="Name" last>
        <TextField label="Name" value={name} onChange={setName} placeholder="Make a group" />
      </Field>
    </Sheet>
  );
}

/** What the delete question says becomes of the group's tasks. */
export function taskGroupDeleteNote(count: number): string {
  if (count === 0) return 'It has no tasks.';
  if (count === 1) return 'Its 1 task stays in Tasks, under its date.';
  return `Its ${count} tasks stay in Tasks, under their dates.`;
}

const styles = StyleSheet.create({
  deleteSlot: { marginRight: 'auto' },
  // Cancel and Save stay together, and go under Delete when the three don't fit a line (#647).
  pair: { flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
  sentence: { paddingBottom: spacing.sm },
});
