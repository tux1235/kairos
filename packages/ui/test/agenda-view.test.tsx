// @vitest-environment jsdom
/**
 * The agenda surface (FR-4).
 *
 * `agenda.test.ts` proves the bucketing. What is this view's own is what it does with days it
 * has already been handed: the dated head and its count, today marked by shape rather than by
 * tint, the row it shares with search, and the one state a list has that a grid does not —
 * nothing to draw at all.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dimensions } from 'react-native';
import { day, renderBoard, rgb } from './board';
import { AgendaView } from '../src/calendar/AgendaView';
import { buildAgenda } from '../src/calendar/agenda';
import type { SearchableEvent } from '../src/calendar/search';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Local Zagreb midnight, 10 September 2026 (CEST). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);

function event(overrides: Partial<SearchableEvent> & { id: string }): SearchableEvent {
  const startMs = overrides.startMs ?? SEP_10 + 9 * HOUR;
  return {
    title: 'Standup',
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    endMs: startMs + HOUR,
    ...overrides,
    startMs,
  };
}

function open(events: SearchableEvent[], overrides: Record<string, unknown> = {}) {
  const days = buildAgenda({
    from: '2026-09-01',
    dayCount: 30,
    timeZone: ZAGREB,
    events,
  });
  const props = {
    days,
    timeZone: ZAGREB,
    locale: 'en-GB',
    onSelect: vi.fn(),
    ...overrides,
  };
  const result = renderBoard(<AgendaView {...props} />);
  return { ...props, ...result };
}

describe('the day head', () => {
  it('names the day it is over', () => {
    open([event({ id: 'a' })]);

    expect(screen.getByText('Thu 10 Sept')).toBeTruthy();
  });

  it('draws one head per day and none for the days between', () => {
    open([event({ id: 'a' }), event({ id: 'c', startMs: SEP_10 + 3 * 24 * HOUR })]);

    expect(screen.getByText('Thu 10 Sept')).toBeTruthy();
    expect(screen.getByText('Sun 13 Sept')).toBeTruthy();
    expect(screen.queryByText('Fri 11 Sept')).toBeNull();
  });

  it('prints today’s head in the spot pink, and says today in its name (NFR-6)', () => {
    open([event({ id: 'a' }), event({ id: 'b', startMs: SEP_10 + 24 * HOUR })], {
      todayKey: '2026-09-10',
    });

    const today = screen.getByRole('heading', { name: /, today$/ });
    expect(getComputedStyle(today.firstElementChild as HTMLElement).color).toBe(rgb(day.accent));
    expect(screen.getAllByRole('heading', { name: /, today$/ })).toHaveLength(1);
  });

  it('sets each day as a section under the page’s heading, never a second h1 (#738)', () => {
    open([event({ id: 'a', title: 'Dentist' })]);

    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
  });
});

describe('the rows', () => {
  it("is search's row: the title, the time it runs and the place, and no repeated date", () => {
    open([event({ id: 'a', title: 'Dentist', location: 'Ilica 5' })]);

    // No day in the accessible name — the head above it has already said which day this is.
    expect(screen.getByRole('button', { name: 'Dentist, 09:00 – 10:00, Ilica 5' })).toBeTruthy();
  });

  it('leaves the place out rather than trailing a comma', () => {
    open([event({ id: 'a', title: 'Dentist' })]);

    expect(screen.getByRole('button', { name: 'Dentist, 09:00 – 10:00' })).toBeTruthy();
  });

  it('reads an all-day event as all-day, not as the midnight it starts at', () => {
    open([event({ id: 'a', title: 'Holiday', allDay: true, startMs: SEP_10 })]);

    expect(screen.getByRole('button', { name: /^Holiday, All-day/ })).toBeTruthy();
  });

  it('hands the event back when it is pressed', () => {
    const chosen = event({ id: 'a', title: 'Dentist' });
    const { onSelect } = open([chosen]);

    fireEvent.click(screen.getByRole('button', { name: /^Dentist/ }));
    expect(onSelect).toHaveBeenCalledWith(chosen);
  });

  it('runs a day in the order the bucketing decided: all-day first, then by start', () => {
    open([
      event({ id: 'late', title: 'Late', startMs: SEP_10 + 16 * HOUR }),
      event({ id: 'early', title: 'Early', startMs: SEP_10 + 8 * HOUR }),
      event({ id: 'all', title: 'Conference', allDay: true, startMs: SEP_10 }),
    ]);

    const titles = screen
      .getAllByRole('button')
      .map((node) => node.getAttribute('aria-label')?.split(',')[0]);
    expect(titles).toEqual(['Conference', 'Early', 'Late']);
  });
});

describe('a month with nothing in it', () => {
  it('says so, and says what to do about it', () => {
    open([]);

    expect(screen.getByText('Nothing this month.')).toBeTruthy();
    expect(screen.getByText('Page to another month, or press New.')).toBeTruthy();
  });

  it('draws no heads and no rows', () => {
    open([]);

    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('a clash on the list (FR-2)', () => {
  it('says which event a row overlaps, and badges it', () => {
    open([
      event({ id: 'a', title: 'Dentist', startMs: SEP_10 + 15 * HOUR }),
      event({ id: 'b', title: 'Group project', startMs: SEP_10 + 15.5 * HOUR }),
      event({ id: 'c', title: 'Coaches meeting', startMs: SEP_10 + 17 * HOUR }),
    ]);

    expect(
      screen.getByRole('button', { name: /^Group project, .*clashes with Dentist$/ }),
    ).toBeTruthy();
    expect(screen.getByText(/overlaps Dentist/)).toBeTruthy();
    expect(screen.getAllByText('clash')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Coaches meeting/ }).textContent).not.toContain(
      'clash',
    );
  });
});

describe('the time column (#628)', () => {
  /** The column the reading sits in: the time's own box's parent. */
  function column(reading: string): number {
    return parseFloat(
      getComputedStyle(screen.getByText(reading).parentElement as HTMLElement).width,
    );
  }

  it('fits All-day, which at 15/800 is 52.6dp, wider than the old 48', () => {
    open([event({ id: 'a', allDay: true })]);

    expect(column('All-day')).toBeGreaterThanOrEqual(53);
  });

  it('grows with Text Size, so 09:00 at 125% (52.1dp) is whole', () => {
    const real = Dimensions.get;
    vi.spyOn(Dimensions, 'get').mockImplementation((dim) => ({ ...real(dim), fontScale: 1.25 }));
    try {
      open([event({ id: 'a' }), event({ id: 'b', allDay: true })]);

      expect(column('09:00')).toBeGreaterThanOrEqual(1.25 * 52.6);
      // One column down the list: every row's is as wide as the widest reading needs.
      expect(column('09:00')).toBe(column('All-day'));
    } finally {
      vi.restoreAllMocks();
    }
  });
});
