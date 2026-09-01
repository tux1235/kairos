import { StyleSheet, View } from 'react-native';
import { Text, colour, spacing } from '@kairos/ui';
import { homeTimeZone } from '../src/fixtures/calendar';

/**
 * The second destination of the shell. Real settings (FR-15) are P2; this screen exists so the
 * navigation structure is a structure, and so the resolved home zone is visible while the
 * client still runs on fixtures.
 */
export default function SettingsScreen() {
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <View style={styles.screen}>
      <Row label="Home time zone" value={homeTimeZone} />
      <Row label="Device time zone" value={deviceTimeZone} />
      <Row label="Data source" value="Fixtures — the API is wired up in P2" />
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colour.background,
    padding: spacing.md,
    gap: spacing.lg,
  },
  row: { gap: spacing.xs / 2 },
});
