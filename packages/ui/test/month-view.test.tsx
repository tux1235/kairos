// @vitest-environment jsdom
/**
 * `MonthView` renders whatever `buildMonthGrid` decided. The grid's own maths is covered in
 * `month-grid.test.ts`; what matters here is that the view shows it — including the two things
 * a month view gets wrong most often: collapsing a dense day, and leaning on colour alone.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { Dimensions } from 'react-native';
import type { ScaledSize } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { inks } from '../src/tokens';
import { MonthView } from '../src/calendar/MonthView';
import { buildMonthGrid } from '../src/calendar/month-grid';
import type { GridEvent } from '../src/calendar/month-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';

function grid(events: readonly GridEvent[] = []) {
  return buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, events, weekStartsOn: 1 });
}

/** Day cells are the only elements carrying an accessibility label. */
function dayCells(container: HTMLElement) {
  return Array.from(container.querySelectorAll('[aria-label]'));
}

/** The day as its cell names it, in the platform locale the views fall back to (#731). */
function spoken(key: string): string {
  const [year, month, date] = key.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(Date.UTC(year, month - 1, date));
}

function cellFor(container: HTMLElement, key: string) {
  const found = dayCells(container).find((node) =>
    node.getAttribute('aria-label')?.startsWith(spoken(key) + ','),
  );
  if (!found) throw new Error('No cell labelled ' + key);
  return found as HTMLElement;
}

describe('MonthView', () => {
  it('grows the date’s disc with Text Size, up to 1.4x, so the date is never cut (#533)', () => {
    vi.spyOn(Dimensions, 'get').mockReturnValue({
      width: 390,
      height: 844,
      scale: 1,
      fontScale: 2,
    } as ScaledSize);
    const { container } = renderBoard(<MonthView grid={grid()} todayKey="2026-09-15" />);
    const ring = cellFor(container, '2026-09-15').querySelector(
      '[data-testid="today-ring"]',
    ) as HTMLElement;

    // The 22dp date line at 1.4x, rounded up, and 4dp of air either side: 39 for the 30 at 1x.
    expect(ring.style.width).toBe('39px');
    expect(ring.style.height).toBe('39px');
    vi.restoreAllMocks();
  });

  it('prints the weeks that hold the month, as the comp does: five for September 2026', () => {
    // 31 August to 4 October. The sixth row would be 5–11 October, none of it September's.
    const { container } = renderBoard(<MonthView grid={grid()} />);
    expect(dayCells(container)).toHaveLength(35);
  });

  it('labels weekdays in the given locale, starting on the grid’s first day', () => {
    // Passed explicitly: with no locale the header follows the host's, which makes the
    // assertion pass or fail depending on whose machine runs it.
    renderBoard(<MonthView grid={grid()} locale="en-GB" />);
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      expect(screen.getByText(day)).toBeTruthy();
    }
  });

  it('rings today in pink and says it in the cell’s name, never colour alone (NFR-6)', () => {
    const { container } = renderBoard(<MonthView grid={grid()} todayKey="2026-09-15" />);
    const today = cellFor(container, '2026-09-15');

    // A ring around the date is a shape, not only a colour.
    expect(today.querySelectorAll('[data-testid="today-ring"]')).toHaveLength(1);
    expect(getComputedStyle(within(today).getByText('15')).color).toBe(rgb(day.accent));
    expect(
      cellFor(container, '2026-09-16').querySelectorAll('[data-testid="today-ring"]'),
    ).toHaveLength(0);
    expect(today.getAttribute('aria-label')).toContain('today');
  });

  it('prints the selected day solid in key ink, and says so', () => {
    const { container } = renderBoard(
      <MonthView grid={grid()} todayKey="2026-09-15" selectedKey="2026-09-17" />,
    );
    const selected = cellFor(container, '2026-09-17');

    expect(selected.getAttribute('aria-label')).toContain('selected');
    const disc = selected.querySelector('[data-testid="selected-day"]') as HTMLElement;
    expect(getComputedStyle(disc).backgroundColor).toBe(rgb(day.field));
  });

  it('keeps a two-digit date on one line (#342)', () => {
    // At 1.3× on Android, paging months left some dates measured a hair narrow, and the second
    // digit wrapped onto a line the cell does not show: 22 read as 2. One line cannot wrap.
    const { container } = renderBoard(<MonthView grid={grid()} />);
    const date = within(cellFor(container, '2026-09-22')).getByText('22');

    expect(getComputedStyle(date).whiteSpace).toBe('nowrap');
  });

  it('announces the date as words and the event count on every cell (#731)', () => {
    const meeting: GridEvent = {
      id: 'e1',
      title: 'Coffee with Ana',
      startMs: Date.parse('2026-09-10T13:00:00.000Z'),
      endMs: Date.parse('2026-09-10T13:45:00.000Z'),
      allDay: false,
      colour: '#3B82F6',
    };
    // Never its key: `2026-09-10` is read digit by digit, and matches nothing a voice user says.
    renderBoard(<MonthView grid={grid([meeting])} locale="en-GB" />);
    expect(screen.getByLabelText('Thursday 10 September, 1 event')).toBeTruthy();
    expect(screen.getByLabelText('Friday 11 September, 0 events')).toBeTruthy();
  });

  it('prints a day’s events as up to five dots, and counts every one in its name', () => {
    const dense: GridEvent[] = Array.from({ length: 40 }, (_, index) => {
      const start = Date.parse('2026-09-17T07:00:00.000Z') + index * 900_000;
      return {
        id: 'dense-' + index,
        title: 'Parent slot ' + (index + 1),
        startMs: start,
        endMs: start + 900_000,
        allDay: false,
        colour: '#15803D',
      };
    });
    const { container } = renderBoard(<MonthView grid={grid(dense)} />);
    const cell = cellFor(container, '2026-09-17');

    expect(cell.querySelectorAll('[data-testid="cell-dot"]')).toHaveLength(5);
    // The count itself stays truthful even though only five are printed.
    expect(cell.getAttribute('aria-label')).toBe(spoken('2026-09-17') + ', 40 events');
  });

  it('keeps a past day’s dots in their calendar’s ink, only dimmed (#529)', () => {
    // Graphite dots on every day gone by read as a month without colour (owner, 2026-10-07).
    const lab: GridEvent = {
      id: 'lab',
      title: 'Chemistry lab',
      startMs: Date.parse('2026-09-08T12:00:00.000Z'),
      endMs: Date.parse('2026-09-08T13:30:00.000Z'),
      allDay: false,
      colour: '#15803D',
    };
    const { container } = renderBoard(<MonthView grid={grid([lab])} todayKey="2026-09-15" />);
    const dot = cellFor(container, '2026-09-08').querySelector('[data-testid="cell-dot"]');

    expect(getComputedStyle(dot as HTMLElement).backgroundColor).toBe(rgb(inks.light.green));
    expect(Number(getComputedStyle(dot as HTMLElement).opacity)).toBeLessThan(1);
  });
});

