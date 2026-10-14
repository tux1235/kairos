import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { spacing } from '../tokens';

export interface PublishSheetProps {
  visible: boolean;
  /** The rank being published, or `null` when the job has only the one schedule. */
  rank: number | null;
  /**
   * The rank subscribers have now, when a feed is live: publishing moves their events rather than
   * starting a feed.
   */
  replacing: number | null;
  /** The calendar's name as subscribers will see it. Held by the screen, so a republish keeps it. */
  name: string;
  onChangeName: (name: string) => void;
  /** A publish is in flight. The action holds still until it ends. */
  busy: boolean;
  /** Why the last attempt did not publish, in words meant for a person. */
  error: string | null;
  onPublish: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Publishing a schedule (#365, D-3; owner, through Impeccable `shape`, 2026-10-04): the solution
 * on screen becomes the feed people subscribe to in the calendar app they already use.
 *
 * **One field, the calendar's name**, because it is what a subscriber's calendar list will call
 * it. It starts as the job's name, from When (#688). Left blank, the feed reads `Kairos schedule`,
 * which the placeholder says.
 *
 * **One sentence saying what goes out**, since the feed is public to anyone with its link: every
 * session with its room, never people's names (ADR-023). Republishing says instead what
 * subscribers will see happen — their events move, and the link they have keeps working.
 */
export function PublishSheet({
  visible,
  rank,
  replacing,
  name,
  onChangeName,
  busy,
  error,
  onPublish,
  onDismiss,
  bottomInset,
  topInset,
}: PublishSheetProps) {
  const which = rank === null ? 'this schedule' : `schedule ${rank}`;
  return (
    <Sheet
      visible={visible}
      title={`Publish ${which}`}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label={busy ? 'Publishing…' : 'Publish'} disabled={busy} onPress={onPublish} />
        </>
      }
    >
      <Text variant="body" style={styles.lead}>
        {replacing === null
          ? 'Every session goes into one feed, with its room; people’s names never do. Anyone with the link can subscribe in their own calendar app, without Kairos.'
          : rank === replacing
            ? 'Subscribers get this schedule again under the name below. The link stays the same.'
            : `Everyone subscribed sees their events move to ${which}. The link stays the same.`}
      </Text>
      <Field label="Calendar name" last>
        <TextField
          label="Calendar name"
          value={name}
          onChange={onChangeName}
          placeholder="Kairos schedule"
        />
      </Field>
      <Text variant="note" tone="muted" style={styles.note}>
        What subscribers see it called in their calendar list.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.sm },
  note: { paddingTop: spacing.md },
});
