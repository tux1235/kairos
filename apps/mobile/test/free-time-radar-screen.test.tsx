// @vitest-environment jsdom
/**
 * Free time and the radar on the real screen (D-4, D-5, #471).
 *
 * `free-time.test.ts` and `radar.test.ts` prove what is asked of core; this proves the wiring:
 * the header's radar counts what the board's own events hold, a fix opens the editor on the
 * occurrence it names, and the layers sheet's switch screens the board.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { EVENTS_KEY } from '../src/event-storage';
import { renderScreenReady } from './screen';
import { RADAR_SEEN_KEY } from '../src/radar-notices';
import { notificationState, press } from './expo-notifications';
import { navigation, resetNavigation } from './expo-router';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;
/** Thursday 10 September 2026, 14:00 in Zagreb. */
const AFTERNOON = Date.parse('2026-09-10T12:00:00.000Z');
const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

function seed(events: Record<string, unknown>[]) {
  localStorage.setItem(
    EVENTS_KEY,
    JSON.stringify(
      events.map((event, index) => ({
        id: `local-${index + 1}`,
        allDay: false,
        colour: '#3B82F6',
        location: '',
        notes: '',
        alerts: [],
        alarm: false,
        rrule: null,
        ...event,
      })),
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A weekly sync, and a dentist's appointment over it three weeks on. */
function seedClash() {
  seed([
    { title: 'Weekly sync', startMs: AFTERNOON, endMs: AFTERNOON + HOUR, rrule: 'FREQ=WEEKLY' },
    {
      title: 'Dentist',
      startMs: AFTERNOON + 3 * WEEK + HOUR / 2,
      endMs: AFTERNOON + 3 * WEEK + 1.5 * HOUR,
    },
  ]);
}

describe('the radar', () => {
  it('counts what is ahead in the header, and lists it soonest first', async () => {
    seedClash();
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    fireEvent.click(screen.getByRole('button', { name: 'Radar, 1 problem ahead' }));

    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText('Weekly sync overlaps Dentist')).toBeTruthy();
    // The day in the platform's own order; the time on the board's clock.
    expect(within(sheet).getByText(/ · 14:30$/)).toBeTruthy();
  });

  it('says so when there is nothing ahead', async () => {
    seed([{ title: 'Standup', startMs: AFTERNOON, endMs: AFTERNOON + HOUR }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    fireEvent.click(screen.getByRole('button', { name: 'Radar' }));

    expect(screen.getByText('Nothing ahead in the next 60 days.')).toBeTruthy();
  });

  it('moves an event from the editor, opened on its free slots', async () => {
    seedClash();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: 'Radar, 1 problem ahead' }));

    fireEvent.click(screen.getByRole('button', { name: 'Move Dentist' }));

    expect(screen.getByRole('button', { name: /^Find a time, next free/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Find a time, .*free until/ }).length).toBe(6);
  });

  it('shortens the earlier event to end where the later begins, for Save to confirm', async () => {
    seedClash();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: 'Radar, 1 problem ahead' }));

    fireEvent.click(screen.getByRole('button', { name: 'Shorten Weekly sync' }));

    expect(screen.getByRole('button', { name: 'Start time, 14:00' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'End time, 14:30' })).toBeTruthy();
  });
});

describe('the free-time layer', () => {
  it('is off until the layers sheet turns it on, then screens the time that isn’t free', async () => {
    seed([
      { title: 'Standup', startMs: AFTERNOON, endMs: AFTERNOON + HOUR, location: 'Home' },
      {
        title: 'Client',
        startMs: AFTERNOON + 2 * HOUR,
        endMs: AFTERNOON + 3 * HOUR,
        location: 'Office',
      },
    ]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(screen.queryAllByTestId('not-free')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Free time' }));

    expect(screen.getAllByLabelText('Travel to Office, 15:30 – 16:00, not free')).toHaveLength(1);
  });

  it('says in the editor why a time isn’t free, once the layer is on', async () => {
    seed([
      { title: 'Standup', startMs: AFTERNOON, endMs: AFTERNOON + HOUR, location: 'Home' },
      {
        title: 'Client',
        startMs: AFTERNOON + 2 * HOUR,
        endMs: AFTERNOON + 3 * HOUR,
        location: 'Office',
      },
      { title: 'Call', startMs: AFTERNOON + 1.5 * HOUR, endMs: AFTERNOON + 2 * HOUR },
    ]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Free time' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: /^Call/ }));

    expect(screen.getByText('In the travel time before Client (30 min).')).toBeTruthy();
  });
});

describe('the radar’s notifications (#548)', () => {
  it('tells a new problem once, and opens the radar when it is pressed', async () => {
    seedClash();
    // A device that has scanned before and seen nothing.
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    notificationState.permission = { granted: true, canAskAgain: false };
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, 'granted');

    await waitFor(() => expect(notificationState.presented).toHaveLength(1));
    expect(notificationState.presented[0]!.content.title).toBe('Weekly sync overlaps Dentist');

    act(() => press(notificationState.presented[0]!));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Weekly sync overlaps Dentist')).toBeTruthy();
  });

  it('tells nothing on the first scan on a device: the count says it', async () => {
    seedClash();
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, 'granted');

    await waitFor(() => expect(localStorage.getItem(RADAR_SEEN_KEY)).not.toBeNull());
    expect(notificationState.presented).toEqual([]);
    expect(screen.getByRole('button', { name: 'Radar, 1 problem ahead' })).toBeTruthy();
  });
});

describe('a push saying a subscribed schedule changed (#581)', () => {
  beforeEach(() => resetNavigation());

  const PUSH = {
    content: {
      title: 'Exams changed',
      body: '1 session moved.',
      data: { kind: 'published_schedule', job_id: 'job-1', version: 2 },
    },
    trigger: null,
  };

  it('opens the calendar it changed when it is pressed', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    act(() => press(PUSH));
    expect(navigation().navigate).toHaveBeenCalledWith('/');
  });

  it('opens the calendar when its press launched the app', async () => {
    press(PUSH);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    await waitFor(() => expect(navigation().navigate).toHaveBeenCalledWith('/'));
    expect(notificationState.lastResponse).toBeNull();
    // And it is not the radar's.
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
