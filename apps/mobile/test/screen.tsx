import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@kairos/ui';
import { SettingsProvider } from '../src/calendar-settings';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import { CalendarStoreProvider } from '../src/calendar-store';
import { TaskStoreProvider } from '../src/task-store';
import { AccountsProvider } from '../src/accounts';
import { EntitlementsProvider } from '../src/entitlements-store';
import { RemindersProvider } from '../src/reminder-scheduler';
import { NoticeHost, NoticeProvider } from '../src/notices';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { AuthProvider } from '../src/auth/session';
import type { CalendarSettings } from '../src/settings-storage';
import type { ReminderPermission } from '../src/reminders';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Roughly a notched phone: the screen reads `insets.top`, so it cannot be zero everywhere. */
const INSETS = { top: 47, left: 0, right: 0, bottom: 34 };

/** The zone `test/fixtures/calendar.ts` writes its instants against. */
const FIXTURE_TIME_ZONE = 'Europe/Zagreb';

/**
 * Render a screen inside the providers `app/(app)/_layout.tsx` puts above every route.
 *
 * `CalendarStoreProvider` is one of them: the board and the search screen read one calendar
 * through it, so a screen rendered without it throws rather than quietly holding its own copy.
 * `TaskStoreProvider` sits inside it for the same reason, as the shell puts it (#467).
 *
 * `SafeAreaProvider` is given `initialMetrics` rather than left to measure: jsdom never fires
 * the native measurement, so without them every inset is zero and the one thing the top inset
 * exists to prove — that the board title clears the status bar — would be untestable.
 *
 * `systemScheme` is pinned for the same reason `packages/ui`'s harness pins it: `useColorScheme()`
 * reports `light` under jsdom whatever the test needs.
 *
 * `SettingsProvider` is given its settings rather than left to read them, which is the one place
 * this harness differs from the shell. In the app the provider draws nothing until the device
 * answers; here the answer is the test's, so a screen is on screen from the first commit and a
 * test that is about the week start can start from the week start it means.
 *
 * `HomeTimeZoneProvider` is pinned for the same reason again, and it is the one pin that is
 * load-bearing for every other file here: the shell resolves the phone's zone, so left to
 * itself a suite would draw whichever week is current on the machine running it. Zagreb is
 * chosen because it is the zone the fixtures were written in, so the assertions that predate
 * this provider still mean what they meant.
 *
 * `AccountsProvider` sits inside the calendar store, where the shell puts it (#250): the board's
 * event editor names the account a calendar came from, so it is no longer Settings' alone. With
 * no project it asks the server nothing, which is every test here but the ones about accounts.
 *
 * `RemindersProvider` is given its permission for the same reason, and defaults to the answer a
 * phone that has never been asked gives — so the Settings screen's Allow button is what a test
 * meets unless it says otherwise. It is also told whether this platform has an alarm-sound
 * screen, which under jsdom is always `false` and is therefore the one capability a test cannot
 * reach by any other route.
 *
 * `deliversAlarms` is the third of those and defaults *from* the second, so the two Android
 * capabilities move together: today a platform that has an alarm channel screen is exactly one
 * that delivers alarms, and no test needs to separate them.
 *
 * `NoticeHost` is drawn below the screen, as `app/(app)/_layout.tsx` draws it below every route. It
 * renders nothing while nothing has failed and nothing has been said, so it costs the suite
 * nothing and makes the strip reachable from the tests that are about it.
 *
 * `AuthProvider` defaults to **no project**, which is what a harness has and what a build with no
 * environment configured has — the Settings account row says so and nothing else on any screen
 * moves. A test about signing in hands over a fake project instead.
 */
export function renderScreen(
  ui: ReactElement,
  width = 1280,
  settings = DEFAULT_SETTINGS,
  permission: ReminderPermission = 'undetermined',
  canOpenAlarmSettings = false,
  homeTimeZone = FIXTURE_TIME_ZONE,
  deliversAlarms = canOpenAlarmSettings,
  authClient: SupabaseClient | null = null,
) {
  setViewportWidth(width);
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width, height: 800 }, insets: INSETS }}
    >
      <AuthProvider client={authClient}>
        <ThemeProvider initial="light" systemScheme="light">
          <HomeTimeZoneProvider initial={homeTimeZone}>
            <NoticeProvider>
              <SettingsProvider initial={settings}>
                <CalendarStoreProvider>
                  <TaskStoreProvider>
                    <AccountsProvider>
                      <EntitlementsProvider>
                        <RemindersProvider
                          initialPermission={permission}
                          canOpenAlarmSettings={canOpenAlarmSettings}
                          deliversAlarms={deliversAlarms}
                        >
                          {ui}
                          {/* The shell draws it below every route, and it draws nothing until
                            something is reported or said — so every screen gets it, the way
                            every screen has it, and no test that is not about the strip sees a
                            change. */}
                          <NoticeHost />
                        </RemindersProvider>
                      </EntitlementsProvider>
                    </AccountsProvider>
                  </TaskStoreProvider>
                </CalendarStoreProvider>
              </SettingsProvider>
            </NoticeProvider>
          </HomeTimeZoneProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>,
  );
}

/**
 * `useWindowDimensions` reads `document.documentElement.clientWidth` through
 * `react-native-web`'s `Dimensions` — not `window.innerWidth` — and caches the result until a
 * `resize`. jsdom performs no layout, so that measurement is 0 unless it is defined here, and
 * every test would silently run at the narrow breakpoint.
 */
function setViewportWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: width,
    configurable: true,
  });
  Object.defineProperty(document.documentElement, 'clientHeight', {
    value: 800,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

/**
 * Render a screen and wait until the calendar store has read the device's copy of the calendar.
 *
 * `useCalendarEvents` draws nothing until that read lands (it is a correctness gate — see the
 * hook), and the read is a promise on every target including this one, where AsyncStorage is
 * `localStorage` behind a `Promise`. So the board is genuinely absent on first commit and every
 * assertion about it has to be made after an await, not merely by convention.
 *
 * The New button is the thing waited on because it is on the board at every width and in every
 * view, so no test has to know which one it is about to assert on.
 */
export async function renderScreenReady(
  ui: ReactElement,
  width = 1280,
  settings?: CalendarSettings,
  permission?: ReminderPermission,
  homeTimeZone?: string,
  /** Whether this platform delivers alarms — a board test about one has to say so (#49). */
  deliversAlarms = false,
) {
  const result = renderScreen(
    ui,
    width,
    settings,
    permission,
    undefined,
    homeTimeZone,
    deliversAlarms,
  );
  await screen.findByRole('button', { name: 'New event' });
  return result;
}

/**
 * The day keys currently on screen, in order.
 *
 * Both calendar views tag every day cell `day:YYYY-MM-DD`, which is the one part of the rendered
 * output that does not move with the viewer's locale: the cells say their date as a person would,
 * formatted with `Intl` (#731), and would make these assertions depend on the machine running them.
 */
export function shownDayKeys(): string[] {
  return Array.from(document.querySelectorAll('[data-testid^="day:"]')).map((node) =>
    (node.getAttribute('data-testid') ?? '').slice(4),
  );
}

/** The cell for one day, by its key, whatever the locale says it as. */
export function dayCell(key: string): HTMLElement | null {
  return document.querySelector(`[data-testid="day:${key}"]`);
}
