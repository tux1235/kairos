import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  ClearCalendarSheet,
  DefaultAlertsPicker,
  Field,
  PasswordSheet,
  Segmented,
  SignInSheet,
  Switch,
  Text,
  WorkingHoursPicker,
  formatWorkingHours,
  spacing,
  summariseAlerts,
  useColour,
  useTheme,
} from '@kairos/ui';
import type { ClearReach, SignInMail, SignInRoute, WeekStart } from '@kairos/ui';
import { useSettings } from '../src/calendar-settings';
import { useReminders } from '../src/reminder-scheduler';
import { deviceTimeZone } from '../src/device-time-zone';
import { useHomeTimeZone } from '../src/home-time-zone';
import { useAuth } from '../src/auth/session';
import { useCalendarStore } from '../src/calendar-store';
import type { DataSource } from '../src/calendar-store';
import { useNotices } from '../src/notices';
import { dataSourceReading } from '../src/data-source';

/**
 * The second destination of the shell, and where FR-15 lives.
 *
 * **Five groups, divided by rule and not by heading**, which is how the rest of this world
 * separates one thing from another. The calendar's own shape — the settings that change what the
 * board draws. Then reminders, which change what the phone does when nobody is looking at the
 * board. Then appearance. The last two are not settings at all: they are what the client
 * currently *is* — the two zones and the data source, then the account — which is a different
 * kind of row and gets a rule of its own rather than a caption explaining that it cannot be
 * pressed.
 *
 * The shape group comes first because it is the one a person opens this screen to reach, and the
 * account comes last for the same reason read backwards: nobody opens Settings twice to sign in.
 *
 * Appearance lives **only** here. The board briefly carried a second control for it, which made
 * the same setting reachable in two places with two different vocabularies — and put a
 * preference nobody changes twice a day in the one row a calendar needs for navigating time.
 *
 * It is **one switch**, not a three-way choice. `system` survives as where the preference
 * *starts* — a cold install opens on whatever the phone is set to — but it is not a state the
 * user picks, because "System" is a third thing to reason about in a two-state decision. The
 * switch reads the board actually showing rather than the stored preference, so the very first
 * press always moves the thing the user is looking at.
 *
 * **The reminders group says whether an alert will actually arrive**, and that line is not
 * decoration. Two defaults a phone has refused permission for would be a screenful of controls
 * quietly setting nothing — the failure this whole group was held back from FR-15 to avoid. So
 * the state of the OS permission is a row like any other, with the way out of it beside it: an
 * Allow button, or the plain sentence a browser deserves.
 *
 * **What is not here.** Month density is a setting and lives on the view plane under Month — one
 * stored value with one disclosure, beside the control that chooses the view it belongs to.
 * FR-6's other three clauses are not here either, and none of them is a settings row yet: quiet
 * hours needs an answer to what an alert inside the window does, location alerts need a geocoder
 * and a background-location permission, and a daily agenda push needs its text worked out at the
 * moment it fires, which a local notification cannot do.
 */
