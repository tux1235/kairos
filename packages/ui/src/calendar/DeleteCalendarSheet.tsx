import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { spacing } from '../tokens';

export interface DeleteCalendarSheetProps {
  /** The calendar whose X was pressed, with how many events go with it. `null` closes the sheet. */
  calendar: { id: string; name: string; count: number } | null;
  onDelete: (calendarId: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The sentence saying which calendars cannot be deleted, and why (#239), or null when every
 * calendar can be. A control that is simply absent for some rows reads as a bug; one that says
 * why reads as a rule.
 */
export function keptCalendarsNote(
  accountCalendar: string | null,
  mirrored: boolean,
): string | null {
  const parts = [
    accountCalendar === null
      ? null
      : `${accountCalendar} is your account’s own calendar, so it stays.`,
    mirrored
      ? 'Calendars from a connected account leave with it: disconnect it in Accounts.'
      : null,
  ].filter((it): it is string => it !== null);
  return parts.length === 0 ? null : parts.join(' ');
}

/**
 * Deleting a calendar somebody made (#239, FR-2), asked from the X on its row (the icons pass,
 * owner, 2026-09-30, #385).
 *
 * **The X chose the calendar; the sheet confirms it.** It used to be a choice list with nothing
 * chosen, because a destructive sheet arriving with a calendar selected was one press from
 * deleting one nobody picked. The row's X is that pick now, made on the calendar itself, so the
 * sheet only has to say what goes.
 *
 * **The action names what goes** — `Delete Test and 3 events` — `ClearCalendarSheet`'s rule, for
 * the same reason: the reader checks the count against the calendar they think they chose. It is
 * `danger`, a ruled outline beside `Cancel`. An empty calendar names only itself.
 *
 * **The sentence says how far it reaches**: a calendar is an account's row, and deleting it
 * deletes it on every device signed in to that account.
 */
export function DeleteCalendarSheet({
  calendar,
  onDelete,
  onDismiss,
  bottomInset,
  topInset,
}: DeleteCalendarSheetProps) {
  if (calendar === null) return null;

  return (
    <Sheet
      visible
      title="Delete calendar"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label={actionLabel(calendar.name, calendar.count)}
            variant="danger"
            onPress={() => onDelete(calendar.id)}
          />
        </>
      }
    >
      <Text variant="body" style={styles.sentence}>
        {reach(calendar.name, calendar.count)}
      </Text>
    </Sheet>
  );
}

function actionLabel(name: string, count: number): string {
  if (count === 0) return `Delete ${name}`;
  return `Delete ${name} and ${count} ${count === 1 ? 'event' : 'events'}`;
}

function reach(name: string, count: number): string {
  if (count === 0) {
    return `This deletes ${name} on every device signed in to your account. It has no events.`;
  }
  const events = count === 1 ? 'its 1 event' : `its ${count} events`;
  return `This deletes ${name} and ${events} on every device signed in to your account. It cannot be undone.`;
}

const styles = StyleSheet.create({
  sentence: { paddingBottom: spacing.sm },
});
