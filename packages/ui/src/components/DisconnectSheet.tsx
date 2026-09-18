import { StyleSheet } from 'react-native';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { PROVIDER_NAME, type AccountProvider } from './AccountList';
import { spacing } from '../tokens';

export interface DisconnectSheetProps {
  visible: boolean;
  /** The provider of the account being disconnected. The action and the sentence name it. */
  provider: AccountProvider;
  onConfirm: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The confirmation in front of disconnecting a calendar account (#165).
 *
 * **The sentence says only what is true today.** Disconnecting stops the sync; the calendars it
 * brought stay on the board, no longer updated, because the server keeps them (#212). When that
 * changes, this sentence changes with it. Nothing is deleted at the provider either way, and that
 * is the part a reader worries about, so it is said.
 */
export function DisconnectSheet({
  visible,
  provider,
  onConfirm,
  onDismiss,
  bottomInset,
  topInset,
}: DisconnectSheetProps) {
  const name = PROVIDER_NAME[provider];
  return (
    <Sheet
      visible={visible}
      title={`Disconnect ${name}`}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label={`Disconnect ${name}`} variant="danger" onPress={onConfirm} />
        </>
      }
    >
      <Text variant="body" style={styles.sentence}>
        {`Kairos stops syncing with this ${name} account. Its calendars stay on your board but no longer update, and nothing is deleted from ${name}.`}
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
});
