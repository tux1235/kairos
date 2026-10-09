import type { ReactNode } from 'react';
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
export const SIGN_IN_CODE_LENGTH = 8;
const CODE_LENGTH = SIGN_IN_CODE_LENGTH;

/** What the reader is doing: getting into an account, or making one. Google is on both. */
export type SignInRoute = 'signin' | 'create';

/**
 * Which mail has gone out on this attempt, if any: a sign-in code (the mail also carries a link),
 * the confirmation for a new account, or the code for setting a password. Each grows the code row.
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
  /** Leave a mailed code for the password form. */
  onBackToSignIn: () => void;
  /** Mail a sign-in code (and link) instead of using a password. */
  onSendLink: () => void;
  /** Redeem `code` for a session: a sign-in mail's, or a new account's confirmation. */
  onVerifyCode: () => void;
  onGoogle: () => void;
  /**
   * Sign in with Apple's button (#163), drawn by the app — Apple's own native control, which
   * `packages/ui` does not import. Left out wherever Apple is not offered (Android, the web, an old
   * iPhone), and the providers are Google alone.
   */
  apple?: ReactNode;
  sent: SignInMail | null;
  /** A mail is being sent, a browser is open, or a code or password is being checked. */
  busy: boolean;
  /** What went wrong, in a sentence. Nothing to say is `null`. */
  error?: string | null;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Signing in (FR-1, amended by ADR-007), distilled after the dogfood build (owner, 2026-09-15).
 *
 * **The switch says what the reader is doing, not how.** `Sign in | Create account` — the old
 * `Password | Email link` put three equal outlines under one form and left the reader to work out
 * which of them made an account. Each side now has **one loaded plate**: the action the form above
 * it exists for. Everything else on that side is a `plain` button — the way round, not a peer.
 *
 * **A mail replaces the password row with the code row.** Asking for a code turns the sign-in side
 * into `Code` and `Continue with this code`, with a way back to the password. A reset shows the
 * code and then `New password`, because the code arrives first. A new account's confirmation
 * grows the code row under the password it was made with.
 *
 * **Google sits below a hairline on both sides**, quiet, so switching never hides a way in.
 *
 * **Nothing here gates the calendar.** The sheet dismisses to a working local calendar in every
 * state — anonymous local-only use is a supported way to run Kairos (FR-1).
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
  apple,
  sent,
  busy,
  error = null,
  bottomInset,
  topInset,
}: SignInSheetProps) {
  const colour = useColour();
  const noAddress = email.trim() === '';
  const incomplete = code.length < CODE_LENGTH;
  const creating = route === 'create';
  const resetting = !creating && sent === 'recovery';
  const mailedCode = !creating && sent === 'link';
  const confirming = creating && sent === 'signup';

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

  const passwordRow = (last: boolean) => (
    <Field label={resetting ? 'New password' : 'Password'} last={last}>
      <PasswordField
        label={resetting ? 'New password' : 'Password'}
        value={password}
        onChange={onPasswordChange}
        choosing={creating || resetting}
      />
    </Field>
  );

  return (
    <Sheet
      visible={visible}
      title="Account"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={<Button label="Cancel" variant="quiet" onPress={onDismiss} />}
      notice={
        error !== null ? (
          // No action on the strip, deliberately: every way to try again is a button above it.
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
          label="Sign in or create an account"
          options={ROUTE_OPTIONS}
          value={route}
          onChange={onRouteChange}
        />
      </View>

      <Field label="Email" last={false}>
        <TextField
          label="Email address"
          kind="email"
          value={email}
          onChange={onEmailChange}
          placeholder="you@example.com"
        />
      </Field>

      {creating ? (
        <>
          {passwordRow(!confirming)}
          {confirming ? (
            <>
              {codeRow(true)}
              <Primary
                label="Continue with this code"
                disabled={busy || incomplete}
                onPress={onVerifyCode}
              />
              <Plain
                label="Send another code"
                disabled={busy || noAddress || password === ''}
                onPress={onCreateAccount}
              />
            </>
          ) : (
            <Primary
              label="Create account"
              disabled={busy || noAddress || password === ''}
              onPress={onCreateAccount}
            />
          )}
        </>
      ) : resetting ? (
        <>
          {codeRow(false)}
          {passwordRow(true)}
          <Primary
            label="Set password and sign in"
            disabled={busy || noAddress || incomplete || password === ''}
            onPress={onResetPassword}
          />
          <View style={styles.plainRow}>
            <Plain
              label="Send another code"
              disabled={busy || noAddress}
              onPress={onForgotPassword}
            />
            <Plain label="Back to sign in" disabled={busy} onPress={onBackToSignIn} />
          </View>
        </>
      ) : mailedCode ? (
        <>
          {codeRow(true)}
          <Primary
            label="Continue with this code"
            disabled={busy || incomplete}
            onPress={onVerifyCode}
          />
          <View style={styles.plainRow}>
            <Plain label="Send another code" disabled={busy || noAddress} onPress={onSendLink} />
            <Plain label="Use a password" disabled={busy} onPress={onBackToSignIn} />
          </View>
        </>
      ) : (
        <>
          {passwordRow(true)}
          {/* Not `Sign in`, which is what the Settings row that opened this sheet is called:
              one accessible name for the thing that opens a form and the thing that submits it
              is the collision NFR-6 exists to catch. */}
          <Primary
            label="Sign in with password"
            disabled={busy || noAddress || password === ''}
            onPress={onSignIn}
          />
          <View style={styles.plainRow}>
            <Plain
              label="Forgot password?"
              disabled={busy || noAddress}
              onPress={onForgotPassword}
            />
            <Plain label="Email me a code" disabled={busy || noAddress} onPress={onSendLink} />
          </View>
        </>
      )}

      {/* A hairline, because the providers are another way to the same place, not a different
          answer. Apple first, at Google's size: the App Store asks for it as an equal option. */}
      <View style={[styles.providers, { borderTopColor: colour.border }]}>
        {apple}
        <Button label="Continue with Google" variant="quiet" disabled={busy} onPress={onGoogle} />
      </View>

      <Text variant="caption" tone="muted" style={styles.note}>
        Without an account, the calendar stays on this device.
      </Text>
    </Sheet>
  );
}

function Primary({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.primary}>
      <Button label={label} disabled={disabled} onPress={onPress} />
    </View>
  );
}

function Plain({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return <Button label={label} variant="plain" disabled={disabled} onPress={onPress} />;
}

/** A mail's sentence belongs to the side that sent it. */
function sentFor(route: SignInRoute, sent: SignInMail): boolean {
  return route === 'create' ? sent === 'signup' : sent !== 'signup';
}

const SENT: Record<SignInMail, (email: string) => string> = {
  link: (email) =>
    `A sign-in code is on its way to ${email}. Type it here, or open the link in the same mail on this phone.`,
  signup: (email) =>
    `A code to confirm your account is on its way to ${email}. Type it here, or open the link in the same mail on this phone.`,
  recovery: (email) =>
    `A code for setting your password is on its way to ${email}. Type it here with the password you want.`,
};

const ROUTE_OPTIONS = [
  { value: 'signin', label: 'Sign in' },
  { value: 'create', label: 'Create account' },
] as const satisfies readonly { value: SignInRoute; label: string }[];

const styles = StyleSheet.create({
  switch: { paddingBottom: spacing.sm },
  primary: { paddingTop: spacing.lg },
  // The ways round sit side by side under the plate, and wrap on a narrow phone.
  plainRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: spacing.sm,
    paddingTop: spacing.xs,
  },
  providers: {
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  note: { paddingTop: spacing.md },
});
