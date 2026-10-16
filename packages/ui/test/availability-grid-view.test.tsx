// @vitest-environment jsdom
/**
 * The availability link's grid (#468, D-2): a tap, a day's header, a mouse drag and the keyboard
 * all mark the same busy set, and every state is said in words as well as drawn.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard, rgb } from './board';
import { AvailabilityGrid } from '../src/availability/AvailabilityGrid';
import { layoutAvailability, type AvailabilityLink } from '../src/availability/availability-grid';
import { palettes } from '../src/tokens';

afterEach(cleanup);

// jsdom has no PointerEvent, so `pointerType` would never arrive; every browser sets it.
class TestPointerEvent extends MouseEvent {
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? '';
  }
}
(globalThis as { PointerEvent?: unknown }).PointerEvent ??= TestPointerEvent;

const link: AvailabilityLink = {
  jobName: 'Exam week',
  horizon: { start: '2026-10-04T22:00:00Z', end: '2026-10-09T22:00:00Z', tz: 'Europe/Zagreb' },
  window: { start: '08:00', end: '10:00' },
  slotMinutes: 30,
};
const layout = layoutAvailability(link, 'Europe/Zagreb', 1, Date.parse('2026-10-01T00:00:00Z'));

function Harness({ onChange }: { onChange: (busy: ReadonlySet<number>) => void }) {
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  return (
    <AvailabilityGrid
      layout={layout}
      busy={busy}
      locale="en-GB"
      onChange={(next) => {
        setBusy(next);
        onChange(next);
      }}
    />
  );
}

const cell = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

describe('AvailabilityGrid', () => {
  it('names every cell in full, with its state in words', () => {
    renderBoard(<Harness onChange={vi.fn()} />);
    expect(cell('Monday 5 October, 08:00 to 08:30, free')).toBeTruthy();
    expect(screen.getByRole('grid', { name: "When you're busy" })).toBeTruthy();
  });

  it('toggles a cell on a tap, and says busy in words as well as the fill', () => {
    const onChange = vi.fn();
    renderBoard(<Harness onChange={onChange} />);
    fireEvent.click(cell('Monday 5 October, 08:00 to 08:30'));
    expect(onChange).toHaveBeenLastCalledWith(new Set([16]));
    const busy = cell('Monday 5 October, 08:00 to 08:30, busy');
    expect(busy.getAttribute('aria-pressed')).toBe('true');
    expect(busy.textContent).toBe('Busy');
    expect(getComputedStyle(busy).backgroundColor).toBe(rgb(palettes.light.borderStrong));
  });

  it('names a fused run once, at its start', () => {
    renderBoard(<Harness onChange={vi.fn()} />);
    fireEvent.click(cell('Monday 5 October, 08:00 to 08:30'));
    fireEvent.click(cell('Monday 5 October, 08:30 to 09:00'));
    expect(cell('Monday 5 October, 08:00 to 08:30').textContent).toBe('Busy');
    expect(cell('Monday 5 October, 08:30 to 09:00').textContent).toBe('');
  });

  it('marks a whole day from its header, named first by what it prints (#736), then clears it', () => {
    const onChange = vi.fn();
    renderBoard(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tue 6 October, mark the whole day busy' }));
    expect(onChange).toHaveBeenLastCalledWith(new Set([64, 65, 66, 67]));
    fireEvent.click(screen.getByRole('button', { name: 'Tue 6 October, clear the day' }));
    expect(onChange).toHaveBeenLastCalledWith(new Set());
  });

  it('paints a mouse drag with the first cell’s opposite, without the click undoing it', () => {
    const onChange = vi.fn();
    renderBoard(<Harness onChange={onChange} />);
    const from = cell('Monday 5 October, 08:00 to 08:30');
    fireEvent.pointerDown(from, { pointerType: 'mouse' });
    fireEvent.pointerEnter(cell('Monday 5 October, 08:30 to 09:00'));
    fireEvent.pointerEnter(cell('Monday 5 October, 09:00 to 09:30'));
    fireEvent.pointerUp(window);
    fireEvent.click(from);
    expect(onChange).toHaveBeenLastCalledWith(new Set([16, 17, 18]));
    // The drag is over: passing over a cell now paints nothing.
    fireEvent.pointerEnter(cell('Monday 5 October, 09:30 to 10:00'));
    expect(onChange).toHaveBeenLastCalledWith(new Set([16, 17, 18]));
  });

  it('never drag-paints on touch, where the gesture scrolls', () => {
    const onChange = vi.fn();
    renderBoard(<Harness onChange={onChange} />);
    fireEvent.pointerDown(cell('Monday 5 October, 08:00 to 08:30'), { pointerType: 'touch' });
    fireEvent.pointerEnter(cell('Monday 5 October, 08:30 to 09:00'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('is one tab stop, moved by the arrow keys', () => {
    renderBoard(<Harness onChange={vi.fn()} />);
    const stops = screen
      .getAllByRole('button')
      .filter((b) => /, (free|busy)$/.test(b.getAttribute('aria-label') ?? ''))
      .filter((b) => b.getAttribute('tabindex') === '0');
    expect(stops).toHaveLength(1);
    const first = cell('Monday 5 October, 08:00 to 08:30');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cell('Tuesday 6 October, 08:00 to 08:30'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(cell('Tuesday 6 October, 08:30 to 09:00'));
    expect(document.activeElement!.getAttribute('tabindex')).toBe('0');
  });

  it('leaves a slot that has begun out of reach, and says so', () => {
    const now = Date.parse('2026-10-05T06:45:00Z'); // 08:45 Zagreb, Monday
    const live = layoutAvailability(link, 'Europe/Zagreb', 1, now);
    const onChange = vi.fn();
    renderBoard(
      <AvailabilityGrid layout={live} busy={new Set()} onChange={onChange} locale="en-GB" />,
    );
    const past = cell('Monday 5 October, 08:00 to 08:30, past');
    fireEvent.click(past);
    expect(onChange).not.toHaveBeenCalled();
    expect(getComputedStyle(past).backgroundColor).toBe(rgb(palettes.light.surfaceMuted));
  });

  it('pages a horizon longer than a week', () => {
    const long = layoutAvailability(
      { ...link, horizon: { ...link.horizon, end: '2026-10-18T22:00:00Z' } },
      'Europe/Zagreb',
      1,
      0,
    );
    renderBoard(
      <AvailabilityGrid layout={long} busy={new Set()} onChange={vi.fn()} locale="en-GB" />,
    );
    expect(screen.getByText('5 Oct – 11 Oct')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByText('12 Oct – 18 Oct')).toBeTruthy();
    expect(cell('Monday 12 October, 08:00 to 08:30')).toBeTruthy();
  });
});

describe('marking rather not (#383)', () => {
  function Marking({ onAvoid }: { onAvoid: (avoid: ReadonlySet<number>) => void }) {
    const [busy, setBusy] = useState<ReadonlySet<number>>(new Set([16]));
    const [avoid, setAvoid] = useState<ReadonlySet<number>>(new Set());
    return (
      <AvailabilityGrid
        layout={layout}
        busy={busy}
        avoid={avoid}
        mark="avoid"
        locale="en-GB"
        onChange={setBusy}
        onAvoidChange={(next) => {
          setAvoid(next);
          onAvoid(next);
        }}
      />
    );
  }

  it('paints the chosen mark, says it in words, and outlines it rather than filling it', () => {
    const onAvoid = vi.fn();
    renderBoard(<Marking onAvoid={onAvoid} />);
    fireEvent.click(cell('Monday 5 October, 09:00 to 09:30'));
    expect(onAvoid).toHaveBeenLastCalledWith(new Set([18]));
    const marked = cell('Monday 5 October, 09:00 to 09:30, rather not');
    expect(marked.getAttribute('aria-pressed')).toBe('true');
    expect(marked.textContent).toBe('Rather not');
    expect(getComputedStyle(marked).backgroundColor).not.toBe(rgb(palettes.light.borderStrong));
  });

  it('turns a busy cell rather not', () => {
    const onAvoid = vi.fn();
    renderBoard(<Marking onAvoid={onAvoid} />);
    fireEvent.click(cell('Monday 5 October, 08:00 to 08:30, busy'));
    expect(onAvoid).toHaveBeenLastCalledWith(new Set([16]));
    expect(cell('Monday 5 October, 08:00 to 08:30, rather not')).toBeTruthy();
  });

  it('names a day’s header for the mark it paints', () => {
    renderBoard(<Marking onAvoid={vi.fn()} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Tue 6 October, mark the whole day rather not' }),
    );
    expect(screen.getByRole('button', { name: 'Tue 6 October, clear the day' })).toBeTruthy();
  });
});
