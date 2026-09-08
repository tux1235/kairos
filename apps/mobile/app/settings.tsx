import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Field,
  Segmented,
  Switch,
  Text,
  WorkingHoursPicker,
  formatWorkingHours,
  spacing,
  useColour,
  useTheme,
} from '@kairos/ui';
import type { WeekStart } from '@kairos/ui';
import { useSettings } from '../src/calendar-settings';
import { homeTimeZone } from '../src/fixtures/calendar';

/**
 * The second destination of the shell, and where FR-15 lives.
 *
 * **Three groups, divided by rule and not by heading**, which is how the rest of this world
 * separates one thing from another. The first is the calendar's own shape — the settings that
 * change what the board draws. The second is appearance. The third is not a setting at all: it
 * is what the client currently *is*, which is a different kind of row and gets a rule of its own
 * rather than a caption explaining that it cannot be pressed.
 *
 * The shape group comes first because it is the group the product now has an answer for, and the
 * one a person opens this screen to reach.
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
 * **What is not here.** Default alert times are FR-15's sixth setting and the one thing on it
 * that has nowhere to land: nothing in the client can fire a notification until FR-6 builds one,
 * and a picker that stores a time no code reads is a control that lies about what it does. It
 * ships with the reminders that read it. Month density is a setting too, and lives on the view
 * plane under Month — one stored value with one disclosure, beside the control that chooses the
 * view it belongs to.
 */
export default function SettingsScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const { scheme, toggle } = useTheme();
  const settings = useSettings();
  // The wheels are a sheet rather than rows on this screen: two 220dp columns parked on a
  // settings list would push everything under them off a phone.
  const [pickingHours, setPickingHours] = useState(false);
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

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
            <Text variant="body">{deviceTimeZone}</Text>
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
