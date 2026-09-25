import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Notice';
import { PasswordField } from './PasswordField';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { TextField } from './TextField';
import { spacing } from '../tokens';

export interface ICloudSheetProps {
  visible: boolean;
  /**
   * The Apple ID of an account being reconnected, or `null` for a new one. Given, the sheet
   * reconnects that account and opens with it filled in, so only the password is asked again.
   */
  appleId: string | null;
  /**
   * A connect is in flight. The action reads `Connecting…` and holds still until it ends, and the
   * notice slot says what is taking the time.
   */
  busy: boolean;
  /** Why the last attempt did not connect, in words meant for a person. */
  error: string | null;
  onConnect: (appleId: string, password: string) => void;
  /** Opens Apple's own page, where an app-specific password is made. */
  onGetPassword: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Connecting an iCloud account (#158, FR-2).
 *
 * **iCloud has no sign-in page an app can send someone to.** It takes an Apple ID and an
 * app-specific password — one Apple makes for a single app, never the Apple ID's own — and most
 * people have never made one. So the sheet opens on why, in one sentence, with Apple's page one
 * press away. It does not walk through Apple's menus: those are Apple's to rename, and a step list
 * here would go stale without anybody noticing.
 *
 * **A refusal is stated inside the sheet**, above the action, because the fields that fix it are
 * here. Dismissing the sheet to read the failure on the screen behind it would throw away the
 * Apple ID the reader just typed.
 *
 * **The action names the provider** — `Connect iCloud`, `Reconnect iCloud` — the rule the other
 * account sheets keep. It holds until both fields have something in them, and while it runs.
 *
 * **While it runs, the sheet says so** (#298). The server checks the password with Apple and
 * brings in every calendar before it answers, which takes seconds, and a disabled button alone
 * read as nothing happening. So the action reads `Connecting…`, the way `TransferSheet`'s reads
 * `Exporting…`, and the notice slot names what the wait is for, in place of the last refusal —
 * that attempt is over. Cancel stays live: closing the sheet does not stop the server, and the
 * notice that iCloud connected still arrives.
 */
export function ICloudSheet({
  visible,
  appleId,
  busy,
  error,
  onConnect,
  onGetPassword,
  onDismiss,
  bottomInset,
  topInset,
}: ICloudSheetProps) {
  const [id, setId] = useState(appleId ?? '');
  const [password, setPassword] = useState('');

  // Each opening starts from the account it was opened for. The password is never carried over:
  // a sheet that reopened holding one would be offering it to whoever picked the phone up.
  useEffect(() => {
    if (!visible) return;
    setId(appleId ?? '');
    setPassword('');
  }, [visible, appleId]);

  const action = appleId === null ? 'Connect iCloud' : 'Reconnect iCloud';
  const trimmed = id.trim();

  return (
    <Sheet
      visible={visible}
      title={action}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      notice={
        busy ? (
          <Notice message="Checking the password with Apple and fetching your calendars. This can take a few seconds." />
        ) : error !== null ? (
          <Notice message={error} tone="failure" />
        ) : undefined
      }
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button
            label={busy ? 'Connecting…' : action}
            disabled={busy || trimmed === '' || password === ''}
            onPress={() => onConnect(trimmed, password)}
          />
        </>
      }
    >
      <View style={styles.why}>
        <Text variant="body" tone="muted">
          Apple asks for a password made just for Kairos, not your Apple ID password.
        </Text>
        <View style={styles.link}>
          <Button label="Make one at account.apple.com" variant="quiet" onPress={onGetPassword} />
        </View>
      </View>
      <Field label="Apple ID">
        <TextField label="Apple ID" kind="email" value={id} onChange={setId} />
      </Field>
      <Field label="App-specific password" last>
        <PasswordField label="App-specific password" value={password} onChange={setPassword} />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  why: { paddingBottom: spacing.md, gap: spacing.sm },
  link: { flexDirection: 'row' },
});
