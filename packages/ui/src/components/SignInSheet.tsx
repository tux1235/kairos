import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { CodeField } from './CodeField';
import { Field } from './Field';
import { Notice } from './Notice';
import { PasswordField } from './PasswordField';
import { Segmented } from './Segmented';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { TextField } from './TextField';
import { useColour } from '../theme';
import { spacing } from '../tokens';

/** Digits in the code this project's Supabase mails. A project setting, mirrored here. */
const CODE_LENGTH = 8;

/** Which of the two email routes the sheet is showing. Google is on both. */
export type SignInRoute = 'password' | 'link';

/**
 * Which mail has gone out on this attempt, if any: a sign-in link, the confirmation for a new
 * account, or the code for setting a password. Each grows the code row; only the last changes
 * what the password row means.
 */
export type SignInMail = 'link' | 'signup' | 'recovery';

export interface SignInSheetProps {
  visible: boolean;
  onDismiss: () => void;
  route: SignInRoute;
  onRouteChange: (route: SignInRoute) => void;
  /**
   * The address being signed in with, held by the caller.
   *
   * A sheet that owned it would lose what somebody typed the moment a stray press dismissed it,
   * and the one route out of a mistyped address is to open the sheet again and correct it.
   */
  email: string;
  onEmailChange: (email: string) => void;
  /** The password, or the new one while a reset code is out. Held by the caller like the rest. */
  password: string;
  onPasswordChange: (password: string) => void;
  /**
   * The code from the mail, held by the caller for the same reason the address is.
   *
   * Kept across a dismissal on purpose: the commonest way to need it is to leave the app, read
   * the mail, and come back, and a sheet that emptied itself on the way out would be a sheet that
   * threw the code away exactly when it was fetched.
   */
  code: string;
  onCodeChange: (code: string) => void;
  onSignIn: () => void;
  onCreateAccount: () => void;
  onForgotPassword: () => void;
  /** Redeem the reset code and set `password`. Only reachable while `sent` is `recovery`. */
  onResetPassword: () => void;
  /** Leave a reset for the ordinary password route. */
  onBackToSignIn: () => void;
  onSendLink: () => void;
  /** Redeem `code` for a session: a sign-in link's, or a new account's confirmation. */
  onVerifyCode: () => void;
  onGoogle: () => void;
  sent: SignInMail | null;
  /** A mail is being sent, a browser is open, or a code or password is being checked. */
  busy: boolean;
  /** What went wrong, in a sentence. Nothing to say is `null`. */
  error?: string | null;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Signing in (FR-1, amended by ADR-007). Three routes, and none is the recommended one.
 *
 * **Two of them start from an email address, so they share its row and a switch chooses
 * between them**: a password, or a mail carrying a link and a code. Password is first because it
 * is what a returning reader on a second device reaches for, not because it is preferred. Google
 * sits below the hairline in both, so switching never hides a way in.
 *
 * **Every action is a quiet member.** A loaded plate would claim one route is the answer, which
 * Kairos has no grounds to claim. The password route's three are one column, ordered by how often
 * they are wanted: signing in, then making an account, then the reset.
 *
 * **A mail grows the code row; it does not replace anything.** A second step would put a
 * mistyped address behind a Back. The one exception is the reset, where the password row stops
 * meaning the old password and starts meaning the new one — so it is relabelled, moves below the
 * code (which arrives first), and `Sign in with password` and `Create an account` step aside
 * until `Back to sign in`, because both would read that row as something it no longer is.
 *
 * **The code is eight drawn slots over one real field** (owner, 2026-09-15): a bare row did not
 * read as somewhere to type. The length is a Supabase project setting, so changing it there means
 * changing `CODE_LENGTH` here.
 *
 * **Nothing here gates the calendar.** The sheet dismisses to a working local calendar in every
 * state, including the ones where signing in failed — anonymous local-only use is a supported way
 * to run Kairos (FR-1), not a fallback for people who could not get in.
 */
export function SignInSheet({
  visible,
  onDismiss,
  route,
  onRouteChange,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  code,
  onCodeChange,
  onSignIn,
  onCreateAccount,
  onForgotPassword,
  onResetPassword,
  onBackToSignIn,
  onSendLink,
  onVerifyCode,
  onGoogle,
  sent,
  busy,
  error = null,
  bottomInset,
  topInset,
}: SignInSheetProps) {
  const colour = useColour();
  const noAddress = email.trim() === '';
  const incomplete = code.length < CODE_LENGTH;
  const resetting = route === 'password' && sent === 'recovery';
  const confirming = route === 'password' && sent === 'signup';
  const linkSent = route === 'link' && sent === 'link';

  const codeRow = (last: boolean) => (
    <Field label="Code from the mail" last={last}>
      <CodeField
        label="Sign-in code"
        value={code}
        onChange={onCodeChange}
        length={CODE_LENGTH}
        testID="sign-in-code-slots"
      />
    </Field>
  );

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
          // No action on the strip, deliberately: every way to try again is a button directly
          // above it, and a Retry here could not say which it meant.
          <Notice message={error} tone="failure" />
        ) : sent !== null && sentFor(route, sent) ? (
          // It names the address because the commonest failure of a mail is that it went
          // somewhere the reader did not mean, and only they can see that.
          <Notice message={SENT[sent](email)} />
        ) : undefined
      }
    >
      <View style={styles.switch}>
        <Segmented
          label="Sign in with"
          options={ROUTE_OPTIONS}
          value={route}
          onChange={onRouteChange}
        />
      </View>

      <Field label="Email" last={route === 'link' && !linkSent}>
        <TextField
          label="Email address"
          kind="email"
          value={email}
          onChange={onEmailChange}
          placeholder="you@example.com"
        />
      </Field>

      {route === 'password' ? (
        <>
          {resetting ? codeRow(false) : null}
          <Field label={resetting ? 'New password' : 'Password'} last={!confirming}>
            <PasswordField
              label={resetting ? 'New password' : 'Password'}
              value={password}
              onChange={onPasswordChange}
              choosing={resetting}
            />
          </Field>
          {confirming ? codeRow(true) : null}

          {resetting ? (
            <>
              <Action
                label="Set password and sign in"
                disabled={busy || noAddress || incomplete || password === ''}
                onPress={onResetPassword}
              />
              <Action
                label="Send another code"
                disabled={busy || noAddress}
                onPress={onForgotPassword}
              />
              <Action label="Back to sign in" disabled={busy} onPress={onBackToSignIn} />
            </>
          ) : (
            <>
              {confirming ? (
                <Action
                  label="Continue with this code"
                  disabled={busy || incomplete}
                  onPress={onVerifyCode}
                />
              ) : null}
              {/* Not `Sign in`, which is what the Settings row that opened this sheet is called:
                  one accessible name for the thing that opens a form and the thing that submits
                  it is the collision NFR-6 exists to catch. */}
              <Action
                label="Sign in with password"
                disabled={busy || noAddress || password === ''}
                onPress={onSignIn}
              />
              <Action
                label={confirming ? 'Send another code' : 'Create an account'}
                disabled={busy || noAddress || password === ''}
                onPress={onCreateAccount}
              />
              <Action
                label="Forgot or never set a password?"
                disabled={busy || noAddress}
                onPress={onForgotPassword}
              />
            </>
          )}
        </>
      ) : (
        <>
          {linkSent ? (
            <>
              {codeRow(true)}
              <Action
                label="Continue with this code"
                disabled={busy || incomplete}
                onPress={onVerifyCode}
              />
            </>
          ) : null}
          <Action
            label={linkSent ? 'Send another link' : 'Send a sign-in link'}
            disabled={busy || noAddress}
            onPress={onSendLink}
          />
        </>
      )}

      {/* A hairline, because the routes are peers. The 2dp rod this world closes a plane with
          would say the thing below it is a different kind of answer, and it is not. */}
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

function Action({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.route}>
      <Button label={label} variant="quiet" disabled={disabled} onPress={onPress} />
    </View>
  );
}

/** A mail's sentence belongs to the route that sent it; switching away is not "on its way". */
function sentFor(route: SignInRoute, sent: SignInMail): boolean {
  return route === 'link' ? sent === 'link' : sent !== 'link';
}

const SENT: Record<SignInMail, (email: string) => string> = {
  link: (email) =>
    `A sign-in link is on its way to ${email}. Open it on this phone, or type the code in the same mail.`,
  signup: (email) =>
    `A code to confirm your account is on its way to ${email}. Type it here, or open the link in the same mail on this phone.`,
  recovery: (email) =>
    `A code for setting your password is on its way to ${email}. Type it here with the password you want.`,
};

const ROUTE_OPTIONS = [
  { value: 'password', label: 'Password' },
  { value: 'link', label: 'Email link' },
] as const satisfies readonly { value: SignInRoute; label: string }[];

const styles = StyleSheet.create({
  switch: { paddingBottom: spacing.sm },
  route: { paddingTop: spacing.md },
  divided: { borderTopWidth: 1, marginTop: spacing.md },
  note: { paddingTop: spacing.md },
});