export default function SettingsScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const { scheme, toggle } = useTheme();
  const settings = useSettings();
  // The wheels are a sheet rather than rows on this screen: two 220dp columns parked on a
  // settings list would push everything under them off a phone.
  const [pickingHours, setPickingHours] = useState(false);
  // Which of the two default-alert lists is open, if either. One at a time: they are read on
  // different rows and are twelve 44dp rows together, which is a sheet nobody reaches the end of.
  const [pickingAlerts, setPickingAlerts] = useState<'timed' | 'allDay' | null>(null);
  const reminders = useReminders();
  const homeTimeZone = useHomeTimeZone();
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
   */
  const { say, hush } = useNotices();
  useEffect(() => {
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
    <View style={[styles.screen, { backgroundColor: colour.background }]}>
      {/* The list scrolls. Seven rows clear a 780dp phone today and do not clear one at the top
          of the OS font scale, and Dynamic Type is a commitment rather than a best effort. */}
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}>
        <View style={styles.group}>
          <Field label="First day of week">
            <View style={styles.control}>
              <Segmented
                label="First day of week"
                options={WEEK_START_OPTIONS}
                value={settings.weekStartsOn}
                onChange={settings.setWeekStartsOn}
              />
            </View>
          </Field>

          <Field label="Working hours">
            {/* The reading is the control, the way the editor's date rows are: this world puts
                no chevron beside a value it is already inviting you to press. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Working hours, ' + formatWorkingHours(settings.workingHours)}
              onPress={() => setPickingHours(true)}
              style={styles.disclosure}
            >
              <Text variant="body" tone="accent" numeric numberOfLines={1}>
                {formatWorkingHours(settings.workingHours)}
              </Text>
            </Pressable>
          </Field>

          <Field label="Week numbers" last>
            <Switch
              label="Week numbers"
              value={settings.weekNumbers}
              onChange={settings.setWeekNumbers}
            />
          </Field>
          <Text variant="caption" tone="muted" style={styles.note}>
            ISO week numbers in a gutter beside the month. The month is the only view whose rows are
            weeks.
          </Text>
        </View>

        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <Field label="Timed event alerts">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                'Timed event alerts, ' + summariseAlerts(settings.defaultAlerts.timed, TIMED)
              }
              onPress={() => setPickingAlerts('timed')}
              style={styles.disclosure}
            >
              <Text variant="body" tone="accent" numberOfLines={1}>
                {summariseAlerts(settings.defaultAlerts.timed, TIMED)}
              </Text>
            </Pressable>
          </Field>

          <Field label="All-day event alerts">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                'All-day event alerts, ' + summariseAlerts(settings.defaultAlerts.allDay, ALL_DAY)
              }
              onPress={() => setPickingAlerts('allDay')}
              style={styles.disclosure}
            >
              <Text variant="body" tone="accent" numberOfLines={1}>
                {summariseAlerts(settings.defaultAlerts.allDay, ALL_DAY)}
              </Text>
            </Pressable>
          </Field>

          {/* No Alarm row (#97, the owner's call on 2026-09-13). The editor's Alarm switch is the
              whole of the alarm: on vibrates, off leaves only the alerts' sound. The row that said
              so and opened the channel screen is gone; `openAlarmSettings` is kept, unused, in
              case it returns. */}

          {/* Whether any of the above will be delivered at all. A row rather than a warning
              banner: it is the ordinary state of the feature and not an error, and on the day
              the answer is yes it is the line that says how many alerts are waiting. */}
          <Field label="Notifications" last>
            {reminders.permission === 'undetermined' ? (
              <Button label="Allow" variant="quiet" onPress={reminders.request} />
            ) : (
              <Text variant="body" tone={reminders.permission === 'granted' ? 'default' : 'muted'}>
                {PERMISSION_READING[reminders.permission]}
              </Text>
            )}
          </Field>
          <Text variant="caption" tone="muted" style={styles.note}>
            {reminders.permission === 'granted'
              ? scheduledReading(reminders.scheduled)
              : PERMISSION_NOTE[reminders.permission]}
          </Text>
        </View>

        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <Field label="Dark mode" last>
            <Switch label="Dark mode" value={scheme === 'dark'} onChange={toggle} />
          </Field>
          <Text variant="caption" tone="muted" style={styles.note}>
            Starts on whatever the phone is set to. After that, this is the setting.
          </Text>
        </View>

        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <Field label="Home time zone">
            <Text variant="body">{homeTimeZone}</Text>
          </Field>
          <Field label="Device time zone">
            <Text variant="body">{deviceTimeZone()}</Text>
          </Field>
          {/* Where the board's calendar is coming from, read from the store rather than stated
              once: it is the one row in this group that changes while the screen is open. The
              caption is there only when the state has a consequence worth knowing. */}
          <Field label="Data source" last>
            <Text variant="body" tone={dataSource.muted ? 'muted' : 'default'}>
              {dataSource.value}
            </Text>
          </Field>
          {dataSource.note !== '' && (
            <Text variant="caption" tone="muted" style={styles.note}>
              {dataSource.note}
            </Text>
          )}
        </View>

        {/* **The account follows the two zones and the data source.** It is
            the same kind of row as those three — what the client currently *is*, rather than
            something it is set to — and it is not what anybody opens Settings to reach: the
            shape group above is, which is why it keeps the top.

            Signing in is **optional and says so** (FR-1 keeps an anonymous local-only mode), so
            the row states the fact and the caption states what an account is for. The reading is
            never the control here, unlike the working-hours and alert rows: those disclose a
            value they already show, and "Signed out" is not a value anybody is pressing to
            change by hand. */}
        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <Field label="Account" last={auth.status !== 'signed-in'}>
            {auth.status === 'signed-in' ? (
              <>
                <Text variant="body" numberOfLines={1} style={styles.account}>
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
              <Text variant="body" tone="muted">
                Sign in on any device
              </Text>
              <Button
                label={auth.hasPassword === true ? 'Change password' : 'Set password'}
                variant="quiet"
                onPress={() => {
                  setNewPassword('');
                  setPasswordError(null);
                  setSettingPassword(true);
                }}
              />
            </Field>
          ) : null}
          <Text variant="caption" tone="muted" style={styles.note}>
            {accountNote(auth.status)}
          </Text>
        </View>

        {/* **Clearing the calendar is last**, below the account, where a phone puts the one
            control on a settings screen that throws something away. The row counts what it would
            delete, and the button only opens the sheet that asks — it deletes nothing itself. */}
        <View style={[styles.group, { borderTopColor: colour.border }]}>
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
      </ScrollView>

      <WorkingHoursPicker
        visible={pickingHours}
        value={settings.workingHours}
        onChange={settings.setWorkingHours}
        onDismiss={() => setPickingHours(false)}
        bottomInset={insets.bottom}
      />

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

      <DefaultAlertsPicker
        kind={pickingAlerts}
        value={
          pickingAlerts === 'allDay' ? settings.defaultAlerts.allDay : settings.defaultAlerts.timed
        }
        onChange={(alerts) =>
          settings.setDefaultAlerts(
            pickingAlerts === 'allDay'
              ? { ...settings.defaultAlerts, allDay: alerts }
              : { ...settings.defaultAlerts, timed: alerts },
          )
        }
        onDismiss={() => setPickingAlerts(null)}
        startHour={settings.workingHours.startHour}
        bottomInset={insets.bottom}
      />
    </View>
  );
}

