// @vitest-environment jsdom
/**
 * Reminders reaching the OS (FR-6) — the seam between the plan and the phone.
 *
 * `reminders.test.ts` settles *what* should be scheduled. This file is about *when* the app
 * bothers: nothing without permission, everything again when the calendar changes, and — the
 * one that matters most — the old alerts taken down before the new ones go up, because an alert
 * for an event that has been deleted is the failure people remember about a calendar.
 *
 * The calendar is driven through the store rather than through the board, because what is under
 * test is the provider's reaction to a change and not the screen that causes one; the board's
 * own edit loop is `calendar-screen.test.tsx`.
 *
 * `expo-notifications` is stubbed by `vitest.config.ts`; only the platform is substituted, so
 * `src/notifications.ts` still does all of its own work.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Platform } from 'react-native';
import { draftFromEvent } from '@kairos/ui';
import { CalendarStoreProvider, useCalendarStore } from '../src/calendar-store';
import { RemindersProvider, useReminders } from '../src/reminder-scheduler';
import { NoticeProvider } from '../src/notices';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { AuthProvider } from '../src/auth/session';
import { EVENTS_KEY } from '../src/event-storage';
import { notificationState } from './expo-notifications';
import type { StoredEvent } from '../src/calendar-store';

afterEach(cleanup);

/** The zone `test/fixtures/calendar.ts` writes its instants against — see `test/screen.tsx`. */
const FIXTURE_TIME_ZONE = 'Europe/Zagreb';

const HOUR = 3_600_000;

/** An event far enough out that its alerts are always still ahead of the test clock. */
function soon(over: Partial<StoredEvent> = {}): StoredEvent {
  const startMs = Date.now() + 48 * HOUR;
  return {
    id: 'e1',
    title: 'Coffee with Ana',
    startMs,
    endMs: startMs + 30 * 60_000,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [10, 60],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
    ...over,
  };
}

/** Plain DOM buttons: the calendar is the subject here, not any screen that edits one. */
function Controls() {
  const store = useCalendarStore();
  const reminders = useReminders();
  return (
    <>
      <button type="button" onClick={() => store.remove('e1')}>
        remove
      </button>
      <button
        type="button"
        onClick={() => store.save(draftFromEvent(soon({ id: 'e2' }), '', '', [10]))}
      >
        add
      </button>
      <output>{store.ready ? 'ready ' + reminders.scheduled : 'reading'}</output>
    </>
  );
}

function launch(events: StoredEvent[]) {
  localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
  return render(
    <HomeTimeZoneProvider initial={FIXTURE_TIME_ZONE}>
      <NoticeProvider>
        {/* The shell puts `AuthProvider` above the calendar (`app/(app)/_layout.tsx`), and since #69 the
            store reads it to decide whether it is the synced one or the local one. `client={null}`
            is the signed-out build these tests are about: the calendar is AsyncStorage's, which is
            what every assertion below was written against. */}
        <AuthProvider client={null}>
          <CalendarStoreProvider>
            <RemindersProvider>
              <Controls />
            </RemindersProvider>
          </CalendarStoreProvider>
        </AuthProvider>
      </NoticeProvider>
    </HomeTimeZoneProvider>,
  );
}

/** The identifiers currently pending, which is the whole of what the OS was told. */
function pending(): string[] {
  return notificationState.scheduled.map((request) => request.identifier ?? '');
}

/** The Android channel one pending notification names. Ignored on iOS, and absent in neither. */
function channelOf(identifier: string): string | undefined {
  const request = notificationState.scheduled.find((it) => it.identifier === identifier);
  return (request?.trigger as { channelId?: string } | undefined)?.channelId;
}

describe('without permission', () => {
  it('schedules nothing, however many alerts the calendar carries', async () => {
    launch([soon()]);

    await waitFor(() => expect(notificationState.cancels).toBeGreaterThan(0));
    expect(pending()).toEqual([]);
  });

  it('never asks on its own — the permission is read, and asking is a press', async () => {
    launch([soon()]);

    await waitFor(() => expect(notificationState.cancels).toBeGreaterThan(0));
    expect(notificationState.asked).toBe(false);
  });

  it('reads the answer again on every resume, because the OS can change it (#97)', async () => {
    // The editor can now send somebody to the phone's own notification settings — the one way
    // out of a permission the OS will not ask about again. Read once on mount, a reader who
    // granted it there and came back would find the app still saying their alerts will not be
    // delivered, with nothing short of a restart to correct it.
    notificationState.permission = { granted: false, canAskAgain: false };
    launch([soon()]);
    await waitFor(() => expect(notificationState.cancels).toBeGreaterThan(0));
    expect(pending()).toEqual([]);

    notificationState.permission = { granted: true, canAskAgain: false };
    // What `AppState` is on this target: `react-native-web` reports `active` from the document's
    // own visibility, and this is the event it listens to.
    document.dispatchEvent(new Event('visibilitychange'));

    await waitFor(() => expect(pending().length).toBeGreaterThan(0));
    // Still never asked: a resume reads, it does not prompt.
    expect(notificationState.asked).toBe(false);
  });
});

