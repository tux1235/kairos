// @vitest-environment jsdom
/**
 * The pickers, as a person without a pointer meets them.
 *
 * jsdom scrolls nothing and lays nothing out, so what is exercised here is the half of the
 * wheel that is not scrolling: every row is a named button, pressing one reports its value, and
 * a date that stops existing when the month changes is carried back rather than left standing.
 * The geometry the spin depends on is asserted in `wheel-options.test.ts`.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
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

  it('keeps a spin still settling when it is closed (#701)', () => {
    // A tap outside the pop-up unmounts the wheel. A flick still coasting, or inside its settle,
    // used to be dropped with the timer; the row in the band as it closes is the answer.
    const onChange = vi.fn();
    const { unmount } = renderBoard(
      <Wheel label="Start time hour" options={OPTIONS} value={1} onChange={onChange} />,
    );
    const list = screen.getByRole('button', { name: 'Start time hour, One' }).parentElement!
      .parentElement!.parentElement!;
    list.scrollTop = offsetForIndex(2);
    fireEvent.scroll(list);
    expect(onChange).not.toHaveBeenCalled();

    unmount();
    expect(onChange.mock.calls).toEqual([[3]]);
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
