import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { PickerPlane } from '../calendar/EventEditor';
import { spacing } from '../tokens';
import type { Offer } from './plans';

export interface OfferSheetProps {
  visible: boolean;
  offer: Offer;
  /** Closes the offer and opens Settings › Plans. */
  onSeePlans: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * The offer where a limit is met (#717, owner through `shape`, 2026-10-19): a third account, an
 * 11th person, the radar.
 *
 * **It rises only from a press**, never on launch, and it undoes nothing: Not now leaves the task
 * where it was, the roster keeping its names. The title says what was met and the sentence the
 * plan that lifts it. See plans is the one loaded control because going to the plans is what the
 * sheet is for; there is nothing to buy here.
 */
export function OfferSheet({
  visible,
  offer,
  onSeePlans,
  onDismiss,
  bottomInset,
  topInset,
}: OfferSheetProps) {
  return (
    <Sheet
      visible={visible}
      title={offer.title}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={
        <>
          <Button label="Not now" variant="quiet" onPress={onDismiss} />
          <Button label="See plans" onPress={onSeePlans} />
        </>
      }
    >
      <Text variant="body" style={styles.sentence}>
        {offer.sentence}
      </Text>
    </Sheet>
  );
}

export interface OfferPlaneProps {
  /** What the row behind it sets, as every pop-up's head says (`Free time`); one caps line. */
  title: string;
  offer: Offer;
  onSeePlans: () => void;
  onDismiss: () => void;
}

/**
 * The same offer on a pop-up, for a limit met inside a sheet (free time, on Show): a second sheet
 * never stacks on the first (#657). The head is the pop-up's own, naming the row, with Not now as
 * its way out; the offer's title would be cut on one caps line, and the sentence says the plan.
 */
export function OfferPlane({ title, offer, onSeePlans, onDismiss }: OfferPlaneProps) {
  return (
    <PickerPlane title={title} doneLabel="Not now" onDone={onDismiss}>
      <Text variant="body" style={styles.sentence}>
        {offer.sentence}
      </Text>
      <View style={styles.action}>
        <Button label="See plans" onPress={onSeePlans} />
      </View>
    </PickerPlane>
  );
}

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
  action: { alignItems: 'flex-end', paddingTop: spacing.sm, paddingBottom: spacing.md },
});
