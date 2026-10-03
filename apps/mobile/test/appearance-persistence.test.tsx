// @vitest-environment jsdom
/**
 * What the appearance setting survives (FR-15).
 *
 * `settings-screen.test.tsx` proves the switch moves the board inside one session. This file
 * proves the only thing that made it a setting rather than a toggle: that a second session opens
 * on the first one's choice, and that it does so *against* the phone's own setting — which is
 * the entire point of overriding it, and the case a test pinned to a matching system scheme
 * would pass without exercising.
 *
 * Every test therefore does its work, unmounts the whole tree, mounts it again, and asserts on
 * the board that came back. The device between the two mounts is `window.localStorage`, which is
 * what AsyncStorage is on the web target this harness runs; `test/setup.ts` empties it between
 * tests. The native backend is a different implementation behind the same interface — one more
 * line for the P2 device pass (NFR-1).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ColourScheme } from '@kairos/ui';
import SystemSettings from '../app/(app)/settings/system';
import { APPEARANCE_KEY, AppearanceProvider } from '../src/appearance';
import { SettingsProvider } from '../src/calendar-settings';
import { CalendarStoreProvider } from '../src/calendar-store';
import { RemindersProvider } from '../src/reminder-scheduler';
import { NoticeProvider } from '../src/notices';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { AuthProvider } from '../src/auth/session';
import { SafeAreaProvider } from 'react-native-safe-area-context';

afterEach(cleanup);

/** The zone `test/fixtures/calendar.ts` writes its instants against — see `test/screen.tsx`. */
const FIXTURE_TIME_ZONE = 'Europe/Zagreb';

const INSETS = { top: 47, left: 0, right: 0, bottom: 34 };

/**
 * The shell's own composition, minus the navigator.
 *
 * `app/(app)/_layout.tsx` is `SafeAreaProvider` → `AppearanceProvider` → `SettingsProvider` → the tabs;
 * mounting expo-router here would test the navigator rather than the setting, so the provider
 * under test is mounted the way the layout mounts it and Settings stands in for the screen below.
 *
 * `CalendarStoreProvider` and `RemindersProvider` are here because the screen's reminders group
 * reads the OS permission through the second, and the second schedules from the first.
 *
 * `SettingsProvider` is here because the screen reads the rest of FR-15 through it, and it reads
 * the device for real: this file is about what a relaunch keeps, so a provider handed its values
 * would be the one part of the tree not being asked the question.
 */
function App({ systemScheme }: { systemScheme: ColourScheme }) {
  return (
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: INSETS }}
    >
      {/* No project, the same state the shell is in until one is configured: the account
          row reads "Not in this build" and nothing else on the screen moves. */}
      <AuthProvider client={null}>
        <HomeTimeZoneProvider initial={FIXTURE_TIME_ZONE}>
          <NoticeProvider>
            <AppearanceProvider systemScheme={systemScheme}>
              <SettingsProvider>
                <CalendarStoreProvider>
                  <RemindersProvider>
                    <SystemSettings />
                  </RemindersProvider>
                </CalendarStoreProvider>
              </SettingsProvider>
            </AppearanceProvider>
          </NoticeProvider>
        </HomeTimeZoneProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

/** Launch the app on a phone set to this scheme, and wait for the device read to land. */
async function launch(systemScheme: ColourScheme) {
  render(<App systemScheme={systemScheme} />);
  await screen.findByRole('switch', { name: 'Dark mode' });
}

/** Close the app and open it again. The device keeps whatever the last session left on it. */
async function relaunch(systemScheme: ColourScheme) {
  cleanup();
  await launch(systemScheme);
}

/** The switch reads the bench actually showing, so this is the board, not the stored string. */
function showingDark(): boolean {
  return screen.getByRole('switch', { name: 'Dark mode' }).getAttribute('aria-checked') === 'true';
}

function pressSwitch() {
  fireEvent.click(screen.getByRole('switch', { name: 'Dark mode' }));
}

describe('across a relaunch', () => {
  it('opens on the night bench the first time a device runs Kairos, whatever the phone says', async () => {
    // Owner's decision, 2026-09-09, on the first device pass: dark is a **hard** default, not a
    // fallback. A phone set to light is deliberately overridden — `system` is still one of the
    // three choices and is one press away.
    expect(localStorage.getItem(APPEARANCE_KEY)).toBeNull();

    await launch('light');

    expect(showingDark()).toBe(true);
  });

  it('writes nothing until the user chooses something', async () => {
    // A cold start reads `null`, resolves it to `dark`, and must not put that back on the disk:
    // a device that has never been told a preference is different from one told to be dark, and
    // only the second is a decision anybody made. It is also what keeps the default cheap to
    // reverse — nothing to migrate off every device that ever launched.
    await launch('light');

    expect(localStorage.getItem(APPEARANCE_KEY)).toBeNull();
  });

  it('keeps the choice against the phone, which is the whole point of making one', async () => {
    // Chosen *away* from the default now that the default is dark: the assertion that matters is
    // that a decision outlives a relaunch on a phone that disagrees with it, and starting from
    // dark is the only way to make the switch a real choice rather than a no-op.
    await launch('dark');
    expect(showingDark()).toBe(true);

    pressSwitch();
    expect(showingDark()).toBe(false);

    // The phone is still dark, and so is the default. Before this landed, a restart went back.
    await relaunch('dark');
    expect(showingDark()).toBe(false);
  });

  it('keeps a choice that happens to match the phone, and holds it when the phone changes', async () => {
    await launch('dark');

    // Pressing twice lands back on dark — but as a choice this time, not as the phone's answer.
    pressSwitch();
    pressSwitch();
    expect(showingDark()).toBe(true);

    await relaunch('light');
    expect(showingDark()).toBe(true);
  });

  it('lets the phone decide again when what is stored is not a preference', async () => {
    // An older build of this app, or a hand-edited localStorage on the web target. Falling
    // through to the phone is the only answer that cannot render a palette that does not exist.
    localStorage.setItem(APPEARANCE_KEY, 'sepia');

    await launch('dark');

    expect(showingDark()).toBe(true);
  });

  it('draws nothing until the device has answered, so no cold start flashes the wrong bench', async () => {
    localStorage.setItem(APPEARANCE_KEY, 'dark');

    // The read is a promise on every target, so the first commit is genuinely empty rather than
    // merely usually empty. Rendering the light board here and correcting a frame later is the
    // flash this gate exists to prevent.
    render(<App systemScheme="light" />);
    expect(screen.queryByRole('switch', { name: 'Dark mode' })).toBeNull();

    await act(async () => {});
    expect(showingDark()).toBe(true);
  });
});
