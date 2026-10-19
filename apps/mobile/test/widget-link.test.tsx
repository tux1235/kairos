// @vitest-environment jsdom
/**
 * A tap on a home-screen widget (#718), as the board receives it: `open-with.ts` rewrites the
 * widget's link to the board's query, and the board opens the occurrence it names, or today.
 *
 * `widget-day.test.ts` settles what the link says; this is the board acting on it.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from 'expo-router';
import CalendarScreen from '../app/(app)/index';
import { EVENTS_KEY } from '../src/event-storage';
import { openedPath } from '../src/open-with';
import { WIDGET_TODAY_LINK, widgetEventLink } from '../src/widget-day';
import { resetNavigation } from './expo-router';
import { renderScreenReady, shownDayKeys } from './screen';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;
const WEEK = 7 * 86_400_000;
/** Tuesday 8 September 2026, 10:00–10:30 in Zagreb. */
const SERIES_START = Date.parse('2026-09-08T08:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem(
    EVENTS_KEY,
    JSON.stringify([
      {
        id: 'local-1',
        title: 'Lecture',
        startMs: SERIES_START,
        endMs: SERIES_START + 1_800_000,
        allDay: false,
        colour: '#3B82F6',
        location: '',
        notes: '',
        alerts: [],
        alarm: false,
        rrule: 'FREQ=WEEKLY',
      },
    ]),
  );
});

afterEach(() => {
  cleanup();
  resetNavigation();
  vi.useRealTimers();
});

/** The phone opens Kairos on the widget's link: the router lands on its rewritten address. */
function tap(link: string) {
  act(() => router.replace(openedPath(link)));
}

describe('a tap on the widget', () => {
  it('opens the occurrence it names, on its own day', async () => {
    const next = SERIES_START + WEEK;
    tap(widgetEventLink(`local-1@${next}`, next));

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    // The editor, on next week's Tuesday rather than the series' first.
    expect(await screen.findByRole('button', { name: /^Day, .*15/ })).toBeTruthy();
    expect(shownDayKeys()).toContain('2026-09-15');
    expect(router.setParams).toHaveBeenCalledWith({
      event: undefined,
      at: undefined,
      today: undefined,
    });
  });

  it('opens today from anywhere else on it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(shownDayKeys()).not.toContain('2026-09-10');

    tap(WIDGET_TODAY_LINK);

    expect(shownDayKeys()).toContain('2026-09-10');
  });

  it('opens nothing for an event that has gone', async () => {
    tap(widgetEventLink('local-9', NOW));

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(screen.queryByLabelText('Title')).toBeNull();
  });
});
