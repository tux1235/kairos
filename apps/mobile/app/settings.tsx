import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Segmented, Text, spacing, useColour, useTheme } from '@kairos/ui';
import type { ThemePreference } from '@kairos/ui';
import { homeTimeZone } from '../src/fixtures/calendar';

const APPEARANCE_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Day' },
  { value: 'dark', label: 'Night' },
] as const satisfies readonly { value: ThemePreference; label: string }[];

/**
 * The second destination of the shell. Real settings (FR-15) are P2; appearance is the first of
 * them to land, and the rest of this screen still exists so the navigation structure is a
 * structure and the resolved home zone is visible while the client runs on fixtures.
 */
export default function SettingsScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const { preference, setPreference } = useTheme();
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colour.background, paddingTop: insets.top + spacing.md },
      ]}
    >
      <View style={styles.row}>
        <Text variant="label" tone="muted" caps>
          Appearance
        </Text>
        <Segmented
          label="Appearance"
          options={APPEARANCE_OPTIONS}
          value={preference}
          onChange={setPreference}
        />
        <Text variant="caption" tone="muted">
          System follows the phone. The day/night control on the calendar writes here too.
        </Text>
      </View>

      <Row label="Home time zone" value={homeTimeZone} />
      <Row label="Device time zone" value={deviceTimeZone} />
      <Row label="Data source" value="Fixtures — the API is wired up in P2" />
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="label" tone="muted" caps>
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.lg },
  row: { gap: spacing.xs },
});
