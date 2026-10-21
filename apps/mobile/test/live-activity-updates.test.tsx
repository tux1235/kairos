// @vitest-environment jsdom
/**
 * The Live Activity kept on the next event (#719): once the calendar has loaded, on every change,
 * as the hour before an event opens, and gone when the setting is off.
 */
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCalendarStore } from '../src/calendar-store';
import { EVENTS_KEY } from '../src/event-storage';
import { feedLiveActivity } from '../src/live-activity-feed';
import { LiveActivityUpdates } from '../src/live-activity-updates';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import type { CalendarStore } from '../src/calendar-store';
import type { LiveActivityProps } from '../src/live-activity';
import { renderScreen } from './screen';

vi.mock('../src/live-activity-feed', () => ({
  liveActivitySupported: true,
  feedLiveActivity: vi.fn(async () => {}),
}));

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const MINUTE = 60_000;

const stored = (id: string, title: string, startMs: number) => ({
  id,
  title,
  startMs,
  endMs: startMs + 3_600_000,
  allDay: false,
  colour: '#3B82F6',
  location: '',
  notes: '',
  alerts: [],
  alarm: false,
});

let store: CalendarStore | null = null;
function Probe() {
  store = useCalendarStore();
  return <LiveActivityUpdates />;
}

/** What the most recent look handed the activity: an event, or `null` for none. */
function lastFed(): LiveActivityProps | null | undefined {
  return vi.mocked(feedLiveActivity).mock.calls.at(-1)?.[0];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
  vi.mocked(feedLiveActivity).mockClear();
  localStorage.setItem(
    EVENTS_KEY,
    JSON.stringify([stored('local-1', 'Lecture', NOW + 30 * MINUTE)]),
  );
});

afterEach(() => {
  cleanup();
  store = null;
  vi.useRealTimers();
});

describe('LiveActivityUpdates', () => {
  it('shows the next event once the calendar has loaded', async () => {
    renderScreen(<Probe />);

    await vi.waitFor(() => expect(lastFed()?.title).toBe('Lecture'));
  });

  it('ends it when the event is deleted', async () => {
    renderScreen(<Probe />);
    await vi.waitFor(() => expect(lastFed()?.title).toBe('Lecture'));

    act(() => {
      store!.remove('local-1');
    });

    await vi.waitFor(() => expect(lastFed()).toBeNull());
  });

  it('catches an event as the hour before it opens', async () => {
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([stored('local-1', 'Lecture', NOW + 61 * MINUTE)]),
    );
    renderScreen(<Probe />);
    await vi.waitFor(() => expect(lastFed()).toBeNull());

    act(() => {
      vi.advanceTimersByTime(MINUTE);
    });

    await vi.waitFor(() => expect(lastFed()?.title).toBe('Lecture'));
  });

  it('shows nothing with the setting off', async () => {
    renderScreen(<Probe />, 1280, { ...DEFAULT_SETTINGS, liveActivity: false });

    await vi.waitFor(() => expect(feedLiveActivity).toHaveBeenCalled());
    expect(lastFed()).toBeNull();
  });
});
