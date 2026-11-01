// @vitest-environment jsdom
/**
 * The pickers, as a person without a pointer meets them.
 *
 * jsdom scrolls nothing and lays nothing out, so what is exercised here is the half of the
 * wheel that is not scrolling: every row is a named button, pressing one reports its value, and
 * a date that stops existing when the month changes is carried back rather than left standing.
 * The geometry the spin depends on is asserted in `wheel-options.test.ts`.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { Wheel } from '../src/components/Wheel';
import { offsetForIndex } from '../src/components/wheel-geometry';
import { DateWheel, TimeWheel } from '../src/calendar/DateTimeWheels';

afterEach(cleanup);

const OPTIONS = [
  { value: 1, label: 'One' },
  { value: 2, label: 'Two' },
  { value: 3, label: 'Three' },
];

/** The scroller a row sits in: row → its animated view → the content → the list. */
function listOf(row: string): HTMLElement {
  return screen.getByRole('button', { name: row }).parentElement!.parentElement!.parentElement!;
}

/**
 * A spin, as far as jsdom has one: the list moved, and its scroll event. A frame passes first,
 * since `react-native-web` passes on one scroll event per `scrollEventThrottle` and drops the rest.
 */
function spinTo(list: HTMLElement, y: number) {
  if (vi.isFakeTimers()) act(() => vi.advanceTimersByTime(20));
  list.scrollTop = y;
  fireEvent.scroll(list);
}

