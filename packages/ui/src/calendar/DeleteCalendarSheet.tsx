import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { spacing } from '../tokens';
import { CalendarChoiceList } from './CalendarChoiceList';

export interface DeleteCalendarSheetProps {
  visible: boolean;
  /**
   * The calendars that may be deleted, already filtered by the caller, each with how many events
   * go with it. `account` is `CalendarChoiceList`'s, read only where two names collide (#250).
   */
  calendars: readonly {
    id: string;
    name: string;
    colour: string;
    account?: string | null;
    count: number;
  }[];
  /** Why the calendars not listed are not (`keptCalendarsNote`), or null when none are missing. */
  note: string | null;
  onDelete: (calendarId: string) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The sentence saying which calendars cannot be deleted here, and why (#239), or null when every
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
 * Deleting a calendar somebody made (#239, FR-2), from Settings -> Calendar.
 *
 * **Choose, then confirm, in one sheet.** The list is `CalendarChoiceList`, the editor's own, so
 * a calendar is drawn and announced the way it is everywhere else; nothing is chosen when the
 * sheet opens, because a destructive sheet that arrives with a calendar already selected is one
 * press from deleting a calendar nobody picked.
 *
 * **The action names what goes** — `Delete Test and 3 events` — `ClearCalendarSheet`'s rule, for
 * the same reason: the reader checks the count against the calendar they think they chose. It is
 * `danger`, a ruled outline beside `Cancel`, and disabled until there is a choice. An empty
 * calendar names only itself; `and 0 events` is a clause about nothing.
 *
 * **The sentence says how far it reaches**, as `ClearCalendarSheet`'s does: a calendar is an
 * account's row, and deleting it deletes it on every device signed in to that account. Only
 * signed-in phones offer this, so there is no `held` or `device` wording to choose between.
 *
 * **What is not listed is said** (`note`), under the list it would otherwise be missing from.
 */
export function DeleteCalendarSheet({
  visible,
  calendars,
  note,
  onDelete,
  onDismiss,
  bottomInset,
  topInset,
}: DeleteCalendarSheetProps) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = calendars.find((it) => it.id === chosenId) ?? null;

  const close = () => {
    setChosenId(null);
    onDismiss();
  };

  return (
    <Sheet
      visible={visible}
      title="Delete a calendar"
      onDismiss={close}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={close} />
          <Button
            label={chosen === null ? 'Delete' : actionLabel(chosen.name, chosen.count)}
            variant="danger"
            disabled={chosen === null}
            onPress={() => {
              if (chosen === null) return;
              onDelete(chosen.id);
              setChosenId(null);
            }}
          />
        </>
      }
    >
      <CalendarChoiceList
        label="Calendar"
        calendars={calendars}
        value={chosenId}
        onChange={setChosenId}
      />
      {note === null ? null : (
        <Text variant="caption" tone="muted" style={styles.note}>
          {note}
        </Text>
      )}
      {chosen === null ? null : (
        <Text variant="body" style={styles.sentence}>
          {reach(chosen.name, chosen.count)}
        </Text>
      )}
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
  note: { paddingTop: spacing.sm },
  sentence: { paddingTop: spacing.md, paddingBottom: spacing.sm },
});
