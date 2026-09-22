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
  /**
   * The address that account is signed in as, when it has one (#211). The sentence opens with
   * it, because with two accounts on one provider the title alone does not say which is going.
   */
  email: string | null;
  onConfirm: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The confirmation in front of disconnecting a calendar account (#165).
 *
 * **The sentence says only what is true today**, and what is true changed under it: #212 made
 * disconnecting delete the calendars the account brought rather than leave them on the board
 * unsynced (`deleteConnectionCalendars`, the product decision recorded on the issue). This says
 * so. Losing events off the board is precisely what a reader is weighing here, and the sentence
 * that promised they would stay was written before the server stopped keeping them.
 *
 * **The title names the provider; the sentence names the account.** A long address in a 22px
 * title is a line that wraps or truncates, and truncating the one word that says which account
 * is going is the worst place in the sheet to lose. The sentence has the room.
 */
export function DisconnectSheet({
  visible,
  provider,
  email,
  onConfirm,
  onDismiss,
  bottomInset,
  topInset,
}: DisconnectSheetProps) {
  const name = PROVIDER_NAME[provider];
  const subject = email === null ? `This ${name} account` : email;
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
        {`${subject} stops syncing with Kairos, and the calendars it brought are removed from your board. Nothing is deleted from ${name} — connect it again to bring them back.`}
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
});