/**
 * The two days a week is started on, and the only two.
 *
 * `WeekStart` is `0 | 1` because the rest of the week is not a real-world calendar start — the
 * grid has said so since it was built, and offering a Saturday here would be a control the month
 * could not draw.
 */
/** The two readings the default-alert rows are written in. Neither needs a locale here. */
const TIMED = { allDay: false } as const;
const ALL_DAY = { allDay: true } as const;

/** What the notifications row says, for each answer the OS can give that is not "ask me". */
const PERMISSION_READING = {
  granted: 'On this device',
  denied: 'Blocked',
  unsupported: 'Not in a browser',
  undetermined: '',
} as const;

/** And the line under it, which is where the way out of each answer lives. */
const PERMISSION_NOTE = {
  granted: '',
  undetermined: 'Kairos cannot raise an alert until the phone allows it.',
  denied: 'Turn notifications on for Kairos in the phone\u2019s own settings.',
  unsupported:
    'A browser cannot raise an alert while it is closed. Alerts are saved with the event and arrive on the phone.',
} as const;

/**
 * How many alerts are laid down right now.
 *
 * The one line on this screen that is a measurement rather than a setting, and it is here
 * because reminders are the only feature in the product whose working state is invisible until
 * it is too late to check.
 */
function scheduledReading(scheduled: number): string {
  if (scheduled === 0) return 'No alerts are waiting. New events start with the alerts set above.';
  return scheduled === 1 ? '1 alert is waiting.' : scheduled + ' alerts are waiting.';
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
 * about. Same shape as `PERMISSION_NOTE`'s `unsupported` line — a platform that cannot do the
 * thing says so in words rather than leaving a control that quietly does nothing
 * (`calendar-events.web.ts` has the reason why).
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

const WEEK_START_OPTIONS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
] as const satisfies readonly { value: WeekStart; label: string }[];

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
  // A rule opens each group after the first, the way the editor separates its timing rows from
  // its descriptive ones. `borderTopWidth: 0` on the first is the group's own screen edge.
  group: { borderTopWidth: 1, borderTopColor: 'transparent', marginTop: spacing.sm },
  // The segmented control takes the row's whole value column: two cells sized to their labels
  // would put a 60dp control on a 390dp row and leave the rest of it unexplained.
  control: { flex: 1 },
  // The whole width of the row is the target, and it clears 44dp on its own.
  disclosure: { flex: 1, minHeight: 44, justifyContent: 'center' },
  // The address yields to the button beside it rather than pushing it off the row: an address is
  // long, and the way out of the account is the part that must stay reachable.
  account: { flexShrink: 1 },
  note: { paddingBottom: spacing.sm },
});
