// @vitest-environment jsdom
/**
 * The widgets kept up to date (#718): once the calendar has loaded, and again on every change.
 */
import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCalendarStore } from '../src/calendar-store';
import { EVENTS_KEY } from '../src/event-storage';
import { feedWidgets } from '../src/widget-feed';
import { WidgetUpdates } from '../src/widget-updates';
import type { CalendarStore } from '../src/calendar-store';
import type { WidgetEntry } from '../src/widget-day';
import { renderScreen } from './screen';

vi.mock('../src/widget-feed', () => ({ feedWidgets: vi.fn(async () => {}) }));

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');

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
  return <WidgetUpdates />;
}

/** The first reading of the most recent timeline laid down. */
function lastFed() {
  const calls = vi.mocked(feedWidgets).mock.calls;
  return (calls.at(-1)?.[0] as WidgetEntry[] | undefined)?.[0]?.day;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.mocked(feedWidgets).mockClear();
  localStorage.setItem(EVENTS_KEY, JSON.stringify([stored('local-1', 'Lecture', NOW + 3_600_000)]));
});

afterEach(() => {
  cleanup();
  store = null;
  vi.useRealTimers();
});

describe('WidgetUpdates', () => {
  it('lays the timeline down once the calendar has loaded', async () => {
    renderScreen(<Probe />);

    await waitFor(() => expect(lastFed()?.lead?.title).toBe('Lecture'));
  });

  it('lays it down again when the calendar changes', async () => {
    renderScreen(<Probe />);
    await waitFor(() => expect(lastFed()?.lead?.title).toBe('Lecture'));

    act(() => {
      store!.remove('local-1');
    });

    await waitFor(() => expect(lastFed()?.state).toBe('empty'));
  });
});
