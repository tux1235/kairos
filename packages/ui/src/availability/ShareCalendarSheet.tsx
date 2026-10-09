import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { CodeField } from '../components/CodeField';
import { Field } from '../components/Field';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { SIGN_IN_CODE_LENGTH } from '../components/SignInSheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface ShareCalendarSheetProps {
  visible: boolean;
  /** Who is signed in, or `null` while nobody is: then the sheet signs them in first. */
  signedInAs: string | null;
  /** The address and the mailed code, held by the caller so a dismissal keeps them. */
  email: string;
  onEmailChange: (email: string) => void;
  code: string;
  onCodeChange: (code: string) => void;
  /** A code has been mailed to `email`. */
  codeSent: boolean;
  /** Something is in flight. The actions hold still until it ends. */
  busy: boolean;
  /** What went wrong last, in words meant for a person. */
  error: string | null;
  onSendCode: () => void;
  onVerifyCode: () => void;
  onGoogle: () => void;
  onShare: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Sharing one's calendar with a job, from its availability link (#525, D-2; owner, through
 * Impeccable `shape`, 2026-10-09).
 *
 * **The sentence comes first, signed in or not**, because it is the consent: busy times over the
 * job's dates, from every calendar except subscribed feeds, and never what an event is (D-2). A
 * signed-out visitor then signs in on the sheet, either by a code mailed to them, as the app's
 * sign-in does, or with Google, set quiet under a hairline as on `SignInSheet`. A code needs no
 * redirect, so it works whichever browser the mail opens in. Signed in, the footer's one action
 * is **Share busy times**.
 */
export function ShareCalendarSheet({
  visible,
  signedInAs,
  email,
  onEmailChange,
  code,
  onCodeChange,
  codeSent,
  busy,
  error,
  onSendCode,
  onVerifyCode,
  onGoogle,
  onShare,
  onDismiss,
  bottomInset,
  topInset,
}: ShareCalendarSheetProps) {
  const colour = useColour();
  const signedIn = signedInAs !== null;

  return (
    <Sheet
      visible={visible}
      title="Share your calendar"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          {signedIn ? (
            <Button
              label={busy ? 'Sharing…' : 'Share busy times'}
              disabled={busy}
              onPress={onShare}
            />
          ) : null}
        </>
      }
    >
      <Text variant="body" style={styles.lead}>
        Whoever sent the link sees when you’re busy over these dates, from all your calendars except
        subscribed ones. Never what, where, notes or calendar names.
      </Text>
      {signedIn ? (
        <Text variant="body" tone="muted" style={styles.note}>
          {`Signed in as ${signedInAs}. You can stop sharing at any time from this link.`}
        </Text>
      ) : (
        <>
          <Field label="Email" last={!codeSent}>
            <TextField
              label="Email address"
              kind="email"
              value={email}
              onChange={onEmailChange}
              placeholder="you@example.com"
            />
          </Field>
          {codeSent ? (
            <Field label="Code from the mail" last>
              <CodeField
                label="Sign-in code"
                value={code}
                onChange={onCodeChange}
                length={SIGN_IN_CODE_LENGTH}
              />
            </Field>
          ) : null}
          <View style={styles.primary}>
            {codeSent ? (
              <Button
                label="Continue with this code"
                disabled={busy || code.length < SIGN_IN_CODE_LENGTH}
                onPress={onVerifyCode}
              />
            ) : (
              <Button
                label={busy ? 'Sending…' : 'Email me a code'}
                disabled={busy || email.trim() === ''}
                onPress={onSendCode}
              />
            )}
          </View>
          <View style={[styles.providers, { borderTopColor: colour.border }]}>
            <Button
              label="Continue with Google"
              variant="quiet"
              disabled={busy}
              onPress={onGoogle}
            />
          </View>
          <Text variant="caption" tone="muted" style={styles.note}>
            For people who already use Kairos. Anyone else marks the grid instead.
          </Text>
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.sm },
  primary: { paddingTop: spacing.lg },
  providers: { borderTopWidth: 1, marginTop: spacing.md, paddingTop: spacing.md },
  note: { paddingTop: spacing.md },
});