describe('Wheel', () => {
  it('is a named button per row, because a spin is not reachable without a pointer', () => {
    const onChange = vi.fn();
    renderBoard(<Wheel label="Start time hour" options={OPTIONS} value={2} onChange={onChange} />);

    expect(screen.getByRole('button', { name: 'Start time hour, One' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start time hour, Three' }));
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('names one row per value however many copies a looping wheel spins through', () => {
    // A looping wheel is the same options over and over, so that a flick off either end lands
    // back on the list rather than on the rubber band. Only the copy it rests in is a button:
    // thirty-three `Three`s would be thirty-three rows for a screen reader to walk, for one value.
    const onChange = vi.fn();
    renderBoard(
      <Wheel label="Start time hour" options={OPTIONS} value={2} onChange={onChange} loop />,
    );

    expect(screen.getAllByRole('button')).toHaveLength(OPTIONS.length);
    fireEvent.click(screen.getByRole('button', { name: 'Start time hour, Three' }));
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('reports the row in the band as it spins, not once it settles (#782)', () => {
    // Done, a tap outside and Save all read the form, so the form has to hold what the band shows
    // the moment it shows it. A flick coasts for a second; waiting for it to stop lost the date.
    vi.useFakeTimers();
    try {
      const onChange = vi.fn();
      const { unmount } = renderBoard(
        <Wheel label="Start time hour" options={OPTIONS} value={1} onChange={onChange} />,
      );
      const list = listOf('Start time hour, One');

      spinTo(list, offsetForIndex(1) + 5);
      spinTo(list, offsetForIndex(1) - 5);
      expect(onChange.mock.calls).toEqual([[2]]);

      spinTo(list, offsetForIndex(2));
      expect(onChange.mock.calls).toEqual([[2], [3]]);

      // Closing it mid-spin has nothing left to report (#701): the form already has it.
      unmount();
      expect(onChange.mock.calls).toEqual([[2], [3]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not pulled back by its own reports while it spins, and rests on the row', () => {
    vi.useFakeTimers();
    try {
      function Held() {
        const [value, setValue] = useState(2);
        return (
          <Wheel label="Start time hour" options={OPTIONS} value={value} onChange={setValue} loop />
        );
      }
      renderBoard(<Held />);
      const list = listOf('Start time hour, Two');
      const scroll = vi.fn();
      list.scroll = scroll;

      // The first row of the run-up: `One`, a whole copy above the one the wheel rests in.
      spinTo(list, offsetForIndex(3));
      expect(
        screen.getByRole('button', { name: 'Start time hour, One' }).getAttribute('aria-selected'),
      ).toBe('true');
      expect(scroll).not.toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(500));
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.calls[0]?.[0]).toMatchObject({ top: offsetForIndex(48 + 0) });
    } finally {
      vi.useRealTimers();
    }
  });

  it('glides into the row it coasted to a stop beside before it moves to the resting copy (#829)', () => {
    // Android coasts freely and comes to rest between rows, as the web target always has: the
    // nearest row glides into the band, and only a wheel resting on a row jumps copies unseen.
    vi.useFakeTimers();
    try {
      function Held() {
        const [value, setValue] = useState(2);
        return (
          <Wheel label="Start time hour" options={OPTIONS} value={value} onChange={setValue} loop />
        );
      }
      renderBoard(<Held />);
      const list = listOf('Start time hour, Two');
      const scroll = vi.fn();
      list.scroll = scroll;

      // A third of a row past `One`'s first run-up row.
      spinTo(list, offsetForIndex(3) + 15);
      act(() => vi.advanceTimersByTime(500));
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.calls[0]?.[0]).toMatchObject({
        top: offsetForIndex(3),
        behavior: 'smooth',
      });

      // The glide arrives, and the wheel is put back on the resting copy with no animation.
      spinTo(list, offsetForIndex(3));
      act(() => vi.advanceTimersByTime(500));
      expect(scroll).toHaveBeenCalledTimes(2);
      expect(scroll.mock.calls[1]?.[0]).toMatchObject({ top: offsetForIndex(48 + 0) });
      expect(scroll.mock.calls[1]?.[0]).not.toMatchObject({ behavior: 'smooth' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('rests on the value the form kept when the form did not take the row', () => {
    // A time a DST gap skips comes back an hour on; the wheel says what the form holds.
    vi.useFakeTimers();
    try {
      function Held() {
        const [value, setValue] = useState(1);
        return (
          <Wheel
            label="Start time hour"
            options={OPTIONS}
            value={value}
            onChange={(next) => setValue(next === 3 ? 2 : next)}
          />
        );
      }
      renderBoard(<Held />);
      const list = listOf('Start time hour, One');
      const scroll = vi.fn();
      list.scroll = scroll;

      spinTo(list, offsetForIndex(2));
      expect(scroll).not.toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(500));
      expect(scroll.mock.calls.at(-1)?.[0]).toMatchObject({ top: offsetForIndex(1) });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports nothing when it is closed without a spin', () => {
    const onChange = vi.fn();
    const { unmount } = renderBoard(
      <Wheel label="Start time hour" options={OPTIONS} value={1} onChange={onChange} />,
    );
    unmount();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('marks the row it is resting on', () => {
    renderBoard(<Wheel label="Start time hour" options={OPTIONS} value={2} onChange={vi.fn()} />);

    const rows = screen.getAllByRole('button');
    expect(rows.map((row) => row.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });
});

describe('TimeWheel', () => {
  it('offers the minute, which the quarter-hour stepper it replaced could not', () => {
    const onChange = vi.fn();
    renderBoard(
      <TimeWheel
        label="Start time"
        value={{ hour: 9, minute: 0 }}
        onChange={onChange}
        locale="en-GB"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start time minute, 07' }));
    expect(onChange).toHaveBeenCalledWith({ hour: 9, minute: 7 });
  });

  it('keeps the field the user did not touch', () => {
    const onChange = vi.fn();
    renderBoard(
      <TimeWheel
        label="Start time"
        value={{ hour: 9, minute: 45 }}
        onChange={onChange}
        locale="en-GB"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start time hour, 17' }));
    expect(onChange).toHaveBeenCalledWith({ hour: 17, minute: 45 });
  });
});

describe('DateWheel', () => {
  it('carries a day back into a month that is too short for it', () => {
    // The bug a three-column date picker is built to have: the 31st of February. The day is
    // clamped as the month moves, so the wheels can never rest on a date that does not exist.
    const onChange = vi.fn();
    renderBoard(
      <DateWheel
        label="Day"
        value={{ year: 2026, month: 1, day: 31 }}
        onChange={onChange}
        locale="en-GB"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Day month, Feb' }));
    expect(onChange).toHaveBeenCalledWith({ year: 2026, month: 2, day: 28 });
  });

  it('finds the leap day rather than stopping short of it', () => {
    const onChange = vi.fn();
    renderBoard(
      <DateWheel
        label="Day"
        value={{ year: 2028, month: 1, day: 31 }}
        onChange={onChange}
        locale="en-GB"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Day month, Feb' }));
    expect(onChange).toHaveBeenCalledWith({ year: 2028, month: 2, day: 29 });
  });

  it('carries the day back only for the month it rests in, not one passed on the way (#782)', () => {
    // The month reports each row it passes, so a spin from January to March crosses February.
    // The 31st it started on is still the day asked for once March is reached.
    function Picker() {
      const [value, setValue] = useState({ year: 2026, month: 1, day: 31 });
      return <DateWheel label="Day" value={value} onChange={setValue} locale="en-GB" />;
    }
    renderBoard(<Picker />);

    fireEvent.click(screen.getByRole('button', { name: 'Day month, Feb' }));
    expect(screen.getByRole('button', { name: 'Day day, 28' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Day month, Mar' }));
    expect(screen.getByRole('button', { name: 'Day day, 31' }).getAttribute('aria-selected')).toBe(
      'true',
    );

    // A day chosen by hand is the new day to keep.
    fireEvent.click(screen.getByRole('button', { name: 'Day day, 15' }));
    fireEvent.click(screen.getByRole('button', { name: 'Day month, Apr' }));
    expect(screen.getByRole('button', { name: 'Day day, 15' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('offers only the days the shown month has', () => {
    renderBoard(
      <DateWheel
        label="Day"
        value={{ year: 2026, month: 2, day: 1 }}
        onChange={vi.fn()}
        locale="en-GB"
      />,
    );

    expect(screen.getByRole('button', { name: 'Day day, 28' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Day day, 29' })).toBeNull();
  });

  it('keeps its years where they are while a year is being chosen', () => {
    // The window used to recentre on every year set, so the rows moved under the finger and the
    // wheel jumped to find its value again. It is fixed for as long as the picker is open.
    function Picker() {
      const [value, setValue] = useState({ year: 2026, month: 2, day: 1 });
      return <DateWheel label="Day" value={value} onChange={setValue} locale="en-GB" />;
    }
    renderBoard(<Picker />);

    fireEvent.click(screen.getByRole('button', { name: 'Day year, 2040' }));

    expect(
      screen.getByRole('button', { name: 'Day year, 2040' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Day year, 2016' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Day year, 2077' })).toBeNull();
  });

  it('orders its columns the way the locale writes a date', () => {
    const { container } = renderBoard(
      <DateWheel
        label="Day"
        value={{ year: 2026, month: 2, day: 1 }}
        onChange={vi.fn()}
        locale="en-US"
      />,
    );

    // The first row of the first column names the field that comes first in that locale.
    const first = container.querySelectorAll('[aria-label]')[0];
    expect(first?.getAttribute('aria-label')).toBe('Day month, Jan');
  });
});
