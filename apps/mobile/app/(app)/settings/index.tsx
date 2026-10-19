import { View } from 'react-native';
import { router } from 'expo-router';
import {
  LinkList,
  accountsReading,
  formatWorkingHours,
  planReading,
  spacing,
  useTheme,
} from '@kairos/ui';
import { useSettings } from '../../../src/calendar-settings';
import { useReminders } from '../../../src/reminder-scheduler';
import { useHomeTimeZone } from '../../../src/home-time-zone';
import { useAuth } from '../../../src/auth/session';
import { useAccounts, type AccountsState } from '../../../src/accounts';
import { paywallOn } from '../../../src/entitlements';
import { useEntitlements, type EntitlementsStore } from '../../../src/entitlements-store';
import { PERMISSION_READING, SettingsPage, WEEK_START_OPTIONS } from '../../../src/settings-page';

/**
 * The second destination of the shell: five sections, each a way in that reads where it stands,
 * and a sixth, Plans, once the paywall is switched on (#717). It sits above Account because a
 * plan is about what Kairos does, and Account stays last for the reason below.
 *
 * **Settings outgrew one screen** (owner, 2026-09-16). Fourteen rows in six groups, with the
 * calendars list about to join them, is a screen nobody scans. So the rows are split by what they
 * are about, in the order a person comes looking: the calendar's own shape first, the accounts
 * it mirrors beside it (#165), then what the
 * phone does when nobody is looking at the board, then the phone itself, and the account last —
 * nobody opens Settings twice to sign in.
 *
 * **Each row reads its section's state, not a description of it.** `Monday · 09:00 – 17:00` is
 * the answer a person opened Settings to check, and a row saying `Week start, working hours`
 * would make them open the section to find it. How a row shows it leads somewhere is `LinkList`'s.
 */
export default function SettingsIndex() {
  const { scheme } = useTheme();
  const settings = useSettings();
  const reminders = useReminders();
  const homeTimeZone = useHomeTimeZone();
  const auth = useAuth();
  const accounts = useAccounts();
  const plans = useEntitlements();

  const weekStart = WEEK_START_OPTIONS.find((it) => it.value === settings.weekStartsOn)?.label;

  return (
    <SettingsPage title="Settings">
      <View style={{ paddingTop: spacing.md }}>
        <LinkList
          label="Settings"
          underRule
          items={[
            {
              label: 'Calendar',
              reading: `${weekStart} · ${
                settings.workingHoursOn
                  ? formatWorkingHours(settings.workingHours)
                  : 'Working hours off'
              }`,
              onPress: () => router.push('/settings/calendar'),
            },
            {
              label: 'Accounts',
              reading: connectedReading(accounts.state, accounts.accounts),
              onPress: () => router.push('/settings/accounts'),
            },
            {
              label: 'Notifications',
              reading: PERMISSION_READING[reminders.permission],
              onPress: () => router.push('/settings/notifications'),
            },
            {
              label: 'System',
              reading: `${scheme === 'dark' ? 'Dark' : 'Light'} · ${homeTimeZone}`,
              onPress: () => router.push('/settings/system'),
            },
            ...(paywallOn()
              ? [
                  {
                    label: 'Plans',
                    reading: plansReading(plans, homeTimeZone),
                    onPress: () => router.push('/settings/plans'),
                  },
                ]
              : []),
            {
              label: 'Account',
              reading: accountReading(auth.status, auth.email),
              onPress: () => router.push('/settings/account'),
            },
          ]}
        />
      </View>
    </SettingsPage>
  );
}

/** The caller's plan in one reading, the kept one while the server can't be asked. */
function plansReading({ state, entitlements }: EntitlementsStore, timeZone: string) {
  if (entitlements !== null) return planReading(entitlements, timeZone);
  switch (state) {
    case 'signed-out':
      return 'Sign in first';
    case 'unreachable':
    case 'unconfigured':
      return 'Can’t check right now';
    case 'off':
    case 'loading':
    case 'ready':
      return '';
  }
}

/** The account in one reading: the address it is signed in as, or why there is none. */
function accountReading(status: ReturnType<typeof useAuth>['status'], email: string | null) {
  switch (status) {
    case 'signed-in':
      return email ?? 'Signed in';
    case 'unavailable':
      return 'Not in this build';
    case 'loading':
      return '';
    case 'signed-out':
      return 'Signed out';
  }
}

/** The connected accounts in one reading, and a failed one named here before the section opens. */
function connectedReading(
  state: AccountsState,
  accounts: ReturnType<typeof useAccounts>['accounts'],
) {
  switch (state) {
    case 'ready':
      return accountsReading(accounts);
    case 'unreachable':
      return 'Can’t check right now';
    case 'signed-out':
      return 'Sign in first';
    case 'unavailable':
    case 'unconfigured':
      return 'Not in this build';
    case 'loading':
      return '';
  }
}
