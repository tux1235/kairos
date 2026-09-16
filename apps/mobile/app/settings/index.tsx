import { Pressable } from 'react-native';
import { router } from 'expo-router';
import type { Href } from 'expo-router';
import { Field, Text, formatWorkingHours, useTheme } from '@kairos/ui';
import { useSettings } from '../../src/calendar-settings';
import { useReminders } from '../../src/reminder-scheduler';
import { useHomeTimeZone } from '../../src/home-time-zone';
import { useAuth } from '../../src/auth/session';
import {
  PERMISSION_READING,
  SettingsPage,
  WEEK_START_OPTIONS,
  settingsStyles,
} from '../../src/settings-page';

/**
 * The second destination of the shell: four sections, each a row reading where it stands.
 *
 * **Settings outgrew one screen** (owner, 2026-09-16). Fourteen rows in six groups, with the
 * calendars list about to join them, is a screen nobody scans. So the rows are split by what they
 * are about, in the order a person comes looking: the calendar's own shape first, then what the
 * phone does when nobody is looking at the board, then the phone itself, and the account last —
 * nobody opens Settings twice to sign in.
 *
 * **Each row reads its section's state, not a description of it.** `Monday · 09:00–17:00` is the
 * answer a person opened Settings to check, and a row saying `Week start, working hours` would
 * make them open the section to find it. The reading is the control, in the cord, the way a
 * working-hours value is: this world puts no chevron beside a value it is already inviting you to
 * press.
 */
export default function SettingsIndex() {
  const { scheme } = useTheme();
  const settings = useSettings();
  const reminders = useReminders();
  const homeTimeZone = useHomeTimeZone();
  const auth = useAuth();

  const weekStart = WEEK_START_OPTIONS.find((it) => it.value === settings.weekStartsOn)?.label;
  const sections: { label: string; reading: string; href: Href }[] = [
    {
      label: 'Calendar',
      reading: `${weekStart} · ${formatWorkingHours(settings.workingHours)}`,
      href: '/settings/calendar',
    },
    {
      label: 'Notifications',
      reading: PERMISSION_READING[reminders.permission],
      href: '/settings/notifications',
    },
    {
      label: 'System',
      reading: `${scheme === 'dark' ? 'Dark' : 'Light'} · ${homeTimeZone}`,
      href: '/settings/system',
    },
    {
      label: 'Account',
      reading: accountReading(auth.status, auth.email),
      href: '/settings/account',
    },
  ];

  return (
    <SettingsPage title="Settings">
      {sections.map((section, index) => (
        <Field key={section.label} label={section.label} last={index === sections.length - 1}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${section.label}, ${section.reading}`}
            onPress={() => router.push(section.href)}
            style={settingsStyles.disclosure}
          >
            <Text variant="body" tone="accent" numeric>
              {section.reading}
            </Text>
          </Pressable>
        </Field>
      ))}
    </SettingsPage>
  );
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
