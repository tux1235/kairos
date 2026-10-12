import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Notice';
import { Sheet } from './Sheet';
import { Switch } from './Switch';
import { Text } from './Text';
import { TextField } from './TextField';
import { spacing } from '../tokens';

export interface SubscribeSheetProps {
  visible: boolean;
  /** A subscription is in flight. The action holds still until it ends. */
  busy: boolean;
  /** Why the last attempt did not subscribe, in words meant for a person. */
  error: string | null;
  /** `overlay`: draw it as somebody else's schedule (#655), on unless switched off. */
  onSubscribe: (url: string, overlay: boolean) => void;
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
 * **Overlay, on unless switched off** (#655, ADR-033): a feed is usually somebody else's schedule,
 * so it draws as a track and is never a clash; a feed of the person's own can be switched off here
 * or later in the calendar's settings.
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
  const [overlay, setOverlay] = useState(true);

  useEffect(() => {
    if (visible) {
      setUrl(initialUrl);
      setOverlay(true);
    }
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
            onPress={() => onSubscribe(trimmed, overlay)}
          />
        </>
      }
    >
      <Field label="Address">
        <TextField
          label="Address"
          value={url}
          onChange={setUrl}
          placeholder="webcal://example.com/calendar.ics"
        />
      </Field>
      <Field
        label="Overlay"
        last
        below={
          <Text variant="caption" tone="muted">
            Draws it as somebody else’s schedule, beside your events. It is never a clash or busy
            time.
          </Text>
        }
      >
        <Switch label="Overlay" value={overlay} onChange={setOverlay} />
      </Field>
      <Text variant="note" tone="muted" style={styles.note}>
        It is read-only here and kept up to date. Delete the calendar to unsubscribe.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: spacing.md },
});
