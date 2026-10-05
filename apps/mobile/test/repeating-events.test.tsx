// @vitest-environment jsdom
/**
 * A repeating event on the board, in search, and through an edit (FR-5, #115).
 *
 * `occurrences.test.ts` settles the arithmetic. This file is the wiring the arithmetic is useless
 * without: every week of a weekly event is drawn, tapping one opens the editor on *that* week,
 * and an edit made there changes the series without dragging its start to the week that was open.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import SearchScreen from '../app/(app)/search';
import { EVENTS_KEY, parseStoredEvents } from '../src/event-storage';
import { renderScreen, renderScreenReady } from './screen';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;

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
  vi.useRealTimers();
});

function stored() {
  return parseStoredEvents(localStorage.getItem(EVENTS_KEY)) ?? [];
}

function lectures(): HTMLElement[] {
  return screen.queryAllByRole('button', { name: /^Lecture/ });
}

/** Page the board a week on, the way a keyboard does on the web target (#507). */
function nextWeek() {
  fireEvent.keyDown(document, { key: 'ArrowRight' });
}

describe('a weekly event on the board', () => {
  it('is drawn in this week and in the weeks after it, not only its first', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(lectures()).toHaveLength(1);

    nextWeek();
    expect(lectures()).toHaveLength(1);

    nextWeek();
    expect(lectures()).toHaveLength(1);
  });

  it('opens on the week that was tapped, not on the first week of the series', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();

    fireEvent.click(lectures()[0]!);

    expect(screen.getByRole('button', { name: /^Day, .*15/ })).toBeTruthy();
  });

  it('changes the whole series from any week, and keeps where the series starts', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    fireEvent.click(lectures()[0]!);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Seminar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes to, All events' }));

    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({
      id: 'local-1',
      title: 'Seminar',
      startMs: SERIES_START,
      rrule: 'FREQ=WEEKLY',
    });
    expect(screen.queryAllByRole('button', { name: /^Seminar/ })).toHaveLength(1);
  });

  it('deletes the series from any week', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    fireEvent.click(lectures()[0]!);

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete, All events' }));

    expect(stored()).toEqual([]);
    expect(lectures()).toHaveLength(0);
  });
});

describe('one week of a weekly event (#116)', () => {
  const WEEK = 7 * 86_400_000;

  it('"this event" renames only the week that was open', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    fireEvent.click(lectures()[0]!);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Guest lecture' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes to, This event' }));

    expect(screen.queryAllByRole('button', { name: /^Guest lecture/ })).toHaveLength(1);
    expect(lectures()).toHaveLength(0);
    nextWeek();
    expect(lectures()).toHaveLength(1);
    // A change on the series (ADR-008), not a cancelled week plus an event of its own.
    expect(stored()).toHaveLength(1);
    expect(stored()[0]?.overrides).toEqual([
      { at: SERIES_START + WEEK, patch: { title: 'Guest lecture' } },
    ]);
  });

  it('"this event" keeps its change across a relaunch, and goes when the series is deleted', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    fireEvent.click(lectures()[0]!);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Guest lecture' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes to, This event' }));

    cleanup();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    const guest = screen.getAllByRole('button', { name: /^Guest lecture/ });
    expect(guest).toHaveLength(1);

    fireEvent.click(guest[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete, All events' }));

    expect(stored()).toEqual([]);
    expect(screen.queryAllByRole('button', { name: /^Guest lecture/ })).toHaveLength(0);
  });

  it('"this event" deletes only that week, and the choice survives a relaunch', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    fireEvent.click(lectures()[0]!);

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete, This event' }));
    expect(lectures()).toHaveLength(0);

    cleanup();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(lectures()).toHaveLength(1);
    nextWeek();
    expect(lectures()).toHaveLength(0);
    nextWeek();
    expect(lectures()).toHaveLength(1);
  });

  it('"this and following" deletes from the open week on, and leaves the weeks before it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    nextWeek();
    fireEvent.click(lectures()[0]!);

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete, This and following' }));

    expect(lectures()).toHaveLength(0);
    nextWeek();
    expect(lectures()).toHaveLength(0);
    fireEvent.click(screen.getByTestId('today'));
    expect(lectures()).toHaveLength(1);
  });

  it('does not ask on the first week which would mean the same as all of them', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(lectures()[0]!);

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));

    expect(screen.getByRole('button', { name: 'Delete, This event' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete, This and following' })).toBeNull();
  });
});

describe('a weekly event in search', () => {
  it('is listed once, at its next occurrence', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'Lecture' } });

    const results = await screen.findAllByRole('button', { name: /^Lecture/ });
    expect(results).toHaveLength(1);
    // Next Tuesday, 15 September — not the 8th, which is already over.
    expect(results[0]!.getAttribute('aria-label')).toMatch(/15/);
    expect(results[0]!.getAttribute('aria-label')).not.toMatch(/\b8\b/);

    fireEvent.click(results[0]!);
    expect(screen.getByRole('button', { name: /^Day, .*15/ })).toBeTruthy();
  });

  it('asks which occurrences, the way the board does', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'Lecture' } });
    fireEvent.click((await screen.findAllByRole('button', { name: /^Lecture/ }))[0]!);

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete, This event' }));

    expect(stored()[0]?.exdates).toEqual([SERIES_START + 7 * 86_400_000]);
  });
});
