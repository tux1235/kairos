import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  DefaultAlertsPicker,
  Field,
  Switch,
  Text,
  summariseAlerts,
  useColour,
} from '@kairos/ui';
import { useSettings } from '../../../src/calendar-settings';
import { liveActivitySupported } from '../../../src/live-activity-feed';
import { useReminders } from '../../../src/reminder-scheduler';
import { PERMISSION_READING, SettingsPage, settingsStyles } from '../../../src/settings-page';

/**
 * What the phone does when nobody is looking at the board (FR-6, FR-15).
 *
 * **This screen says whether an alert will actually arrive**, and that line is not decoration.
 * Two defaults a phone has refused permission for would be a screenful of controls quietly
 * setting nothing — the failure this group was held back from FR-15 to avoid. So the state of the
 * OS permission is a row like any other, with the way out of it beside it: an Allow button, or
 * the plain sentence a browser deserves.
 *
 * **What is not here.** FR-6's other three clauses: quiet hours needs an answer to what an alert
 * inside the window does, location alerts need a geocoder and a background-location permission,
 * and a daily agenda push needs its text worked out at the moment it fires, which a local
 * notification cannot do.
 */
export default function NotificationSettings() {
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const reminders = useReminders();
  const colour = useColour();
  // Which of the two default-alert lists is open, if either. One at a time: they are read on
  // different rows and are twelve 44dp rows together, which is a sheet nobody reaches the end of.
  const [pickingAlerts, setPickingAlerts] = useState<'timed' | 'allDay' | null>(null);

  return (
    <SettingsPage
      title="Notifications"
      back
      sheets={
        <DefaultAlertsPicker
          kind={pickingAlerts}
          value={
            pickingAlerts === 'allDay'
              ? settings.defaultAlerts.allDay
              : settings.defaultAlerts.timed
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
      }
    >
      <View style={settingsStyles.group}>
        <Field label="Timed event alerts">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              'Timed event alerts, ' + summariseAlerts(settings.defaultAlerts.timed, TIMED)
            }
            onPress={() => setPickingAlerts('timed')}
            style={settingsStyles.disclosure}
          >
            <Text variant="body" tone="default" numberOfLines={1}>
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
            style={settingsStyles.disclosure}
          >
            <Text variant="body" tone="default" numberOfLines={1}>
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
        <Text variant="note" tone="muted" style={settingsStyles.note}>
          {reminders.permission === 'granted'
            ? scheduledReading(reminders.scheduled)
            : PERMISSION_NOTE[reminders.permission]}
        </Text>
      </View>

      {/* #719: an iPhone's alone, so the group is only there. Not a notification, so a group of
          its own, after the alerts. */}
      {liveActivitySupported ? (
        <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
          <Field label="Live Activity" last>
            <Switch
              label="Live Activity"
              value={settings.liveActivity}
              onChange={settings.setLiveActivity}
            />
          </Field>
          <Text variant="note" tone="muted" style={settingsStyles.note}>
            The next event on the Lock Screen and in the Dynamic Island, from an hour before it
            starts until it ends. It appears when Kairos is open in that hour.
          </Text>
        </View>
      ) : null}
    </SettingsPage>
  );
}

/** The two readings the default-alert rows are written in. Neither needs a locale here. */
const TIMED = { allDay: false } as const;
const ALL_DAY = { allDay: true } as const;

/** The line under the permission row, which is where the way out of each answer lives. */
const PERMISSION_NOTE = {
  granted: '',
  undetermined: 'Kairos cannot raise an alert until the phone allows it.',
  denied: 'Turn notifications on for Kairos in the phone’s own settings.',
  unsupported:
    'A browser cannot raise an alert while it is closed. Alerts are saved with the event and arrive on the phone.',
} as const;

/**
 * How many alerts are laid down right now.
 *
 * The one line in Settings that is a measurement rather than a setting, and it is here because
 * reminders are the only feature in the product whose working state is invisible until it is too
 * late to check.
 */
function scheduledReading(scheduled: number): string {
  if (scheduled === 0) return 'No alerts are waiting. New events start with the alerts set above.';
  return scheduled === 1 ? '1 alert is waiting.' : scheduled + ' alerts are waiting.';
}
