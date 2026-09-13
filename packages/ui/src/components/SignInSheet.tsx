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
  /**
   * The code from that mail, held by the caller for the same reason the address is.
   *
   * Kept across a dismissal on purpose: the commonest way to need it is to leave the app, read
   * the mail, and come back, and a sheet that emptied itself on the way out would be a sheet that
   * threw the code away exactly when it was fetched.
   */
  code: string;
  onCodeChange: (code: string) => void;
  /** Redeem `code` for a session. Only reachable once a mail has gone out. */
  onVerifyCode: () => void;
  /** A link has gone out to `email` and nothing has come back yet. */
  sent: boolean;
  /** A link is being sent, a browser is open, or a code is being exchanged. */
  busy: boolean;
  /** What went wrong, in a sentence. Nothing to say is `null`. */
  error?: string | null;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Signing in (FR-1). Two routes, and neither is the recommended one.
 *
 * **The mail carries a link and a code, and until the code had somewhere to go only one of them
 * worked.** A link hands off to the app through the browser, and on a phone that is several
 * things agreeing — the mail client opening the right browser, the browser holding the PKCE
 * verifier, the scheme reaching this app. Any of them can fail, and some mail providers spend the
 * link on a scanner before the reader ever sees it. The code is the route that needs none of
 * that, so the sheet grows a row for it the moment a mail goes out.
 *
 * **The row appears; it does not replace anything.** Making the code a second step would hide the
 * Google route mid-task and put a mistyped address behind a Back — on a sheet whose whole argument
 * is that the routes are peers and that a stray dismissal must not cost what was typed.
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
  code,
  onCodeChange,
  onVerifyCode,
  sent,
  busy,
  error = null,
  bottomInset,
  topInset,
}: SignInSheetProps) {
  const colour = useColour();

  return (
    <Sheet
      visible={visible}
      title="Sign in"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={<Button label="Cancel" variant="quiet" onPress={onDismiss} />}
      notice={
        error !== null ? (
          // No action on the strip, deliberately: both ways to try again are the two buttons
          // directly above it, and a Retry here would be a third copy of one of them without
          // saying which. The sentence names the problem; the recovery is already on screen.
          <Notice message={error} tone="failure" />
        ) : sent ? (
          // It names the address because the commonest failure of a magic link is that it went
          // somewhere the reader did not mean, and only they can see that. It names the code
          // **without** saying where the row is: the strip docks below the form, so "below" would
          // point the wrong way, and the row's own label says what it holds.
          //
          // No action on it any more, for the reason the failure strip has never had one: the way
          // to try again is a button directly above, and it now says `Send another link` in as
          // many words. Two controls for one action, twenty pixels apart and differently worded,
          // is a reader working out whether they do the same thing.
          <Notice
            message={`A sign-in link is on its way to ${email}. Open it on this phone, or type the code in the same mail.`}
          />
        ) : undefined
      }
    >
      <Field label="Email" last={!sent}>
        <TextField
          label="Email address"
          kind="email"
          value={email}
          onChange={onEmailChange}
          placeholder="you@example.com"
        />
      </Field>

      {/* No placeholder, deliberately: the length is a project setting rather than a constant —
          this one sends eight digits — and a greyed `123456` would be a promise about the shape
          of the thing in the mail that the mail does not keep. */}
      {sent ? (
        <>
          <Field label="Code from the mail" last>
            <TextField
              label="Sign-in code"
              kind="code"
              value={code}
              onChange={onCodeChange}
              // No `onCommit`: it fires on blur as well as on return, so tapping anywhere else
              // would spend a half-typed code and answer with an error about a sign-in nobody
              // asked for yet. The length varies, so there is nothing to submit on either — the
              // button below is the only thing that says "this is the whole code".
            />
          </Field>

          {/* Not `Sign in`, which is what the Settings row that opened this sheet is called —
              two controls with one accessible name, both on screen at once, and a reader hearing
              the same words for the thing that opens a form and the thing that submits it. The
              grammar is `Continue with Google`'s, because this is the third way in and the
              hairline below is what separates it from the second. */}
          <View style={styles.route}>
            <Button
              label="Continue with this code"
              variant="quiet"
              disabled={busy || code.trim() === ''}
              onPress={onVerifyCode}
            />
          </View>
        </>
      ) : null}

      <View style={styles.route}>
        <Button
          label={sent ? 'Send another link' : 'Send a sign-in link'}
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
