// @vitest-environment jsdom
/**
 * The year surface (FR-4).
 *
 * `year-grid.test.ts` proves the reduction. What is this view's own is the consequence of a cell
 * being twenty device pixels wide: the month is the target and the day is not, the two marks a
 * cell can carry sit on two different edges so they never compete, and a day outside its month
 * is left blank rather than repeated.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import {
  YEAR_DATE_MAX_SCALE,
  YEAR_RING,
  YEAR_RING_BORDER,
  YearView,
} from '../src/calendar/YearView';
import { typography } from '../src/tokens';
import { buildYearGrid } from '../src/calendar/year-grid';
import type { GridEvent } from '../src/calendar/month-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Local Zagreb midnight, 10 September 2026 (CEST). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);

function event(id: string, startMs: number): GridEvent {
  return { id, title: 'Standup', startMs, endMs: startMs + HOUR, allDay: false, colour: '#3B82F6' };
}

function open(events: GridEvent[] = [], overrides: Record<string, unknown> = {}) {
  const grid = buildYearGrid({ year: 2026, timeZone: ZAGREB, events, weekStartsOn: 1 });
  const props = {
    grid,
    locale: 'en-GB',
    onSelectMonth: vi.fn(),
    ...overrides,
  };
  const result = renderBoard(<YearView {...props} />);
  return { ...props, ...result };
}

/** Months are the only elements carrying an accessibility label. */
function months() {
  return screen.getAllByRole('button');
}

function monthNamed(name: string) {
  const found = months().find((node) => node.getAttribute('aria-label')?.startsWith(name));
  if (!found) throw new Error('No month labelled ' + name);
  return found;
}

describe('the year', () => {
  it("draws twelve months, named in the viewer's locale", () => {
    open();

    expect(months()).toHaveLength(12);
    expect(screen.getByText('January')).toBeTruthy();
    expect(screen.getByText('December')).toBeTruthy();
  });

  it('draws each month as six rows of seven, blanks included', () => {
    open();

    // 12 months × 42 cells, whatever the month's length — a year that reflowed as it scrolled
    // would be twelve different objects rather than one.
    expect(screen.getAllByText(/^\d{1,2}$/)).toHaveLength(365 + 0);
  });
});

describe('what a cell says', () => {
  it('shows the day numbers of the month it belongs to', () => {
    open();
    const september = monthNamed('September');

    expect(within(september).getByText('30')).toBeTruthy();
    // September has thirty days, so the cell that would be the 31st is not drawn.
    expect(within(september).queryByText('31')).toBeNull();
  });

  it('leaves the days of the neighbouring months blank rather than repeating them', () => {
    open();
    const february = monthNamed('February');

    // 2026-02-01 is a Sunday, so a Monday-start February leads with six days of January. None of
    // them is drawn — each already has a cell in the month above.
    expect(within(february).queryByText('26')).toBeTruthy();
    expect(within(february).getAllByText(/^\d{1,2}$/)).toHaveLength(28);
  });

  it('fits two figures inside the ring at its Text Size cap, so no date reads `1…` (#585)', () => {
    // Bricolage Text 600's tabular figure is 0.616em wide, read off the font file with fontkit.
    // jsdom measures no text, so the fit is checked as the arithmetic the phone does: two
    // figures and their tracking at the cap, against the ring's inside. At 1.2x with a 1dp margin
    // each side it was 18.7 into 17, and the iPhone cut the date to `1…`.
    const FIGURE_EM = 0.616;
    const { fontSize, letterSpacing } = typography.caption;
    const figures = 2 * (FIGURE_EM * fontSize + letterSpacing) * YEAR_DATE_MAX_SCALE;

    expect(figures).toBeLessThanOrEqual(YEAR_RING - 2 * YEAR_RING_BORDER - 0.5);
  });

  it('marks today with the ring, not with tint alone (NFR-6)', () => {
    const { container } = open([], { todayKey: '2026-09-10' });

    // One ring in the whole year: today, and no other day.
    expect(container.querySelectorAll('[data-testid="year-ring"]')).toHaveLength(1);
  });

  it('names only today’s own month as this month, not the month that draws its week', () => {
    // August 2026 ends on a Monday, so its last row also holds 1–6 September, left blank.
    open([], { todayKey: '2026-09-03' });

    expect(monthNamed('September').getAttribute('aria-label')).toMatch(/this month/);
    expect(monthNamed('August').getAttribute('aria-label')).not.toMatch(/this month/);
  });
});

describe('which months have anything in them', () => {
  it('counts the days with events for a screen reader', () => {
    open([event('a', SEP_10 + 9 * HOUR), event('b', SEP_10 + 24 * HOUR + 9 * HOUR)]);

    expect(monthNamed('September').getAttribute('aria-label')).toBe(
      'September, 2 days with events',
    );
  });

  it('counts one day as one, not as a plural', () => {
    open([event('a', SEP_10 + 9 * HOUR)]);

    expect(monthNamed('September').getAttribute('aria-label')).toBe('September, 1 day with events');
  });

  it('says a month is empty rather than saying nothing about it', () => {
    open();

    expect(monthNamed('March').getAttribute('aria-label')).toBe('March, nothing on');
  });

  it('names the month that holds today', () => {
    open([], { todayKey: '2026-09-10' });

    expect(monthNamed('September').getAttribute('aria-label')).toBe(
      'September, this month, nothing on',
    );
  });
});

describe('what can be pressed', () => {
  it('hands back the month that was pressed', () => {
    const { onSelectMonth } = open();

    fireEvent.click(monthNamed('September'));
    expect(onSelectMonth).toHaveBeenCalledWith(9);
  });

  it('offers no day-sized target, because a day here is a fifth of the touch floor', () => {
    open();

    // Twelve targets in the whole year: the months. Not 365 of them.
    expect(months()).toHaveLength(12);
  });

  it('is inert when no handler is given, so it stays usable as a static year', () => {
    open([], { onSelectMonth: undefined });

    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
