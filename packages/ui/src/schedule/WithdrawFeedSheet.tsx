import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { spacing } from '../tokens';

export interface WithdrawFeedSheetProps {
  visible: boolean;
  busy: boolean;
  /** Why the last attempt did not withdraw, in words meant for a person. */
  error: string | null;
  onConfirm: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The confirmation in front of withdrawing a published feed (#365), `DisconnectSheet`'s
 * construction. It cannot be undone: the next publish makes a new link (ADR-023), and everyone
 * who has the old one would have to be sent the new one.
 */
export function WithdrawFeedSheet({
  visible,
  busy,
  error,
  onConfirm,
  onDismiss,
  bottomInset,
  topInset,
}: WithdrawFeedSheetProps) {
  return (
    <Sheet
      visible={visible}
      title="Withdraw the feed"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label={busy ? 'Withdrawing…' : 'Withdraw'}
            variant="danger"
            disabled={busy}
            onPress={onConfirm}
          />
        </>
      }
    >
      <Text variant="body" style={styles.sentence}>
        The link stops working for everyone who has it, and subscribed calendars stop getting
        updates. Publishing again makes a new link.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
});
