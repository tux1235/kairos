import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  DefaultAlertsPicker,
  Field,
  Segmented,
  Switch,
  Text,
  WorkingHoursPicker,
  formatWorkingHours,
  spacing,
  summariseAlerts,
  useColour,
  useTheme,
} from '@kairos/ui';
import type { WeekStart } from '@kairos/ui';
import { useSettings } from '../src/calendar-settings';
import { useReminders } from '../src/reminder-scheduler';
import type { AlarmDelivery } from '../src/reminders';
import { deviceTimeZone, useHomeTimeZone } from '../src/home-time-zone';

/**
 * The second destination of the shell, and where FR-15 lives.
 *
 * **Four groups, divided by rule and not by heading**, which is how the rest of this world
 * separates one thing from another. The calendar's own shape — the settings that change what the
 * board draws. Then reminders, which change what the phone does when nobody is looking at the
 * board. Then appearance. The last is not a setting at all: it is what the client currently
 * *is*, which is a different kind of row and gets a rule of its own rather than a caption
 * explaining that it cannot be pressed.
 *
 * The shape group comes first because it is the one a person opens this screen to reach.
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

          {/* **An alarm is silent, and this row is where a person finds that out before they
              trust it (#49).** It vibrates — six half-second pulses — and plays no tone at all,
              which is the owner's decision and the opposite of what the word "alarm" promises.
              Somebody who ticks that switch expecting a noise has to be told here, not at 07:00.

              **This row used to read a place rather than a value**, because the sound was the
              phone's and this app did not hold it. That argument is gone with the sound: Kairos
              creates the channel silent, so the value is ours to state, and it is the one fact on
              this row worth the space. The control stays what it was — the phone's own channel
              screen is still where a vibration switch, lock-screen visibility and a tone, if
              somebody wants one back, actually live.

              **The control is Android's alone.** iOS files by category rather than channel and
              has no screen to open; a browser has neither. A control that leads nowhere is worse
              than a missing one — so on iOS the row keeps its reading and loses its button.

              **On iOS the reading is that there is no alarm here yet, and the note says what
              happens instead.** The switch is still drawn on the event, on purpose — an alarm is
              a fact about the event, not about the phone it was typed on — so the one thing this
              screen owes an iPhone owner is that ticking it changes nothing they will hear. The
              alerts still arrive; they arrive in the ordinary voice. Told here, in the ordinary
              register of a settings row, rather than discovered at 07:00.

              **Absent in a browser**, where nothing arrives at all: `none` has no reading to
              give, and the Notifications row below already says alerts are kept with the event
              and delivered on a phone. Saying it twice would not make it truer. */}
          {reminders.alarmDelivery === 'none' ? null : (
            <Field label="Alarm">
              <Text variant="body" tone="muted">
                {ALARM_READING[reminders.alarmDelivery]}
              </Text>
              {reminders.canOpenAlarmSettings ? (
                <Button label="Open" variant="quiet" onPress={reminders.openAlarmSettings} />
              ) : null}
            </Field>
          )}
          {reminders.alarmDelivery === 'alert' ? (
            <Text variant="caption" tone="muted" style={styles.note}>
              Ticking Alarm still schedules the event&rsquo;s alerts; they arrive as ordinary
              notifications. Delivering them as an alarm needs a permission Apple grants case by
              case.
            </Text>
          ) : null}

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
          <Field label="Data source" last>
            <Text variant="body">This device — nothing is synced yet</Text>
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
/**
 * What an alarm does on this target, as a value the row can state (#49).
 *
 * `none` is not a key: a browser draws no row, so there is no reading to look up. Keeping it out
 * of the map is what makes that a type error rather than an empty row if the guard above is ever
 * dropped.
 */
const ALARM_READING: Record<Exclude<AlarmDelivery, 'none'>, string> = {
  // The value, not the place. Kairos creates the channel silent, so this is ours to state.
  alarm: 'Vibration, no sound',
  // Names the platform on purpose. Somebody carrying both phones is the person most likely to
  // read this row, and "not available" would not tell them what they actually want to know.
  alert: 'Not on iPhone yet',
};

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
  note: { paddingBottom: spacing.sm },
});
