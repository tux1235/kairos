import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field, Segmented, Switch, Text, WorkingHoursPicker, formatWorkingHours } from '@kairos/ui';
import { useSettings } from '../../src/calendar-settings';
import { SettingsPage, WEEK_START_OPTIONS, settingsStyles } from '../../src/settings-page';

/**
 * The calendar's own shape (FR-15): the settings that change what the board draws.
 *
 * **What is not here.** Month density is a setting and lives on the view plane under Month — one
 * stored value with one disclosure, beside the control that chooses the view it belongs to.
 */
export default function CalendarSettings() {
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  // The wheels are a sheet rather than rows on this screen: two 220dp columns parked on a
  // settings list would push everything under them off a phone.
  const [pickingHours, setPickingHours] = useState(false);

  return (
    <SettingsPage
      title="Calendar"
      back
      sheets={
        <WorkingHoursPicker
          visible={pickingHours}
          value={settings.workingHours}
          onChange={settings.setWorkingHours}
          onDismiss={() => setPickingHours(false)}
          bottomInset={insets.bottom}
        />
      }
    >
      <View style={settingsStyles.group}>
        <Field label="First day of week">
          <View style={settingsStyles.control}>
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
            style={settingsStyles.disclosure}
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
        <Text variant="caption" tone="muted" style={settingsStyles.note}>
          ISO week numbers in a gutter beside the month. The month is the only view whose rows are
          weeks.
        </Text>
      </View>
    </SettingsPage>
  );
}
