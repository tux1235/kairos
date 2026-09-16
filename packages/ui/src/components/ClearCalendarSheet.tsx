import { StyleSheet } from 'react-native';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { spacing } from '../tokens';

/**
 * Where the events being cleared are kept, which decides what clearing them reaches.
 *
 * `device` and `browser` are a calendar with no account. `account` is signed in, and the
 * deletions replicate. `held` is an account's calendar kept on a signed-out phone (#106): the
 * deletions wait in the queue for the next sign-in by that account.
 */
export type ClearReach = 'device' | 'browser' | 'account' | 'held';

export interface ClearCalendarSheetProps {
  visible: boolean;
  /** How many events are about to go. The action names it. */
  count: number;
  reach: ClearReach;
  onConfirm: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The confirmation in front of deleting every event at once, from Settings.
 *
 * **The action names the number.** `Delete 46 events` rather than `Clear` or `OK`: the reader
 * checks the count against the calendar they think they have, and a control that says what it
 * does is the only confirmation that is not a reflex press. It is `danger` — a ruled outline, the
 * way every destructive control here is stated rather than amplified — and it sits in the footer
 * beside `Cancel`, where the editor's own Delete sits.
 *
 * **The sentence says where they go from**, because that is the part a reader cannot see: on a
 * signed-in phone clearing reaches every device on the account, and that is the difference between
 * tidying a phone and emptying a calendar somebody else is reading.
 */
export function ClearCalendarSheet({
  visible,
  count,
  reach,
  onConfirm,
  onDismiss,
  bottomInset,
  topInset,
}: ClearCalendarSheetProps) {
  return (
    <Sheet
      visible={visible}
      title="Clear calendar"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label={count === 1 ? 'Delete 1 event' : `Delete ${count} events`}
            variant="danger"
            onPress={onConfirm}
          />
        </>
      }
    >
      <Text variant="body" style={styles.sentence}>
        {REACH[reach]}
      </Text>
    </Sheet>
  );
}

const REACH: Record<ClearReach, string> = {
  device: 'This deletes every event on this phone. It cannot be undone.',
  browser: 'This deletes every event in this browser. It cannot be undone.',
  account:
    'This deletes every event in your account, on every device signed in to it. It cannot be undone.',
  held: 'This deletes every event on this phone now, and from the account the next time it signs in here. It cannot be undone.',
};

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
});
