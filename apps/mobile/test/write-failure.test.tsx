// @vitest-environment jsdom
/**
 * A failed write is stated and can be tried again (NFR-9).
 *
 * The requirement is that a storage or sync failure is **visible and retryable, never silent**.
 * Until this landed, all three stores caught their failure and `console.warn`ed it, which on a
 * phone is nowhere: the event was on the board, not on the disk, and gone at the next launch.
 *
 * The device is `window.localStorage`, which is what AsyncStorage is on the web target this
 * harness runs. A failure is provoked by making `setItem` throw the way a browser with site data
 * blocked, or a device out of space, actually does — rather than by mocking the storage module,
 * so what is tested is the path the shipped code takes.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@kairos/ui';
import CalendarScreen from '../app/(app)/index';
import CalendarSettings from '../app/(app)/settings/calendar';
import { SettingsProvider } from '../src/calendar-settings';
import { CalendarStoreProvider } from '../src/calendar-store';
import { TaskStoreProvider } from '../src/task-store';
import { AccountsProvider } from '../src/accounts';
import { RemindersProvider } from '../src/reminder-scheduler';
import { NoticeHost, NoticeProvider, useNotices } from '../src/notices';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { AuthProvider } from '../src/auth/session';

/** The zone `test/fixtures/calendar.ts` writes its instants against — see `test/screen.tsx`. */
const FIXTURE_TIME_ZONE = 'Europe/Zagreb';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const INSETS = { top: 47, left: 0, right: 0, bottom: 34 };
const WIDTH = 1280;

let setItem: typeof Storage.prototype.setItem;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  setItem = Storage.prototype.setItem;
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: WIDTH,
    configurable: true,
  });
});

afterEach(() => {
  Storage.prototype.setItem = setItem;
  cleanup();
  vi.useRealTimers();
});

/** Make every write to the device fail, the way a blocked or full one does. */
function breakStorage() {
  Storage.prototype.setItem = () => {
    throw new DOMException('QuotaExceededError');
  };
}

/** Let writes through again — the state a retry is pressed in. */
function fixStorage() {
  Storage.prototype.setItem = setItem;
}

/**
 * The shell's own composition, including the host, minus the navigator.
 *
 * `NoticeProvider` is above the three stores and `NoticeHost` is below them, which is exactly
 * what `app/(app)/_layout.tsx` does and the reason the two are separate components: a provider mounted
 * above `AppearanceProvider` has no palette to draw a strip with.
 */
