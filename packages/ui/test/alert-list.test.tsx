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
import { WHEEL_ITEM_HEIGHT } from '../src/components/wheel-geometry';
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

/** A row's `ChoiceMark`, the square at its leading edge (#350). */
function mark(name: string): HTMLElement {
  return row(name).firstElementChild as HTMLElement;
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

  it('is ticked when it holds, the same as any chosen row', () => {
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

    expect(getComputedStyle(mark('None')).backgroundColor).toBe(rgb(day.field));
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

/**
 * How a chosen row is drawn (#350).
 *
 * It used to be the whole row washed in `field`. Opened under its row inside the form, a column of
 * blue plates between the form's rows read as more form, so the state moved into a square at the
 * row's leading edge — a `field` plate with a tick when chosen, an outline when not — and the row
 * itself stays the sheet's paper. `aria-checked` carries it without any drawing at all.
 */
describe('how a chosen row is drawn', () => {
  it('ticks its square — the field plate — on both benches, and leaves the row paper', () => {
    show([10]);
    expect(getComputedStyle(mark('10 minutes before')).backgroundColor).toBe(rgb(day.field));
    expect(getComputedStyle(row('10 minutes before')).backgroundColor).not.toBe(rgb(day.field));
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
    expect(getComputedStyle(mark('10 minutes before')).backgroundColor).toBe(rgb(night.field));
  });

  it('outlines an unchosen square in muted ink, which clears 3:1 where a hairline does not', () => {
    show([10]);
    expect(getComputedStyle(mark('30 minutes before')).borderTopColor).toBe(rgb(day.textMuted));
    expect(getComputedStyle(screen.getByText('30 minutes before')).color).toBe(rgb(day.text));
  });

  it('keeps a wheel row, and grows the form rather than scrolling inside it', () => {
    show();
    const rows = screen.getAllByRole('checkbox');
    expect(getComputedStyle(rows[0]!).minHeight).toBe(WHEEL_ITEM_HEIGHT + 'px');
    // No cap: the list opens under its row, inside the sheet's own scroller, and a scroller
    // inside that one would be two gestures on one axis.
    const group = rows[0]!.parentElement!;
    expect(getComputedStyle(group).maxHeight).toBe('');
  });
});
