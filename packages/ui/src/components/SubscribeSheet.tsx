import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Notice';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { TextField } from './TextField';
import { spacing } from '../tokens';

export interface SubscribeSheetProps {
  visible: boolean;
  /** A subscription is in flight. The action holds still until it ends. */
  busy: boolean;
  /** Why the last attempt did not subscribe, in words meant for a person. */
  error: string | null;
  onSubscribe: (url: string) => void;
  onDismiss: () => void;
  /** The address the sheet opens with: a `webcal:` link opened in Kairos (#633). */
  initialUrl?: string;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Subscribing to a calendar by its address (#160, FR-10) — a school's term dates, a team's
 * fixtures, a country's holidays: somebody else's calendar, published as a `webcal://` link.
 *
 * **One field.** The feed names itself (`X-WR-CALNAME`), so asking for a name as well would ask
 * the reader for something they do not have yet; the calendar can be renamed afterwards like any
 * other.
 *
 * **What a subscription is, in one caption under the field**: read-only, kept up to date, and
 * left by deleting it. Those are the three things that differ from importing a file, which sits
 * beside this on the same screen.
 *
 * **A refusal is stated inside the sheet**, where the address that caused it can be corrected.
 */
export function SubscribeSheet({
  visible,
  busy,
  error,
  onSubscribe,
  onDismiss,
  bottomInset,
  topInset,
  initialUrl = '',
}: SubscribeSheetProps) {
  const [url, setUrl] = useState(initialUrl);

  useEffect(() => {
    if (visible) setUrl(initialUrl);
  }, [visible, initialUrl]);

  const trimmed = url.trim();

  return (
    <Sheet
      visible={visible}
      title="Subscribe to a calendar"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label="Subscribe"
            disabled={busy || trimmed === ''}
            onPress={() => onSubscribe(trimmed)}
          />
        </>
      }
    >
      <Field label="Address" last>
        <TextField
          label="Address"
          value={url}
          onChange={setUrl}
          placeholder="webcal://example.com/calendar.ics"
        />
      </Field>
      <Text variant="caption" tone="muted" style={styles.note}>
        It is read-only here and kept up to date. Delete the calendar to unsubscribe.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: spacing.md },
});
