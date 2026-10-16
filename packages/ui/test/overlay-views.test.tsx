// @vitest-environment jsdom
/**
 * Overlays on screen (D-3, #470). `overlays.test.ts` proves where they go; what is the views' own
 * is that an overlay is told apart from the person's own events by shape and by name — never by
 * colour alone (NFR-6) — and that the board's row shows and hides each one in place.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { AgendaView } from '../src/calendar/AgendaView';
import { EventPicker } from '../src/calendar/EventPicker';
import { EventRow } from '../src/calendar/EventRow';
import { MonthView } from '../src/calendar/MonthView';
import { OverlayBar } from '../src/calendar/OverlayBar';
import { TimeGridView } from '../src/calendar/TimeGridView';
import { buildAgenda } from '../src/calendar/agenda';
import { buildMonthGrid } from '../src/calendar/month-grid';
import type { GridEvent } from '../src/calendar/month-grid';
import type { Overlay } from '../src/calendar/overlays';
import type { SearchableEvent } from '../src/calendar/search';
import { buildTimeGrid } from '../src/calendar/time-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Local Zagreb midnight, Monday 14 September 2026 (CEST). */
const MON = Date.UTC(2026, 8, 13, 22);

const SCHOOL: Overlay = { id: 'school', name: 'Gimnazija', colour: '#0D9488' };
const HOLIDAYS: Overlay = { id: 'holidays', name: 'Holidays', colour: '#B7791F' };

function event(partial: Partial<SearchableEvent> & Pick<SearchableEvent, 'id'>): SearchableEvent {
  const startMs = partial.startMs ?? MON + 9 * HOUR;
  return {
    title: partial.id,
    allDay: false,
    colour: partial.overlay?.colour ?? '#3B82F6',
    endMs: startMs + HOUR,
    location: '',
    notes: '',
    ...partial,
    startMs,
  };
}

const maths = event({ id: 'maths', title: 'Maths', overlay: SCHOOL, startMs: MON + 8 * HOUR });
const physics = event({
  id: 'physics',
  title: 'Physics',
  overlay: SCHOOL,
  startMs: MON + 10 * HOUR,
});
const standup = event({ id: 'standup', title: 'Standup' });
const christmas = event({
  id: 'xmas',
  title: 'Christmas Day',
  overlay: HOLIDAYS,
  allDay: true,
  startMs: MON,
  endMs: MON + 24 * HOUR,
});

function labelled(prefix: string): HTMLElement {
  const found = Array.from(document.querySelectorAll('[aria-label]')).find((node) =>
    node.getAttribute('aria-label')?.startsWith(prefix),
  );
  if (!found) throw new Error('Nothing labelled ' + prefix);
  return found as HTMLElement;
}

describe('the week board', () => {
  function board(events: readonly GridEvent[], onSelectEvents = vi.fn()) {
    const grid = buildTimeGrid({ start: '2026-09-14', dayCount: 7, timeZone: ZAGREB, events });
    renderBoard(<TimeGridView grid={grid} locale="en-GB" onSelectEvents={onSelectEvents} />);
    return onSelectEvents;
  }

  it('draws a lesson as a rod named by its overlay, beside the person’s own block', () => {
    board([standup, maths]);

    expect(screen.getAllByTestId('track-rod')).toHaveLength(1);
    expect(labelled('Gimnazija: Maths, Mon 14 September, 08:00 – 09:00')).toBeTruthy();
    expect(labelled('Standup, Mon 14 September, 09:00 – 10:00')).toBeTruthy();
  });

  // #671: with nothing shown as an overlay, no strip is kept at the trailing edge for one.
  it('keeps no lane at the trailing edge until an overlay has a lesson in view', () => {
    const trailing = () => {
      let node = labelled('Standup').parentElement;
      while (node !== null && getComputedStyle(node).left !== '1.5px') node = node.parentElement;
      return getComputedStyle(node as HTMLElement).right;
    };

    board([standup]);
    expect(trailing()).toBe('1.5px');

    cleanup();
    board([standup, maths]);
    expect(trailing()).toBe('8px');
  });

  // #702: a day after the first has a 1dp rule down its leading edge. Set in from the column's
  // edge, a block had 0.5dp of paper after the rule and 1.5dp before the next day: off-centre.
  it('sets a day’s blocks as far from its rule as from the next day', () => {
    const tuesday = event({ id: 'tuesday', title: 'Tuesday standup', startMs: MON + 33 * HOUR });
    board([standup, tuesday]);

    const own = (title: string) => {
      let node = labelled(title).parentElement;
      while (node !== null && getComputedStyle(node).position !== 'absolute') {
        node = node.parentElement;
      }
      while (node !== null && getComputedStyle(node).right !== '1.5px') node = node.parentElement;
      return getComputedStyle(node as HTMLElement);
    };
    // Monday, the first day, has no rule.
    expect(own('Standup').left).toBe('1.5px');
    expect(own('Tuesday standup').left).toBe('2.5px');
    expect(own('Tuesday standup').right).toBe('1.5px');
  });

  it('opens a lesson from its rod', () => {
    const onSelectEvents = board([maths]);

    fireEvent.click(labelled('Gimnazija: Maths'));

    expect(onSelectEvents).toHaveBeenCalledWith([maths]);
  });

  it('draws an overlay’s all-day event untinted, with its rod and its overlay’s name', () => {
    board([christmas]);

    const chip = labelled('Holidays: Christmas Day, all day');
    expect(chip.querySelector('[data-testid="overlay-mark"]')).not.toBeNull();
  });
});