/**
 * FR-4's named requirement, and one of the six competitor complaints SSD §4 records: a month
 * that scrolls rather than truncating. The mode is the view's, not the cell's — a month where
 * some rows scrolled and others did not would be six little lists rather than a month.
 */
describe('MonthView at full density (FR-4)', () => {
  const dense: GridEvent[] = Array.from({ length: 40 }, (_, index) => {
    const start = Date.parse('2026-09-17T07:00:00.000Z') + index * 900_000;
    return {
      id: 'dense-' + index,
      title: 'Parent slot ' + (index + 1),
      startMs: start,
      endMs: start + 900_000,
      allDay: false,
      colour: '#10B981',
    };
  });

  it('draws every event on the day, however many there are', () => {
    const { container } = renderBoard(<MonthView grid={grid(dense)} density="full" />);
    const cell = cellFor(container, '2026-09-17');

    expect(within(cell).getByText('Parent slot 1')).toBeTruthy();
    expect(within(cell).getByText('Parent slot 40')).toBeTruthy();
  });

  it('says nothing about a remainder, because there is none', () => {
    const { container } = renderBoard(<MonthView grid={grid(dense)} density="full" />);

    expect(cellFor(container, '2026-09-17').textContent).not.toContain('more');
  });

  it('is still six weeks of seven days — a full month, not a filtered one', () => {
    const { container } = renderBoard(<MonthView grid={grid(dense)} density="full" />);

    expect(dayCells(container)).toHaveLength(42);
  });

  it('defaults to compact: dots, not titles', () => {
    const { container } = renderBoard(<MonthView grid={grid(dense)} />);

    expect(cellFor(container, '2026-09-17').textContent).not.toContain('Parent slot');
  });
});

