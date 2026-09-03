import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, spacing, useTheme } from '@kairos/ui';
import { AppearanceProvider } from '../src/appearance';

/**
 * The navigation shell (P1, restyled P2). Two destinations is the smallest structure that is
 * honestly a shell; P2 grows the calendar tab into the day/week/month/agenda views (FR-4) and
 * adds search.
 *
 * `AppearanceProvider` sits above everything, so the day and night benches are one switch away
 * for every screen — and so the switch is still where it was left after a restart (FR-15). Tabs
 * are labelled, not icon-only, so the destination never depends on recognising a glyph (NFR-6) —
 * and the labels are tracked uppercase, the way every other control in the product names itself.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppearanceProvider>
        <Shell />
      </AppearanceProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { colour, scheme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          // The board header is the first thing on screen: the navigator's own title was a
          // tracked-caps kicker sitting directly above it, saying what the tab bar already says.
          headerShown: false,
          // `accent` is the cord, and tension is what it means: now, today, selection, focus.
          // Which screen you are on is a selection, so the live destination is the one place in
          // the shell the cord appears — carried with weight and a rule, never by ink alone.
          tabBarActiveTintColor: colour.accent,
          tabBarInactiveTintColor: colour.textMuted,
          // Kairos has no icon set, and the navigator's placeholder glyph is not one. Until a
          // drawn mark exists the labels carry the destination on their own — which means the
          // label has to carry *selection* too, on weight and a rule, not on ink value alone
          // (NFR-6).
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
                  borderTopColor: focused ? colour.accent : 'transparent',
                },
              ]}
            >
              {children}
            </Text>
          ),
          tabBarStyle: {
            backgroundColor: colour.surface,
            borderTopColor: colour.border,
            // The bar is sized here rather than left to the navigator's default. Its default is
            // measured for a label alone, and this label carries a 2dp selection rule and its
            // padding above the type — six pixels the default does not know about, which put the
            // descenders of CALENDAR and SETTINGS below the bottom edge of the screen on a phone.
            // The inset is added rather than assumed: the navigator only pads for its own default.
            height: TAB_BAR_HEIGHT + insets.bottom,
            paddingBottom: insets.bottom,
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Calendar' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </>
  );
}

/** The bar without its safe-area inset: 2dp rule + 4dp padding + a caption line, with air. */
const TAB_BAR_HEIGHT = 58;

const styles = StyleSheet.create({
  // The rule above the live destination is the cord: a line under tension marking a selection,
  // which is what the accent means everywhere else in the product.
  tabLabel: { borderTopWidth: 2, paddingTop: spacing.xs, textAlign: 'center' },
});
