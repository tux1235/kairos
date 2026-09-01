import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text, ThemeProvider, spacing, useTheme } from '@kairos/ui';

/**
 * The navigation shell (P1, restyled P2). Two destinations is the smallest structure that is
 * honestly a shell; P2 grows the calendar tab into the day/week/month/agenda views (FR-4) and
 * adds search.
 *
 * `ThemeProvider` sits above everything, so the day and night boards are one switch away for
 * every screen. Tabs are labelled, not icon-only, so the destination never depends on
 * recognising a glyph (NFR-6) — and the labels are set as signage, tracked and uppercase.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Shell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { colour, scheme } = useTheme();

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          // The board header is the first thing on screen: the navigator's own title was a
          // tracked-caps kicker sitting directly above it, saying what the tab bar already says.
          headerShown: false,
          // Not `accent`. The station red means *now* and nothing else, so it cannot also mean
          // "which screen you are on" — the active tab is carried by ink and weight instead.
          tabBarActiveTintColor: colour.text,
          tabBarInactiveTintColor: colour.textMuted,
          // Kairos has no icon set, and the navigator's placeholder glyph is not one. Until a
          // drawn mark exists the labels carry the destination on their own — which means the
          // label has to carry *selection* too, on weight and a rule, not on ink value alone
          // (NFR-6). Taking the station red off navigation was right; replacing it with nothing
          // would have left this one control saying "which screen" in colour only.
          tabBarIcon: () => null,
          tabBarLabel: ({ focused, color, children }) => (
            <Text
              variant="caption"
              caps
              numberOfLines={1}
              style={[
                styles.tabLabel,
                {
                  color,
                  fontWeight: focused ? '700' : '400',
                  borderTopColor: focused ? colour.text : 'transparent',
                },
              ]}
            >
              {children}
            </Text>
          ),
          tabBarStyle: {
            backgroundColor: colour.surface,
            borderTopColor: colour.border,
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Calendar' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </>
  );
}

const styles = StyleSheet.create({
  // The rule above the live destination is the signage version of a selected tab: rank by rule,
  // the way the rest of the board does it.
  tabLabel: { borderTopWidth: 2, paddingTop: spacing.xs, textAlign: 'center' },
});
