import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme, CAPS_LETTER_SPACING, typography } from '@kairos/ui';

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
          tabBarActiveTintColor: colour.accent,
          tabBarInactiveTintColor: colour.textMuted,
          tabBarStyle: {
            backgroundColor: colour.surface,
            borderTopColor: colour.border,
          },
          tabBarLabelStyle: {
            fontSize: typography.caption.fontSize,
            fontWeight: typography.label.fontWeight,
            textTransform: 'uppercase',
            letterSpacing: CAPS_LETTER_SPACING,
          },
          headerStyle: { backgroundColor: colour.background },
          headerTintColor: colour.text,
          headerTitleStyle: {
            fontSize: typography.heading.fontSize,
            fontWeight: typography.heading.fontWeight,
            letterSpacing: CAPS_LETTER_SPACING,
            textTransform: 'uppercase',
          },
          headerShadowVisible: false,
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Calendar' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </>
  );
}
