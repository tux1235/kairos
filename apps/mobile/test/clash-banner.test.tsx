// @vitest-environment jsdom
/**
 * The clash strip on the real screen (FR-2, #165).
 *
 * `packages/ui` proves the sentence and `clashes.test.ts` the query. What only exists here is the
 * wiring: the board's own calendar is what the draft is asked against, and the answer follows the
 * times while they are being set rather than only at Save.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { EVENTS_KEY } from '../src/event-storage';
import { renderScreenReady } from './screen';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;
/** Thursday 10 September 2026, 14:00 in Zagreb. */
const AFTERNOON = Date.parse('2026-09-10T12:00:00.000Z');
const HOUR = 3_600_000;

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

describe('an event that overlaps another', () => {
  it('says which one, on the sheet where the times are set', async () => {
    seed([
      { title: 'Paper 2', startMs: AFTERNOON, endMs: AFTERNOON + 2 * HOUR },
      { title: 'Standup', startMs: AFTERNOON + HOUR, endMs: AFTERNOON + 1.5 * HOUR },
    ]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    expect(screen.getByText('Overlaps Standup, 15:00 – 15:30.')).toBeTruthy();
  });

  it('says nothing about an event that overlaps nothing', async () => {
    seed([
      { title: 'Paper 2', startMs: AFTERNOON, endMs: AFTERNOON + HOUR },
      { title: 'Standup', startMs: AFTERNOON + 2 * HOUR, endMs: AFTERNOON + 2.5 * HOUR },
    ]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    expect(screen.queryByText(/^Overlaps/)).toBeNull();
  });

  it('follows the time being set, rather than waiting for Save', async () => {
    seed([
      { title: 'Paper 2', startMs: AFTERNOON, endMs: AFTERNOON + HOUR },
      { title: 'Standup', startMs: AFTERNOON + 2 * HOUR, endMs: AFTERNOON + 2.5 * HOUR },
    ]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    // Stretch it to 17:00 with the Ends wheel, over the standup at 16:00.
    fireEvent.click(screen.getByRole('button', { name: 'End time, 15:00' }));
    fireEvent.click(screen.getByRole('button', { name: 'End time hour, 17' }));

    expect(screen.getByText('Overlaps Standup, 16:00 – 16:30.')).toBeTruthy();
  });
});
