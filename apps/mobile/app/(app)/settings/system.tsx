import { View } from 'react-native';
import { Field, Switch, Text, useColour, useTheme } from '@kairos/ui';
import { deviceTimeZone } from '../../../src/device-time-zone';
import { useHomeTimeZone } from '../../../src/home-time-zone';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

/**
 * The phone's side of things: how the board is lit, and the two zones it is read in.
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
 * The two zones are readings, not settings: what the client currently *is*, which is why they
 * get a rule of their own rather than a caption explaining that they cannot be pressed.
 */
export default function SystemSettings() {
  const colour = useColour();
  const { scheme, toggle } = useTheme();
  const homeTimeZone = useHomeTimeZone();

  return (
    <SettingsPage title="System" back>
      <View style={settingsStyles.group}>
        <Field label="Dark mode" last>
          <Switch label="Dark mode" value={scheme === 'dark'} onChange={toggle} />
        </Field>
        <Text variant="caption" tone="muted" style={settingsStyles.note}>
          Starts on whatever the phone is set to. After that, this is the setting.
        </Text>
      </View>

      <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
        <Field label="Home time zone">
          <Text variant="body">{homeTimeZone}</Text>
        </Field>
        <Field label="Device time zone" last>
          <Text variant="body">{deviceTimeZone()}</Text>
        </Field>
      </View>
    </SettingsPage>
  );
}
