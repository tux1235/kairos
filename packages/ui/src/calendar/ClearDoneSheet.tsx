import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { spacing } from '../tokens';

export interface ClearDoneSheetProps {
  visible: boolean;
  /** How many done tasks are about to go. The action names it. */
  count: number;
  onConfirm: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The confirmation in front of clearing the Tasks tab's Done group (#535), `ClearCalendarSheet`'s
 * pattern: **the action names the number** (`Delete 3 tasks`), in `danger`, beside `Cancel`.
 */
export function ClearDoneSheet({
  visible,
  count,
  onConfirm,
  onDismiss,
  bottomInset,
  topInset,
}: ClearDoneSheetProps) {
  return (
    <Sheet
      visible={visible}
      title="Clear done tasks"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label={count === 1 ? 'Delete 1 task' : `Delete ${count} tasks`}
            variant="danger"
            onPress={onConfirm}
          />
        </>
      }
    >
      <Text variant="body" style={styles.sentence}>
        This deletes every done task, an event’s as well as your own. It cannot be undone.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
});