describe('with permission', () => {
  it('lays down one notification per alert, soonest first', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon()]);

    // An hour before fires before ten minutes before — the plan is in delivery order, which is
    // the order the 60-notification cap has to be taken from.
    await waitFor(() => expect(pending()).toEqual(['e1@60', 'e1@10']));
  });

  it('says what the event is and when, in the one clock', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon()]);

    await waitFor(() => expect(notificationState.scheduled).toHaveLength(2));
    expect(notificationState.scheduled[0]!.content.title).toBe('Coffee with Ana');
    expect(notificationState.scheduled[0]!.content.body).toMatch(/\d\d:\d\d – \d\d:\d\d$/);
  });

  it('carries the event id, so a tap can eventually open the right event', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon()]);

    await waitFor(() => expect(notificationState.scheduled).toHaveLength(2));
    expect(notificationState.scheduled[0]!.content.data).toEqual({ eventId: 'e1' });
  });

  it('reports how many are waiting, which is the only way to check the feature works', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon()]);

    await waitFor(() => expect(screen.getByText('ready 2')).toBeTruthy());
  });

  it('lays the whole plan down again when an event is added', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon()]);
    await waitFor(() => expect(pending()).toHaveLength(2));
    const cancelsBefore = notificationState.cancels;

    fireEvent.click(screen.getByText('add'));

    await waitFor(() => expect(notificationState.cancels).toBeGreaterThan(cancelsBefore));
    await waitFor(() => expect(pending()).toEqual(['e1@60', 'e1@10', 'e2@10']));
  });

  it('posts an alarm to the alarm channel and everything else to the alert one (#49)', async () => {
    // The channel is the whole of what an alarm *is* on Android — a channel is immutable once
    // created, so the loudness, the alarm audio stream and the vibration are all fixed at its
    // creation and cannot be set per notification. Which channel a notification names is
    // therefore the one decision that reaches the OS, and it is worth pinning.
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon({ id: 'e1', alerts: [10], alarm: true }), soon({ id: 'e2', alerts: [10] })]);

    await waitFor(() => expect(pending()).toHaveLength(2));

    // The id carries a version because a channel cannot be corrected, and what an alarm *is* has
    // now changed twice: `event-alarms` baked the notification chime, `event-alarms-v2` the
    // phone's alarm tone, and `-v3` is silent. `notifications.ts` says why each cost an id.
    expect(channelOf('e1@10')).toBe('event-alarms-v3');
    // `-v2` because an alert stopped vibrating (#97): the vibration is the alarm's alone now.
    expect(channelOf('e2@10')).toBe('event-alerts-v2');
  });

  it('makes an alert sound without vibrating, and retires the channel that did (#97)', async () => {
    // The owner's split: the Alarm switch on means the phone vibrates, off means only the sound
    // of the alerts that are set. A channel's vibration is fixed at creation, so the alert
    // channel has to be a new id with vibration off, and the old one has to go.
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    try {
      notificationState.permission = { granted: true, canAskAgain: false };
      launch([soon({ id: 'e2', alerts: [10] })]);

      await waitFor(() => expect(pending()).toHaveLength(1));
      expect(notificationState.channels['event-alerts-v2']).toMatchObject({ enableVibrate: false });
      expect(notificationState.channels['event-alerts']).toBeUndefined();
      expect(notificationState.deletedChannels).toContain('event-alerts');
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
    }
  });

  it('leaves nothing pending for an event that has been deleted', async () => {
    // The alert for a deleted event is the one a calendar must never deliver, and cancelling
    // everything before each plan is what makes that unreachable rather than merely handled.
    notificationState.permission = { granted: true, canAskAgain: false };
    launch([soon()]);
    await waitFor(() => expect(pending()).toHaveLength(2));

    fireEvent.click(screen.getByText('remove'));

    await waitFor(() => expect(pending()).toEqual([]));
  });
});
