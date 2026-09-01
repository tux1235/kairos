import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colour } from '@kairos/ui';

/**
 * The navigation shell (P1). Two destinations is the smallest structure that is honestly a
 * shell; P2 grows the calendar tab into the day/week/month/agenda views (FR-4) and adds search.
 *
 * Tabs are labelled, not icon-only, so the destination never depends on recognising a glyph
 * (NFR-6).
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: colour.accent,
          tabBarInactiveTintColor: colour.textMuted,
          headerStyle: { backgroundColor: colour.background },
          headerTintColor: colour.text,
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Calendar' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </SafeAreaProvider>
  );
}
