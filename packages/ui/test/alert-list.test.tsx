// @vitest-environment jsdom
/**
 * The list an event's alerts are chosen from (FR-6).
 *
 * What the offsets *mean* is `alerts.test.ts`. What matters here is that the control can hold
 * more than one answer at once — the whole of FR-6's first clause — that a chosen row says so
 * through something other than colour (NFR-6), and that every row is a button, because a picker
 * only a finger can reach is a picker a screen reader cannot use.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlertList } from '../src/calendar/AlertList';
import { alertOffsets } from '../src/calendar/alerts';
import { WHEEL_HEIGHT, WHEEL_ITEM_HEIGHT } from '../src/components/wheel-geometry';
import { day, night, renderBoard, renderOn, rgb } from './board';

afterEach(cleanup);

const TIMED = alertOffsets(false, 9);

function show(value: readonly number[] = [], allDay = false) {
  const onChange = vi.fn();
  renderBoard(
    <AlertList
      label="Alerts"
      offsets={alertOffsets(allDay, 9)}
      value={value}
      onChange={onChange}
      allDay={allDay}
      locale="en-GB"
    />,
  );
  return onChange;
}

function row(name: string): HTMLElement {
  return screen.getByRole('checkbox', { name: 'Alerts, ' + name });
}

describe('the rows', () => {
  it('offers every offset its kind of event has, named under the picker it belongs to', () => {
    show();
    // The offsets plus the list's own zero, which is a row but not one of them.
    expect(screen.getAllByRole('checkbox')).toHaveLength(TIMED.length + 1);
    expect(row('At the time of the event')).toBeTruthy();
    expect(row('1 day before')).toBeTruthy();
  });

  it('offers an all-day event days instead, each with the time it will arrive at', () => {
    show([], true);
    expect(screen.getAllByRole('checkbox')).toHaveLength(4 + 1);
    expect(row('On the day, 09:00')).toBeTruthy();
    expect(row('1 week before, 09:00')).toBeTruthy();
  });

  it('is a checkbox rather than a tab, because more than one of them can be on', () => {
    show([10, 60]);
    expect(row('10 minutes before').getAttribute('aria-checked')).toBe('true');
    expect(row('1 hour before').getAttribute('aria-checked')).toBe('true');
    expect(row('30 minutes before').getAttribute('aria-checked')).toBe('false');
  });
});

/**
 * The list's zero (device pass, 2026-09-09).
 *
 * Unticking every row has always produced the empty set and the row behind has always read it
 * back as `None`, so the *state* existed and only the way to see it or reach it did not. It is
 * not a peer of the offsets and does not behave like one.
 */
describe('None', () => {
  it('is offered first, before any offset', () => {
    show();

    expect(screen.getAllByRole('checkbox')[0]).toBe(row('None'));
  });

  it('holds when the event has no alerts', () => {
    show([]);

    expect(row('None').getAttribute('aria-checked')).toBe('true');
  });

  it('lets go the moment an alert is chosen', () => {
    show([10]);

    expect(row('None').getAttribute('aria-checked')).toBe('false');
  });

  it('clears every alert in one press, however many there were', () => {
    const onChange = show([10, 30, 60]);

    fireEvent.click(row('None'));

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('is a no-op when it already holds, rather than a press that means something else', () => {
    const onChange = show([]);

    fireEvent.click(row('None'));

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('is drawn as a loaded member when it holds, the same as any chosen row', () => {
    // "On" is one idea in this world: None-is-on must look no different from ten-minutes-is-on.
    renderOn(
      'light',
      <AlertList
        label="Alerts"
        offsets={TIMED}
        value={[]}
        onChange={vi.fn()}
        allDay={false}
        locale="en-GB"
      />,
    );

    expect(row('None').style.backgroundColor).toBe(rgb(day.field));
  });
});

describe('choosing', () => {
  it('adds the one pressed to the ones already chosen', () => {
    const onChange = show([10]);
    fireEvent.click(row('1 hour before'));
    expect(onChange).toHaveBeenCalledWith([10, 60]);
  });

  it('takes off one that was already on', () => {
    const onChange = show([10, 60]);
    fireEvent.click(row('10 minutes before'));
    expect(onChange).toHaveBeenCalledWith([60]);
  });

  it('empties rather than refusing, because no alert is a real answer', () => {
    const onChange = show([10]);
    fireEvent.click(row('10 minutes before'));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe('how a chosen row is drawn', () => {
  it('is the loaded member — the field plate — on both benches', () => {
    show([10]);
    expect(getComputedStyle(row('10 minutes before')).backgroundColor).toBe(rgb(day.field));
    cleanup();

    renderOn(
      'dark',
      <AlertList
        label="Alerts"
        offsets={TIMED}
        value={[10]}
        onChange={vi.fn()}
        allDay={false}
        locale="en-GB"
      />,
    );
    expect(getComputedStyle(row('10 minutes before')).backgroundColor).toBe(rgb(night.field));
  });

  it('takes the plate ink with the plate, so the row still reads on it', () => {
    // The chosen row is also set bold, which is the channel that is not a colour at all — but
    // jsdom cannot see a weight (RNW's base rule sets the `font` shorthand and a longhand cannot
    // override it here), so what is asserted is the ink, and `aria-checked` above is the channel
    // that carries the state without any drawing at all.
    show([10]);
    expect(getComputedStyle(screen.getByText('10 minutes before')).color).toBe(rgb(day.onField));
    expect(getComputedStyle(screen.getByText('30 minutes before')).color).toBe(rgb(day.text));
  });

  it('keeps a wheel row and a wheel height, so one plane is not taller than another', () => {
    show();
    const rows = screen.getAllByRole('checkbox');
    expect(getComputedStyle(rows[0]!).minHeight).toBe(WHEEL_ITEM_HEIGHT + 'px');
    // Eight 44dp rows are 352dp; the group stops at the 220dp a wheel occupies and scrolls the
    // rest, which is what keeps the docked plane one size whichever picker opened it. Three
    // levels up is the group itself: the row, the scroller's content, the scroller.
    const group = rows[0]!.parentElement!.parentElement!.parentElement!;
    expect(getComputedStyle(group).maxHeight).toBe(WHEEL_HEIGHT + 'px');
  });
});
