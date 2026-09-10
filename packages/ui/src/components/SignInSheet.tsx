import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Notice';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { TextField } from './TextField';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface SignInSheetProps {
  visible: boolean;
  onDismiss: () => void;
  /**
   * The address being signed in with, held by the caller.
   *
   * A sheet that owned it would lose what somebody typed the moment a stray press dismissed it,
   * and the one route out of a mistyped address is to open the sheet again and correct it.
   */
  email: string;
  onEmailChange: (email: string) => void;
  onSendLink: () => void;
  onGoogle: () => void;
  /** A link has gone out to `email` and nothing has come back yet. */
  sent: boolean;
  /** A link is being sent, a browser is open, or a code is being exchanged. */
  busy: boolean;
  /** What went wrong, in a sentence. Nothing to say is `null`. */
  error?: string | null;
  bottomInset?: number;
}

/**
 * Signing in (FR-1). Two routes, and neither is the recommended one.
 *
 * **Both are quiet members, not one plate and one afterthought.** A loaded member here would
 * claim that one of the two is the answer, which Kairos has no grounds to claim: the routes cost
 * the same, they are separated by an ordinary hairline because they are peers, and Apple — whose
 * provider is already configured — joins the row without the composition having to change. Email
 * is first because it is the one that works for a person who has no Google account, not because
 * it is preferred.
 *
 * **It is a sheet because signing in is a self-contained task**, which is the one thing this
 * world's modality is for. It is also the only construction that keeps a text input, two actions
 * and a transient "check your mail" state off a Settings screen whose every other row is a
 * reading.
 *
 * **Nothing here gates the calendar.** The sheet dismisses to a working local calendar in every
 * state, including the ones where signing in failed — anonymous local-only use is a supported way
 * to run Kairos (FR-1), not a fallback for people who could not get in.
 */
export function SignInSheet({
  visible,
  onDismiss,
  email,
  onEmailChange,
  onSendLink,
  onGoogle,
  sent,
  busy,
  error = null,
  bottomInset,
}: SignInSheetProps) {
  const colour = useColour();

  return (
    <Sheet
      visible={visible}
      title="Sign in"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={<Button label="Cancel" variant="quiet" onPress={onDismiss} />}
      notice={
        error !== null ? (
          // No action on the strip, deliberately: both ways to try again are the two buttons
          // directly above it, and a Retry here would be a third copy of one of them without
          // saying which. The sentence names the problem; the recovery is already on screen.
          <Notice message={error} tone="failure" />
        ) : sent ? (
          <Notice
            message={`A sign-in link is on its way to ${email}. Open it on this phone.`}
            action={{ label: 'Send again', onPress: onSendLink }}
          />
        ) : undefined
      }
    >
      <Field label="Email" last>
        <TextField
          label="Email address"
          kind="email"
          value={email}
          onChange={onEmailChange}
          placeholder="you@example.com"
        />
      </Field>

      <View style={styles.route}>
        <Button
          label="Send a sign-in link"
          variant="quiet"
          disabled={busy || email.trim() === ''}
          onPress={onSendLink}
        />
      </View>

      {/* A hairline, because the two routes are peers. The 2dp rod this world closes a plane
          with would say the thing below it is a different kind of answer, and it is not. */}
      <View style={[styles.route, styles.divided, { borderTopColor: colour.border }]}>
        <Button label="Continue with Google" variant="quiet" disabled={busy} onPress={onGoogle} />
      </View>

      <Text variant="caption" tone="muted" style={styles.note}>
        The calendar on this device works without an account. Signing in is what lets a second
        device read the same one.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  route: { paddingTop: spacing.md },
  divided: { borderTopWidth: 1, marginTop: spacing.md },
  note: { paddingTop: spacing.md },
});
