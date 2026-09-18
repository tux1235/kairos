import { Stack } from 'expo-router';
import { useColour } from '@kairos/ui';
import { AccountsProvider } from '../../src/accounts';

/**
 * The Settings tab is a stack: an index of five sections, each opening a screen of its own.
 *
 * `initialRouteName` keeps the index under a section that was reached directly — a sign-in link
 * lands on Account (`auth/session.tsx`), and Back from there has to reach Settings rather than
 * leave the tab. The navigator's header is off because every screen draws the board's own
 * (`settings-page.tsx`); the content ground is the bench, so a push never flashes white.
 */
export const unstable_settings = { initialRouteName: 'index' };

export default function SettingsLayout() {
  const colour = useColour();
  // Accounts is read by the index and by its own section, so the list is held once for both.
  return (
    <AccountsProvider>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colour.background } }}
      />
    </AccountsProvider>
  );
}