describe('MonthView, tapped (FR-4)', () => {
  it('hands the caller the cell that was pressed', () => {
    const selected: string[] = [];
    const { container } = renderBoard(
      <MonthView grid={grid()} onSelectDay={(day) => selected.push(day.key)} />,
    );

    fireEvent.click(cellFor(container, '2026-09-14'));
    expect(selected).toEqual(['2026-09-14']);
  });

  it('reaches the lead and trail days too, so paging is not the only way out of a month', () => {
    const selected: string[] = [];
    const { container } = renderBoard(
      <MonthView grid={grid()} onSelectDay={(day) => selected.push(day.key)} />,
    );

    // September 2026 opens on a Tuesday, so the first cell is 31 August.
    fireEvent.click(cellFor(container, '2026-08-31'));
    expect(selected).toEqual(['2026-08-31']);
  });

  it('announces every cell as a button, and only the cells', () => {
    const meeting: GridEvent = {
      id: 'e1',
      title: 'Coffee with Ana',
      startMs: Date.parse('2026-09-10T13:00:00.000Z'),
      endMs: Date.parse('2026-09-10T13:45:00.000Z'),
      allDay: false,
      colour: '#3B82F6',
    };
    renderBoard(<MonthView grid={grid([meeting])} onSelectDay={() => {}} />);

    // The cells and nothing else: a dot is no target. The cell selects the day, and the list
    // under the month is where an event is reached.
    expect(screen.getAllByRole('button')).toHaveLength(35);
    expect(screen.getByRole('button', { name: spoken('2026-09-10') + ', 1 event' })).toBeTruthy();
  });

  it('stays inert, and unannounced, when no handler is given', () => {
    renderBoard(<MonthView grid={grid()} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('MonthView — week numbers (FR-15)', () => {
  /** The gutter's numbers are the only labels that read `Week N`. */
  function weekNumbers(): number[] {
    return screen
      .queryAllByLabelText(/^Week \d+$/)
      .map((node) => Number(node.getAttribute('aria-label')!.slice(5)));
  }

  it('draws no gutter until it is asked for', () => {
    renderBoard(<MonthView grid={grid()} />);
    expect(weekNumbers()).toEqual([]);
    expect(screen.queryByText('Wk')).toBeNull();
  });

  it('numbers the rows of the month it is showing, under a named head', () => {
    renderBoard(<MonthView grid={grid()} showWeekNumbers />);
    // September 2026 opens in week 36 and ends in week 40.
    expect(weekNumbers()).toEqual([36, 37, 38, 39, 40]);
    expect(screen.getByText('Wk')).toBeTruthy();
  });

  it('numbers a Sunday-start month by each row’s Monday, not by the Sunday that opens it', () => {
    // The same six rows, read one day earlier. A row's Sunday belongs to the week that has just
    // ended, so numbering by the first cell would run 35–40 and be wrong all month.
    renderBoard(
      <MonthView
        grid={buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, weekStartsOn: 0 })}
        showWeekNumbers
      />,
    );
    expect(weekNumbers()).toEqual([36, 37, 38, 39, 40]);
  });

  it('still draws seven day cells to a row, so the month is not eight days wide', () => {
    const { container } = renderBoard(<MonthView grid={grid()} showWeekNumbers />);
    expect(
      dayCells(container).filter((node) => / events?\b/.test(node.getAttribute('aria-label')!)),
    ).toHaveLength(35);
  });

  it('takes a fixed 26dp and leaves the seven columns to divide the rest', () => {
    // The number is the whole of the trade and it is the part jsdom can still see: the gutter is
    // sized, the days are flexed, so a 390dp phone gives a cell 52dp instead of 55dp rather than
    // pushing the seventh column off the screen. What it looks like at that width is the device
    // pass — jsdom lays nothing out.
    renderBoard(<MonthView grid={grid()} showWeekNumbers />);
    const gutter = screen.getByLabelText('Week 36').parentElement!;
    expect(getComputedStyle(gutter).width).toBe('26px');
    expect(getComputedStyle(gutter).flexGrow).toBe('');
  });

  it('carries the gutter into the full-density month too', () => {
    renderBoard(<MonthView grid={grid()} density="full" showWeekNumbers />);
    expect(weekNumbers()).toHaveLength(6);
  });
});
