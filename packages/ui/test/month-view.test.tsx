// @vitest-environment jsdom
/**
 * `MonthView` renders whatever `buildMonthGrid` decided. The grid's own maths is covered in
 * `month-grid.test.ts`; what matters here is that the view shows it — including the two things
 * a month view gets wrong most often: collapsing a dense day, and leaning on colour alone.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderBoard } from './board';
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

function cellFor(container: HTMLElement, key: string) {
  const found = dayCells(container).find((node) =>
    node.getAttribute('aria-label')?.startsWith(key),
  );
  if (!found) throw new Error('No cell labelled ' + key);
  return found as HTMLElement;
}

describe('MonthView', () => {
  it('renders the full six-week grid', () => {
    const { container } = renderBoard(<MonthView grid={grid()} />);
    expect(dayCells(container)).toHaveLength(42);
  });

  it('labels weekdays in the given locale, starting on the grid’s first day', () => {
    // Passed explicitly: with no locale the header follows the host's, which makes the
    // assertion pass or fail depending on whose machine runs it.
    renderBoard(<MonthView grid={grid()} locale="en-GB" />);
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      expect(screen.getByText(day)).toBeTruthy();
    }
  });

  it('marks today with a collar and a name, never colour alone (NFR-6)', () => {
    // A month cell is a seventh of the screen. The word TODAY does not fit beside the date in
    // one — it clipped mid-word when it was there — so the *shape* carries it: a filled collar
    // around the date, which is not a colour-only signal, plus the cell's own accessible name.
    const { container } = renderBoard(<MonthView grid={grid()} todayKey="2026-09-15" />);
    const today = cellFor(container, '2026-09-15');

    expect(today.querySelectorAll('[data-testid="today-collar"]')).toHaveLength(1);
    expect(
      cellFor(container, '2026-09-16').querySelectorAll('[data-testid="today-collar"]'),
    ).toHaveLength(0);
    expect(today.getAttribute('aria-label')).toContain('today');
    expect(screen.queryByText('Today')).toBeNull();
  });

  it('announces the date and the event count on every cell', () => {
    const meeting: GridEvent = {
      id: 'e1',
      title: 'Coffee with Ana',
      startMs: Date.parse('2026-09-10T13:00:00.000Z'),
      endMs: Date.parse('2026-09-10T13:45:00.000Z'),
      allDay: false,
      colour: '#3B82F6',
    };
    const { container } = renderBoard(<MonthView grid={grid([meeting])} />);
    expect(cellFor(container, '2026-09-10').getAttribute('aria-label')).toBe('2026-09-10, 1 event');
    expect(cellFor(container, '2026-09-11').getAttribute('aria-label')).toBe(
      '2026-09-11, 0 events',
    );
  });

  it('collapses a dense day to the cap plus a "+N more" line (FR-4)', () => {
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
    const { container } = renderBoard(<MonthView grid={grid(dense)} />);
    const cell = cellFor(container, '2026-09-17');

    expect(within(cell).getByText('Parent slot 3')).toBeTruthy();
    expect(within(cell).queryByText('Parent slot 4')).toBeNull();
    // The overflow line is assembled from several text nodes, so match on the cell's text.
    expect(cell.textContent).toContain('+37 more');
    // The count itself stays truthful even though only three are drawn.
    expect(cell.getAttribute('aria-label')).toBe('2026-09-17, 40 events');
  });

  it('honours a caller-supplied chip cap', () => {
    const events: GridEvent[] = Array.from({ length: 5 }, (_, index) => ({
      id: 'e' + index,
      title: 'Event ' + index,
      startMs: Date.parse('2026-09-08T08:00:00.000Z') + index * 3_600_000,
      endMs: Date.parse('2026-09-08T09:00:00.000Z') + index * 3_600_000,
      allDay: false,
      colour: '#3B82F6',
    }));
    const { container } = renderBoard(<MonthView grid={grid(events)} maxEventsPerCell={1} />);
    const cell = cellFor(container, '2026-09-08');
    expect(within(cell).getByText('Event 0')).toBeTruthy();
    expect(cell.textContent).toContain('+4 more');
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

  it('ignores the chip cap the compact month is built on', () => {
    const { container } = renderBoard(
      <MonthView grid={grid(dense)} density="full" maxEventsPerCell={1} />,
    );
    const cell = cellFor(container, '2026-09-17');

    expect(within(cell).getByText('Parent slot 2')).toBeTruthy();
    expect(cell.textContent).not.toContain('more');
  });

  it('is still six weeks of seven days — a full month, not a filtered one', () => {
    const { container } = renderBoard(<MonthView grid={grid(dense)} density="full" />);

    expect(dayCells(container)).toHaveLength(42);
  });

  it('defaults to compact, so nothing that already draws a month changes shape', () => {
    const { container } = renderBoard(<MonthView grid={grid(dense)} />);

    expect(cellFor(container, '2026-09-17').textContent).toContain('+37 more');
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

    // 42 cells and nothing else: a chip is one caption line inside a cell, far under the 44dp
    // minimum, so it is not its own target. The cell opens the day; the day view is where an
    // event is reached.
    expect(screen.getAllByRole('button')).toHaveLength(42);
    expect(screen.getByRole('button', { name: '2026-09-10, 1 event' })).toBeTruthy();
  });

  it('stays inert, and unannounced, when no handler is given', () => {
    renderBoard(<MonthView grid={grid()} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