function App({ screen: which = 'calendar' }: { screen?: 'calendar' | 'settings' } = {}) {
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
                    {/* Where the shell puts it since #250. No project, so it asks nothing. */}
                    <AccountsProvider>
                      <RemindersProvider>
                        {which === 'calendar' ? <CalendarScreen /> : <CalendarSettings />}
                        <NoticeHost />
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

const CALENDAR_FAILED = 'Your calendar could not be saved to this device.';
const SETTINGS_FAILED = 'Your settings could not be saved to this device.';
const SYNC_DISCARDED = 'Some changes could not be synced to your account, and have been discarded.';

/**
 * Create an event through the board's own New button and save it.
 *
 * Titled, so the block it draws has a name to find it by. "Dentist" carries no day and no time,
 * so FR-12's parse reads it and changes nothing — this file is about the write, not the parse.
 */
async function addEvent(title = 'Dentist') {
  fireEvent.click(await screen.findByRole('button', { name: 'New event' }));
  fireEvent.change(await screen.findByLabelText('Title'), { target: { value: title } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

describe('a write that did not land (NFR-9)', () => {
  it('says nothing while writes are landing', async () => {
    render(<App />);
    await addEvent();

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('states that the calendar could not be saved', async () => {
    render(<App />);
    breakStorage();

    await addEvent();

    expect(await screen.findByText(CALENDAR_FAILED)).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('offers a retry rather than only reporting the failure', async () => {
    render(<App />);
    breakStorage();
    await addEvent();

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('stops saying so once the retry has landed', async () => {
    render(<App />);
    breakStorage();
    await addEvent();
    await screen.findByText(CALENDAR_FAILED);

    fixStorage();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.queryByText(CALENDAR_FAILED)).toBeNull());
  });

  it('keeps saying so when the retry fails too — the device is still broken', async () => {
    render(<App />);
    breakStorage();
    await addEvent();
    await screen.findByText(CALENDAR_FAILED);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    // Deliberately not a `waitFor` on its absence, which would pass instantly: the strip has to
    // still be there after the retry has had its turn.
    await Promise.resolve();
    expect(screen.getByText(CALENDAR_FAILED)).toBeTruthy();
  });

  it('writes what the store holds now, not the payload that failed', async () => {
    // The event that could not be saved is deleted before the retry. Writing the failed array
    // back would put it on the disk after the user removed it — the one thing a retry must not
    // do, and the reason the store keeps a ref rather than closing over `next`.
    render(<App />);
    breakStorage();
    await addEvent();
    await screen.findByText(CALENDAR_FAILED);

    fireEvent.click(screen.getByRole('button', { name: /^Dentist/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete event' }));
    fixStorage();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.queryByText(CALENDAR_FAILED)).toBeNull());
    const stored = JSON.parse(window.localStorage.getItem('kairos.events.v1') ?? '[]') as {
      title: string;
    }[];
    expect(stored.some((event) => event.title === 'Dentist')).toBe(false);
  });

  /**
   * Two stores outstanding at once, which no screen can provoke on its own: the board reads the
   * settings and the Settings screen writes them (`app/index.tsx`), so nothing writes both. The
   * ordering lives in `NoticeHost` rather than in either store, so this is the one test here that
   * reports through `useNotices` directly instead of through a screen.
   *
   * `settings` is reported **first** on purpose. If the strip went by arrival it would say
   * `settings`; `ORDER` is what makes it say `calendar`, and reporting them in the wrong order is
   * the only way to tell the two apart. The second assertion is the other half of the rule — one
   * strip, not a stack of them saying the same thing about the device three times over.
   */
  it('states the costliest of two outstanding failures, not the first to arrive', async () => {
    function ReportBoth() {
      const { report } = useNotices();
      return (
        <button
          onClick={() => {
            report('settings', async () => false);
            report('events', async () => false);
          }}
        >
          Break both
        </button>
      );
    }

    render(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: WIDTH, height: 800 }, insets: INSETS }}
      >
        <ThemeProvider initial="light" systemScheme="light">
          <NoticeProvider>
            <ReportBoth />
            <NoticeHost />
          </NoticeProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Break both' }));

    expect(await screen.findByText(CALENDAR_FAILED)).toBeTruthy();
    expect(screen.queryByText(SETTINGS_FAILED)).toBeNull();
  });

  it('states a settings failure in its own terms, not the calendar’s', async () => {
    // The three do not cost the same, and telling someone their calendar is at risk when it was
    // a setting that failed would spend the credibility the first sentence needs.
    render(<App screen="settings" />);
    breakStorage();

    fireEvent.click(await screen.findByRole('tab', { name: 'Sunday' }));

    expect(await screen.findByText(SETTINGS_FAILED)).toBeTruthy();
    expect(screen.queryByText(CALENDAR_FAILED)).toBeNull();
  });
});

/**
 * The one failure that is already final (ADR-002, NFR-9).
 *
 * A write the server refused outright — a constraint, or RLS — is discarded by the connector so
 * the queue behind it can move, and there is nothing a retry could do about it: the row would be
 * refused again. That makes it the one source in the strip with no action but being read, and
 * the reason `report`'s retry is optional at all.
 */
describe('a write the server discarded (ADR-002)', () => {
  function Host({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: WIDTH, height: 800 }, insets: INSETS }}
      >
        <ThemeProvider initial="light" systemScheme="light">
          <NoticeProvider>
            {children}
            <NoticeHost />
          </NoticeProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  /** A button per source, so a test can provoke exactly the combination it is about. */
  function Report() {
    const { report } = useNotices();
    return (
      <>
        <button onClick={() => report('sync')}>Discard</button>
        <button onClick={() => report('events', async () => false)}>Break events</button>
      </>
    );
  }

  it('says so in its own terms, not the device’s', async () => {
    // The calendar sentence would be a lie here: this device saved the event perfectly well.
    render(
      <Host>
        <Report />
      </Host>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(await screen.findByText(SYNC_DISCARDED)).toBeTruthy();
    expect(screen.queryByText(CALENDAR_FAILED)).toBeNull();
  });

  it('offers acknowledgement rather than a retry that would be refused again', async () => {
    render(
      <Host>
        <Report />
      </Host>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(await screen.findByRole('button', { name: 'Dismiss' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('goes away when it has been read, because nothing else will clear it', async () => {
    render(
      <Host>
        <Report />
      </Host>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await screen.findByText(SYNC_DISCARDED);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    await waitFor(() => expect(screen.queryByText(SYNC_DISCARDED)).toBeNull());
  });

  it('speaks before a failure that has not happened for good yet', async () => {
    // `events` is a write that may well land on the next press; this one never will. Ordering it
    // second would hide a permanent loss behind a temporary one.
    render(
      <Host>
        <Report />
      </Host>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Break events' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(await screen.findByText(SYNC_DISCARDED)).toBeTruthy();
    expect(screen.queryByText(CALENDAR_FAILED)).toBeNull();

    // And the one underneath is still there to be retried once this has been read.
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(await screen.findByText(CALENDAR_FAILED)).toBeTruthy();
  });
});

/**
 * A connection the account keeps refusing (#117, NFR-9). Nothing is lost — every change is on the
 * device — but nothing will sync until something outside the phone changes, and the only other
 * sign of it was a muted `Waiting to sync` in Settings that reads exactly like being offline.
 */
describe('a sync connection that is refused', () => {
  const REFUSED =
    'This phone can’t sync with your account right now. Your changes are kept on this device.';

  function Host({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: WIDTH, height: 800 }, insets: INSETS }}
      >
        <ThemeProvider initial="light" systemScheme="light">
          <NoticeProvider>
            {children}
            <NoticeHost />
          </NoticeProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  function Report() {
    const { report } = useNotices();
    return (
      <>
        <button onClick={() => report('connection')}>Refuse</button>
        <button onClick={() => report('events', async () => false)}>Break events</button>
      </>
    );
  }

  it('says nothing is lost, and offers acknowledgement rather than a retry', async () => {
    // PowerSync is already retrying on its own; a Retry here would be a button that does nothing.
    render(
      <Host>
        <Report />
      </Host>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Refuse' }));

    expect(await screen.findByText(REFUSED)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('gives way to a calendar that could not be saved to the device', async () => {
    render(
      <Host>
        <Report />
      </Host>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Refuse' }));
    fireEvent.click(screen.getByRole('button', { name: 'Break events' }));

    expect(await screen.findByText(CALENDAR_FAILED)).toBeTruthy();
    expect(screen.queryByText(REFUSED)).toBeNull();
  });
});