describe('a month cell', () => {
  it('says each overlay in the cell’s name, and prints the first as a bar along the bottom', () => {
    const grid = buildMonthGrid({
      year: 2026,
      month: 9,
      timeZone: ZAGREB,
      events: [standup, maths, physics, christmas],
    });
    renderBoard(<MonthView grid={grid} locale="en-GB" onSelectDay={vi.fn()} />);

    expect(
      labelled('Monday 14 September, 1 event, Gimnazija: 2 events, Holidays: Christmas Day'),
    ).toBeTruthy();
    // A compact cell prints its own events as dots; an overlay is never one of them.
    expect(
      labelled('Monday 14 September').querySelectorAll('[data-testid="cell-dot"]'),
    ).toHaveLength(1);
  });

  it('gives an overlay one line at full density — its name and count, or its one event’s title', () => {
    const grid = buildMonthGrid({
      year: 2026,
      month: 9,
      timeZone: ZAGREB,
      events: [standup, maths, physics, christmas],
    });
    renderBoard(<MonthView grid={grid} density="full" onSelectDay={vi.fn()} />);

    expect(screen.getByText('Gimnazija')).toBeTruthy();
    expect(screen.getByText('Christmas Day')).toBeTruthy();
    expect(screen.queryByText('Maths')).toBeNull();
  });
});

describe('an agenda day', () => {
  function agenda(events: SearchableEvent[]) {
    const days = buildAgenda({ from: '2026-09-14', dayCount: 1, timeZone: ZAGREB, events });
    const onSelect = vi.fn();
    const onSelectDay = vi.fn();
    renderBoard(
      <AgendaView
        days={days}
        timeZone={ZAGREB}
        locale="en-GB"
        onSelect={onSelect}
        onSelectDay={onSelectDay}
      />,
    );
    return { onSelect, onSelectDay };
  }

  it('sums an overlay up once on the day’s head, and opens the day where it holds several', () => {
    const { onSelectDay } = agenda([standup, maths, physics]);

    fireEvent.click(labelled('Gimnazija: 2 events, 08:00–11:00'));

    expect(screen.getByText('Gimnazija · 2 events · 08:00–11:00')).toBeTruthy();
    expect(onSelectDay).toHaveBeenCalledWith('2026-09-14');
  });

  it('opens an overlay’s one event as itself, named by its overlay', () => {
    const { onSelect } = agenda([christmas]);

    fireEvent.click(labelled('Holidays: Christmas Day, All-day'));

    expect(screen.getByText('Holidays · Christmas Day · All-day')).toBeTruthy();
    expect(onSelect).toHaveBeenCalledWith(christmas);
  });
});

describe('a row and the picker', () => {
  it('names an overlay’s event in a search row, before its place', () => {
    renderBoard(
      <EventRow event={{ ...maths, location: 'Room 12' }} time="10:00" onPress={vi.fn()} />,
    );

    expect(screen.getByText('Gimnazija · Room 12')).toBeTruthy();
    expect(labelled('Gimnazija: Maths, 10:00, Room 12')).toBeTruthy();
  });

  it('names the overlay where a touch has to ask between a lesson and the person’s own', () => {
    renderBoard(
      <EventPicker
        events={[standup, maths]}
        onSelect={vi.fn()}
        onDismiss={vi.fn()}
        timeZone={ZAGREB}
        locale="en-GB"
      />,
    );

    expect(screen.getByText('Gimnazija: Maths')).toBeTruthy();
    expect(screen.getByText('Standup')).toBeTruthy();
  });
});

describe('the board’s row of overlays', () => {
  it('draws nothing when there are none', () => {
    const { container } = renderBoard(<OverlayBar overlays={[]} onToggle={vi.fn()} />);

    expect(container.textContent).toBe('');
  });

  it('is a switch per overlay, saying Settings’ own words, filled when shown and a ring when hidden', () => {
    const onToggle = vi.fn();
    renderBoard(
      <OverlayBar
        overlays={[
          { ...SCHOOL, shown: true },
          { ...HOLIDAYS, shown: false },
        ]}
        onToggle={onToggle}
      />,
    );

    const school = screen.getByRole('switch', { name: 'Show Gimnazija' });
    const holidays = screen.getByRole('switch', { name: 'Show Holidays' });
    expect(school.getAttribute('aria-checked')).toBe('true');
    expect(holidays.getAttribute('aria-checked')).toBe('false');
    expect(school.querySelector('[data-testid="overlay-mark"]')).not.toBeNull();
    expect(holidays.querySelector('[data-testid="overlay-mark-hollow"]')).not.toBeNull();

    fireEvent.click(school);
    fireEvent.click(holidays);

    expect(onToggle).toHaveBeenNthCalledWith(1, 'school', false);
    expect(onToggle).toHaveBeenNthCalledWith(2, 'holidays', true);
  });

  it('says in words when an overlay’s feed did not refresh', () => {
    renderBoard(
      <OverlayBar overlays={[{ ...SCHOOL, shown: true, failed: true }]} onToggle={vi.fn()} />,
    );

    expect(screen.getByText('Didn’t refresh')).toBeTruthy();
  });
});
