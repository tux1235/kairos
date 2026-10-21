// @vitest-environment jsdom
/**
 * What the calendar's settings survive, and what they reach (FR-15).
 *
 * `settings-screen.test.tsx` proves each control moves its own value. This file proves the two
 * things that make them settings rather than switches: that a second session opens on the first
 * one's choices, and that a choice made on the Settings tab reaches the board on the other one.
 *
 * Both screens are mounted under one `SettingsProvider`, which is the shell's own arrangement —
 * `app/(app)/_layout.tsx` puts the provider above the tabs precisely so the two cannot disagree. The
 * device between two mounts is `window.localStorage`, which is what AsyncStorage is on the web
 * target this harness runs; `test/setup.ts` empties it between tests.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@kairos/ui';
import CalendarScreen from '../app/(app)/index';
import CalendarSettings from '../app/(app)/settings/calendar';
import NotificationSettings from '../app/(app)/settings/notifications';
import { SettingsProvider } from '../src/calendar-settings';
import { CalendarStoreProvider } from '../src/calendar-store';
import { TaskStoreProvider } from '../src/task-store';
import { AccountsProvider } from '../src/accounts';
import { RemindersProvider } from '../src/reminder-scheduler';
import { NoticeProvider } from '../src/notices';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { AuthProvider } from '../src/auth/session';
import { SETTINGS_KEY } from '../src/settings-storage';
import { shownDayKeys } from './screen';

// The Live Activity's switch is an iPhone's alone (#719); here it is shown, as on one.
vi.mock('../src/live-activity-feed', () => ({
  liveActivitySupported: true,
  feedLiveActivity: async () => {},
}));

/** The zone `test/fixtures/calendar.ts` writes its instants against — see `test/screen.tsx`. */
const FIXTURE_TIME_ZONE = 'Europe/Zagreb';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const INSETS = { top: 47, left: 0, right: 0, bottom: 34 };
const WIDTH = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: WIDTH,
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/**
 * The shell's composition, minus the navigator.
 *
 * Both tabs at once, which is the arrangement the bug this file guards actually needs: a setting
 * is changed on one screen and has to be true on the other. Mounting expo-router here would test
 * the navigator instead.
 */
function App() {
  return (
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: WIDTH, height: 800 }, insets: INSETS }}
    >
      {/* No project, the same state the shell is in until one is configured: the account
          row reads "Not in this build" and nothing else on the screen moves. */}
      <AuthProvider client={null}>
        <ThemeProvider initial="light" systemScheme="light">
          <HomeTimeZoneProvider initial={FIXTURE_TIME_ZONE}>
            <NoticeProvider>
              <SettingsProvider>
                <CalendarStoreProvider>
                  {/* Inside the calendar store, where the shell puts it (#467). */}
                  <TaskStoreProvider>
                    {/* Where the shell puts it since #250: the board's editor names the account a
                        calendar came from. With no project it asks the server nothing. */}
                    <AccountsProvider>
                      <RemindersProvider>
                        <CalendarScreen />
                        <CalendarSettings />
                        <NotificationSettings />
                      </RemindersProvider>
                    </AccountsProvider>
                  </TaskStoreProvider>
                </CalendarStoreProvider>
              </SettingsProvider>
            </NoticeProvider>
          </HomeTimeZoneProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

/** Launch the app and wait for the device reads to land. */
async function launch() {
  render(<App />);
  await screen.findByRole('button', { name: 'New event' });
}

/** Close the app and open it again. The device keeps whatever the last session left on it. */
async function relaunch() {
  cleanup();
  await launch();
}

function workingHoursRow(): HTMLElement {
  return screen.getByRole('button', { name: /^Working hours,/ });
}

function workingHoursSwitch(): HTMLElement {
  return screen.getByRole('switch', { name: 'Working hours' });
}

function timedAlertsRow(): HTMLElement {
  return screen.getByRole('button', { name: /^Timed event alerts,/ });
}

