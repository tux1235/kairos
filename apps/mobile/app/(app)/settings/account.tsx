import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  ClearCalendarSheet,
  Field,
  PasswordSheet,
  SignInSheet,
  Text,
  useColour,
} from '@kairos/ui';
import type { ClearReach, SignInMail, SignInRoute } from '@kairos/ui';
import { useAuth } from '../../../src/auth/session';
import { AppleButton } from '../../../src/auth/apple-button';
import { useCalendarStore } from '../../../src/calendar-store';
import type { DataSource } from '../../../src/calendar-store';
import { useNotices } from '../../../src/notices';
import { dataSourceReading } from '../../../src/data-source';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

/**
 * The account, and the calendar it holds: who is signed in, where the board's events come from,
 * and the one control in Settings that throws them away.
 *
 * Signing in is **optional and says so** (FR-1 keeps an anonymous local-only mode), so the row
 * states the fact and the caption states what an account is for. The reading is never the
 * control here, unlike the working-hours and alert rows: those disclose a value they already
 * show, and "Signed out" is not a value anybody is pressing to change by hand.
 *
 * **A sign-in link lands here** (`auth/session.tsx`), because this is where signing in started,
 * and a refused one opens the sheet with the reason.
 */
export default function AccountSettings() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const store = useCalendarStore();
  const dataSource = dataSourceReading(store.source, Platform.OS);
  const [clearingCalendar, setClearingCalendar] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  // The address lives here rather than in the sheet, so a dismissed sheet does not throw away
  // what was typed into it — the one way to fix a mistyped address is to open it again.
  const [signInEmail, setSignInEmail] = useState('');
  // The code out of that mail, held here for the same reason and more sharply: reading it means
  // leaving the app for the mail client and coming back, and a sheet that owned it would empty
  // itself on the way out — exactly when it had just been fetched.
  const [signInCode, setSignInCode] = useState('');
  // Which mail has gone out on this attempt, if any. Cleared when the sheet opens again, because
  // the strip is about what just happened and not about the account.
  const [mailSent, setMailSent] = useState<SignInMail | null>(null);
  // Sign in first: it is what a returning reader on a second device reaches for.
  const [signInRoute, setSignInRoute] = useState<SignInRoute>('signin');
  // Held here for the address's reason, and dropped the moment a session arrives: a password has
  // no business outliving the sign-in it was typed for.
  const [signInPassword, setSignInPassword] = useState('');
  const [settingPassword, setSettingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  // The Password sheet's own refusal, from its own attempt, so a failure left over from signing
  // in is never shown on a sheet that did not cause it.
  const [passwordError, setPasswordError] = useState<string | null>(null);

  /**
   * A session closes the sheet and is stated, whichever route produced it (#95).
   *
   * Closing on each route's own answer left the magic link out, because it comes back through a
   * deep link rather than through anything this screen called. The session is the one thing
   * every route ends in.
   *
   * **The closed sheet was not enough on its own.** It leaves the Account row reading the
   * address, which is a change to a row nobody was looking at — on the device the sign-in and
   * the sheet simply vanishing looked the same as a sheet dismissed by a stray press. So the
   * shell's strip says it, in the quiet configuration, naming the address because that is the
   * one part of a sign-in only the reader can check. It is dismissed by being read, and taken
   * away by a sign-out, which is what makes it a state and not a toast.
   *
   * **It is said when a sign-in finishes, and only then** (#648): from signed out to signed in.
   * Opening this page while already signed in, or a launch passing through `loading`, says
   * nothing, or it would greet every visit to Account and linger over the board after it.
   */
  const { say, hush } = useNotices();
  const statusBefore = useRef(auth.status);
  useEffect(() => {
    const was = statusBefore.current;
    statusBefore.current = auth.status;
    if (auth.status !== 'signed-in') {
      // Not every non-`signed-in` status is a sign-out — `loading` is the first of them on every
      // launch — but none of them is a state the sentence is true in, and `hush` on nothing said
      // is a no-op.
      hush();
      return;
    }
    setSigningIn(false);
    setMailSent(null);
    setSignInCode('');
    setSignInPassword('');
    // An account with no address on it is not a state this project can produce today — every
    // route in is an email one — but the type says it can, and `Signed in as null.` is the
    // reading that would ship if it ever did.
    if (was !== 'signed-out') return;
    say(auth.email === null ? 'Signed in.' : `Signed in as ${auth.email}.`);
  }, [auth.status, auth.email]);

  /**
   * A refused link lands here with the sheet open (#95), because the sentence saying why and both
   * ways to try again (another link, or the code from the mail) are on that sheet. The param is
   * cleared once read, so the next refusal opens it again.
   */
  const { signIn } = useLocalSearchParams<{ signIn?: string }>();

  /**
   * Send one of the three mails. The old code belongs to the old mail: leaving it in the row would
   * invite somebody to redeem a code that has just been superseded and read the refusal as the
   * new mail not having worked.
   */
  function sendMail(mail: SignInMail, send: () => Promise<{ ok: boolean }>) {
    setMailSent(null);
    setSignInCode('');
    void send().then((attempt) => setMailSent(attempt.ok ? mail : null));
  }
  useEffect(() => {
    if (signIn !== 'refused') return;
    // A refused link came from a sign-in mail, and its code row is where both ways to try again
    // are: the code from the same mail, or another one.
    setSignInRoute('signin');
    setMailSent('link');
    setSigningIn(true);
    router.setParams({ signIn: undefined });
  }, [signIn]);

  return (
    <SettingsPage
      title="Account"
      back
      sheets={
        <>
          <SignInSheet
            visible={signingIn}
            onDismiss={() => setSigningIn(false)}
            route={signInRoute}
            onRouteChange={setSignInRoute}
            email={signInEmail}
            onEmailChange={setSignInEmail}
            password={signInPassword}
            onPasswordChange={setSignInPassword}
            onSendLink={() => sendMail('link', () => auth.signInWithEmail(signInEmail.trim()))}
            onCreateAccount={() =>
              sendMail('signup', () => auth.createAccount(signInEmail, signInPassword))
            }
            onForgotPassword={() => {
              // The password row becomes the new password, and the old one must not be what is in it.
              setSignInPassword('');
              sendMail('recovery', () => auth.sendPasswordReset(signInEmail));
            }}
            onBackToSignIn={() => {
              setMailSent(null);
              setSignInCode('');
            }}
            code={signInCode}
            onCodeChange={setSignInCode}
            // No route closes the sheet itself: a session arriving does, above, whichever way in.
            onSignIn={() => void auth.signInWithPassword(signInEmail, signInPassword)}
            onVerifyCode={() => void auth.verifyEmailCode(signInEmail.trim(), signInCode)}
            onResetPassword={() => void auth.resetPassword(signInEmail, signInCode, signInPassword)}
            onGoogle={() => {
              setMailSent(null);
              void auth.signInWithGoogle();
            }}
            apple={
              auth.appleAvailable ? (
                <AppleButton
                  busy={auth.busy}
                  onPress={() => {
                    setMailSent(null);
                    void auth.signInWithApple();
                  }}
                />
              ) : undefined
            }
            sent={mailSent}
            busy={auth.busy}
            error={auth.error}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />

          <PasswordSheet
            visible={settingPassword}
            onDismiss={() => setSettingPassword(false)}
            email={auth.email ?? ''}
            password={newPassword}
            onPasswordChange={setNewPassword}
            onSave={() =>
              void auth.setPassword(newPassword).then((attempt) => {
                if (!attempt.ok) {
                  setPasswordError(attempt.error);
                  return;
                }
                setSettingPassword(false);
                setNewPassword('');
                say(
                  `Password saved. Sign in with it on any device as ${auth.email ?? 'this account'}.`,
                );
              })
            }
            busy={auth.busy}
            error={passwordError}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />

          <ClearCalendarSheet
            visible={clearingCalendar}
            count={store.events.length}
            reach={clearReach(store.source, Platform.OS)}
            onDismiss={() => setClearingCalendar(false)}
            onConfirm={() => {
              const count = store.events.length;
              store.clear();
              setClearingCalendar(false);
              say(count === 1 ? 'Deleted 1 event.' : `Deleted ${count} events.`);
            }}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
        </>
      }
    >
      <View style={settingsStyles.group}>
        <Field label="Account" last={auth.status !== 'signed-in'}>
          {auth.status === 'signed-in' ? (
            <>
              <Text variant="body" numberOfLines={1} style={settingsStyles.account}>
                {auth.email}
              </Text>
              {/* Quiet, not danger: this leaves the calendar on the device exactly as it is,
                  and a red control would promise a loss that does not happen. */}
              <Button label="Sign out" variant="quiet" onPress={() => void auth.signOut()} />
            </>
          ) : auth.status === 'unavailable' ? (
            <Text variant="body" tone="muted">
              Not in this build
            </Text>
          ) : (
            <>
              <Text variant="body" tone="muted">
                Signed out
              </Text>
              <Button
                label="Sign in"
                variant="quiet"
                disabled={auth.status === 'loading'}
                onPress={() => {
                  setMailSent(null);
                  setSigningIn(true);
                }}
              />
            </>
          )}
        </Field>
        {/* Its own row rather than a third control on the Account row, which already holds an
            address and Sign out on a 390dp phone. The session cannot say whether the account
            has a password; `has_password()` does (0004), and until it answers the row says `Set`. */}
        {auth.status === 'signed-in' ? (
          <Field label="Password" last>
            <View style={settingsStyles.wraps}>
              <Text variant="body" tone="muted" style={settingsStyles.account}>
                Sign in on any device
              </Text>
              <View style={settingsStyles.trailing}>
                <Button
                  label={auth.hasPassword === true ? 'Change password' : 'Set password'}
                  variant="quiet"
                  onPress={() => {
                    setNewPassword('');
                    setPasswordError(null);
                    setSettingPassword(true);
                  }}
                />
              </View>
            </View>
          </Field>
        ) : null}
        <Text variant="note" tone="muted" style={settingsStyles.note}>
          {accountNote(auth.status)}
        </Text>
      </View>

      {/* Where the board's calendar is coming from, read from the store rather than stated once:
          it is the one row on this screen that changes while the screen is open. The caption is
          there only when the state has a consequence worth knowing. */}
      <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
        <Field label="Data source" last>
          <Text variant="body" tone={dataSource.muted ? 'muted' : 'default'}>
            {dataSource.value}
          </Text>
        </Field>
        {dataSource.note !== '' && (
          <Text variant="note" tone="muted" style={settingsStyles.note}>
            {dataSource.note}
          </Text>
        )}
      </View>

      {/* **Clearing the calendar is last**, where a phone puts the one control on a settings
          screen that throws something away. The row counts what it would delete, and the button
          only opens the sheet that asks — it deletes nothing itself. */}
      <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
        <Field label="Events" last>
          <Text variant="body" tone={store.events.length === 0 ? 'muted' : 'default'}>
            {store.ready ? eventCount(store.events.length) : ''}
          </Text>
          <Button
            label="Clear calendar"
            variant="danger"
            disabled={!store.ready || store.events.length === 0}
            onPress={() => setClearingCalendar(true)}
          />
        </Field>
      </View>
    </SettingsPage>
  );
}

