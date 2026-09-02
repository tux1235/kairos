import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Switch, Text, spacing, useColour, useTheme } from '@kairos/ui';
import { homeTimeZone } from '../src/fixtures/calendar';

/**
 * The second destination of the shell. Real settings (FR-15) are P2; appearance is the first of
 * them to land, and the rest of this screen still exists so the navigation structure is a
 * structure and the resolved home zone is visible while the client runs on fixtures.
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
 */
export default function SettingsScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const { scheme, toggle } = useTheme();
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colour.background, paddingTop: insets.top + spacing.md },
      ]}
    >
      <View style={styles.row}>
        <View style={styles.switchRow}>
          <Text variant="label" tone="muted" caps>
            Dark mode
          </Text>
          <Switch label="Dark mode" value={scheme === 'dark'} onChange={toggle} />
        </View>
        <Text variant="caption" tone="muted">
          Starts on whatever the phone is set to. After that, this is the setting.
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
});