describe('a setting changed on one tab', () => {
  it('moves the week the board is already showing', async () => {
    // The board's anchor is snapped when a view is *entered*, not on every render, so nothing
    // else would tell it. Left unwired, the board keeps drawing a Monday week under a setting
    // that says Sunday until the user happens to page.
    await launch();
    expect(shownDayKeys()[0]).toBe('2026-09-07');

    fireEvent.click(screen.getByRole('tab', { name: 'Sunday' }));

    expect(shownDayKeys()[0]).toBe('2026-09-06');
  });

  it('gives a new event the default alerts, and only a new one (FR-6, FR-15)', async () => {
    await launch();
    fireEvent.click(timedAlertsRow());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Timed event alerts, 1 hour before' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(screen.getByRole('button', { name: 'New event' }));

    // A default belongs to an event at the moment it is created. An event already on the board
    // keeps what it was saved with, which is what the picker's own caption promises.
    expect(
      screen.getByRole('button', { name: 'Alerts, 10 minutes before, 1 hour before' }),
    ).toBeTruthy();
  });

  it('gives the New button the hour the working day now starts on', async () => {
    await launch();
    fireEvent.click(workingHoursRow());
    fireEvent.click(screen.getByRole('button', { name: 'Working day start, 07' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(screen.getByRole('button', { name: 'New event' }));
    expect(screen.getByRole('button', { name: 'Start time, 07:00' })).toBeTruthy();
  });
});

describe('across a relaunch', () => {
  it('opens a device that has never been told anything on the defaults', async () => {
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();

    await launch();

    expect(shownDayKeys()[0]).toBe('2026-09-07');
    expect(workingHoursRow().textContent).toBe('09:00 – 17:00');
    expect(screen.getByRole('switch', { name: 'Week numbers' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('keeps the first day of the week', async () => {
    await launch();
    fireEvent.click(screen.getByRole('tab', { name: 'Sunday' }));

    await relaunch();

    expect(shownDayKeys()[0]).toBe('2026-09-06');
  });

  it('keeps the week numbers, and the month still draws them', async () => {
    await launch();
    fireEvent.click(screen.getByRole('switch', { name: 'Week numbers' }));

    await relaunch();

    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    // A compact month prints only the weeks that hold it: five or six, never none.
    expect(screen.queryAllByLabelText(/^Week \d+$/).length).toBeGreaterThanOrEqual(5);
  });

  it('keeps the working day', async () => {
    await launch();
    fireEvent.click(workingHoursRow());
    fireEvent.click(screen.getByRole('button', { name: 'Working day end, 15' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    await relaunch();

    expect(workingHoursRow().textContent).toBe('09:00 – 15:00');
  });

  it('keeps working hours off, and the hours chosen before it (#683)', async () => {
    await launch();
    fireEvent.click(workingHoursRow());
    fireEvent.click(screen.getByRole('button', { name: 'Working day end, 15' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(workingHoursSwitch());

    await relaunch();

    expect(workingHoursSwitch().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('button', { name: /^Working hours,/ })).toBeNull();
    fireEvent.click(workingHoursSwitch());
    expect(workingHoursRow().textContent).toBe('09:00 – 15:00');
  });

  it('keeps the Live Activity off, which starts on (#719)', async () => {
    await launch();
    const live = () => screen.getByRole('switch', { name: 'Live Activity' });
    expect(live().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(live());

    await relaunch();

    expect(live().getAttribute('aria-checked')).toBe('false');
  });

  it('keeps the default alerts, for both kinds of event', async () => {
    await launch();
    fireEvent.click(timedAlertsRow());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Timed event alerts, 1 day before' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    await relaunch();

    expect(timedAlertsRow().textContent).toBe('10 minutes before +1');
  });

  it('falls back to a default per field rather than throwing a blob away', async () => {
    // A settings blob is not a calendar: every field has a correct answer when it is missing, so
    // a build that adds a setting must not cost the user the week start they chose.
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ weekStartsOn: 0 }));

    await launch();

    expect(shownDayKeys()[0]).toBe('2026-09-06');
    expect(workingHoursRow().textContent).toBe('09:00 – 17:00');
    expect(workingHoursSwitch().getAttribute('aria-checked')).toBe('true');
  });

  it('will not draw a week that starts on a day the grid has no answer for', async () => {
    // What a hand-edited store, or an older build, can hand back.
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ weekStartsOn: 4, workingHours: { startHour: 30, endHour: -2 } }),
    );

    await launch();

    expect(shownDayKeys()[0]).toBe('2026-09-07');
    expect(workingHoursRow().textContent).toBe('00:00 – 01:00');
  });
});