/**
 * The line under the account row, for each state the session can be in.
 *
 * It says what an account is *for* rather than urging anybody to make one, because the calendar
 * this screen belongs to works without one. The signed-in line is the one that earns its space:
 * `Sign out` is a word that sounds like it takes something away, and here it does not.
 */
const ACCOUNT_NOTE = {
  loading: '',
  'signed-out':
    'Kairos works as a local calendar without an account. An account is what a second device reads the same calendar from.',
  'signed-in': 'Signing out leaves this device’s calendar exactly as it is.',
  unavailable:
    'This build was made without an account server, so there is nowhere to sign in. Nothing else on this screen changes.',
} as const;

/**
 * The account note, with the one thing the browser has to say for itself.
 *
 * **The web build does not sync, and a dogfooder must not have to discover that** by watching a
 * phone and a browser disagree about the same account. The signed-in line is the only one that
 * changes: signed out, both targets are the same local calendar, and there is nothing to warn
 * about. A platform that cannot do the thing says so in words rather than leaving a control that
 * quietly does nothing (`calendar-events.web.ts` has the reason why).
 */
function accountNote(status: keyof typeof ACCOUNT_NOTE): string {
  if (status === 'signed-in' && Platform.OS === 'web') {
    return 'This browser keeps its own calendar and does not sync with your account. Your phone does.';
  }
  return ACCOUNT_NOTE[status];
}

/** The Events row's reading. A repeating event is one event, the way the editor opens it. */
function eventCount(count: number): string {
  if (count === 0) return 'No events';
  return count === 1 ? '1 event' : count + ' events';
}

/** What clearing reaches, for the sheet to say: this device alone, or the account behind it. */
function clearReach(source: DataSource, platform: string): ClearReach {
  if (source === 'device') return platform === 'web' ? 'browser' : 'device';
  return source === 'held' ? 'held' : 'account';
}
