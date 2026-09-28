// @vitest-environment jsdom
/**
 * `TimeGridView` draws whatever `buildTimeGrid` decided. The geometry maths is covered in
 * `time-grid.test.ts`; what matters here is that the view puts it on screen on one minute
 * scale — including the three things a day/week view gets wrong most often: a DST day drawn
 * the same height as its neighbours, an overlap drawn at full width, and "now" carried by a
 * coloured line and nothing else.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { GUTTER_WIDTH, TimeGridView, initialScrollMinute } from '../src/calendar/TimeGridView';
import { CAPS_LETTER_SPACING, spacing, typography } from '../src/tokens';
import { buildTimeGrid } from '../src/calendar/time-grid';
import type { GridEvent } from '../src/calendar/month-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** 72dp per hour, the view's own scale. An hour of grid is this many px of layout. */
const HOUR_PX = 72;

function grid(start: string, dayCount: number, events: readonly GridEvent[] = []) {
  return buildTimeGrid({ start, dayCount, timeZone: ZAGREB, events });
}

function event(partial: Partial<GridEvent> & Pick<GridEvent, 'id' | 'startMs' | 'endMs'>) {
  return {
    title: 'Meeting',
    allDay: false,
    colour: '#3B82F6',
    ...partial,
  } satisfies GridEvent;
}

function labelled(container: HTMLElement, prefix: string) {
  const found = Array.from(container.querySelectorAll('[aria-label]')).find((node) =>
    node.getAttribute('aria-label')?.startsWith(prefix),
  );
  if (!found) throw new Error('Nothing labelled ' + prefix);
  return found as HTMLElement;
}

function px(node: HTMLElement, property: 'top' | 'height'): number {
  return Number.parseFloat(node.style[property]);
}

describe('TimeGridView', () => {
  it('names a block’s tags after its time, and nothing where it has none (FR-13)', () => {
    const at = Date.parse('2026-09-14T07:00:00.000Z');
    const { container } = renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 1, [
          event({ id: 'a', title: 'Paper 2', startMs: at, endMs: at + 7_200_000, tags: ['Exam'] }),
          event({ id: 'b', title: 'Lunch', startMs: at + 14_400_000, endMs: at + 18_000_000 }),
        ])}
        locale="en-GB"
      />,
    );

    expect(labelled(container, 'Paper 2').getAttribute('aria-label')).toBe(
      'Paper 2, 09:00 – 11:00, tagged Exam',
    );
    expect(labelled(container, 'Lunch').getAttribute('aria-label')).not.toContain('tagged');
  });

  it('draws one labelled column per day', () => {
    const { container } = renderBoard(<TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" />);
    const headers = Array.from(container.querySelectorAll('[aria-label]'));
    expect(headers).toHaveLength(7);
    expect(headers[0]?.getAttribute('aria-label')).toBe('2026-09-14, Mon');
    expect(headers[6]?.getAttribute('aria-label')).toBe('2026-09-20, Sun');
  });

  it('marks today with a text label, never colour alone (NFR-6)', () => {
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 3)} todayKey="2026-09-15" locale="en-GB" />,
    );
    expect(within(labelled(container, '2026-09-15')).getByText('Today')).toBeTruthy();
    expect(within(labelled(container, '2026-09-14')).queryByText('Today')).toBeNull();
    expect(labelled(container, '2026-09-15').getAttribute('aria-label')).toContain('today');
  });

  it('collars today at seven columns, where the word does not fit (NFR-6)', () => {
    // A week column is ~37dp on a 320dp phone and TODAY set in tracked caps is wider than that,
    // so the word is dropped and the *shape* carries it: a filled collar around the date, which
    // is not a colour-only signal. The accessible name still says it in every case.
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 7)} todayKey="2026-09-15" locale="en-GB" />,
    );

    expect(screen.queryByText('Today')).toBeNull();
    const collars = container.querySelectorAll('[data-testid="today-collar"]');
    expect(collars).toHaveLength(1);
    expect(within(labelled(container, '2026-09-15')).getByText('15')).toBeTruthy();
    expect(labelled(container, '2026-09-15').getAttribute('aria-label')).toContain('today');
  });

  it('positions a timed event on the grid’s own minute scale', () => {
    // 09:00–10:00 Europe/Zagreb, CEST (+2).
    const meeting = event({
      id: 'e1',
      title: 'Standup',
      startMs: Date.parse('2026-09-14T07:00:00.000Z'),
      endMs: Date.parse('2026-09-14T08:00:00.000Z'),
    });
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 1, [meeting])} locale="en-GB" />,
    );
    const block = labelled(container, 'Standup');

    expect(px(block, 'top')).toBeCloseTo(9 * HOUR_PX, 1);
    expect(px(block, 'height')).toBeCloseTo(HOUR_PX, 1);
    expect(block.getAttribute('aria-label')).toBe('Standup, 09:00 – 10:00');
  });

  it('divides the column between overlapping events, and leaves touching ones full width', () => {
    const events = [
      event({
        id: 'a',
        title: 'Interview',
        startMs: Date.parse('2026-09-14T07:00:00.000Z'),
        endMs: Date.parse('2026-09-14T09:00:00.000Z'),
      }),
      event({
        id: 'b',
        title: 'Overlap',
        startMs: Date.parse('2026-09-14T08:00:00.000Z'),
        endMs: Date.parse('2026-09-14T10:00:00.000Z'),
      }),
      event({
        id: 'c',
        title: 'After',
        startMs: Date.parse('2026-09-14T10:00:00.000Z'),
        endMs: Date.parse('2026-09-14T11:00:00.000Z'),
      }),
    ];
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 1, events)} locale="en-GB" />,
    );

    expect(labelled(container, 'Interview').style.width).toBe('50%');
    expect(labelled(container, 'Interview').style.left).toBe('0%');
    expect(labelled(container, 'Overlap').style.width).toBe('50%');
    expect(labelled(container, 'Overlap').style.left).toBe('50%');
    // The cluster ends when nothing is still running, so the next event gets the column back.
    expect(labelled(container, 'After').style.width).toBe('100%');
  });

  it('announces an event that runs across midnight as continuing', () => {
    const overnight = event({
      id: 'n',
      title: 'Deploy window',
      // 23:00 → 01:00 Europe/Zagreb.
      startMs: Date.parse('2026-09-14T21:00:00.000Z'),
      endMs: Date.parse('2026-09-14T23:00:00.000Z'),
    });
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 2, [overnight])} locale="en-GB" />,
    );
    const labels = Array.from(container.querySelectorAll('[aria-label]'))
      .map((node) => node.getAttribute('aria-label'))
      .filter((label) => label?.startsWith('Deploy window'));

    expect(labels).toHaveLength(2);
    expect(labels[0]).toContain('continues into the next day');
    expect(labels[1]).toContain('continues from the previous day');
  });

  it('shows the all-day band only when the range has an all-day event', () => {
    const plain = renderBoard(<TimeGridView grid={grid('2026-11-02', 1)} locale="en-GB" />);
    expect(plain.queryByText('All-\u200Bday')).toBeNull();
    cleanup();

    const holiday = event({
      id: 'h',
      title: 'Public holiday',
      // A whole local day: 1 Nov 2026 is CET (+1).
      startMs: Date.parse('2026-10-31T23:00:00.000Z'),
      endMs: Date.parse('2026-11-01T23:00:00.000Z'),
      allDay: true,
    });
    renderBoard(<TimeGridView grid={grid('2026-11-01', 1, [holiday])} locale="en-GB" />);
    expect(screen.getByText('All-\u200Bday')).toBeTruthy();
    expect(screen.getByText('Public holiday')).toBeTruthy();
  });

  it('lets the all-day label take a second line rather than truncate under font scaling', () => {
    // At 1.3× the caps label outgrows the 60dp gutter and read `ALL-D…`. It names the whole band,
    // so it breaks at its hyphen instead, both halves set against the grid like the hour labels.
    // Android's line breaker does not break after that hyphen by itself (it set `ALL-D` / `AY` on
    // the emulator), so a zero-width space names the break for both platforms.
    const holiday = event({
      id: 'h',
      title: 'Public holiday',
      startMs: Date.parse('2026-10-31T23:00:00.000Z'),
      endMs: Date.parse('2026-11-01T23:00:00.000Z'),
      allDay: true,
    });
    renderBoard(<TimeGridView grid={grid('2026-11-01', 1, [holiday])} locale="en-GB" />);
    const node = screen.getByText('All-\u200Bday');
    const label = getComputedStyle(node);

    expect(label.whiteSpace).not.toBe('nowrap');
    expect(label.textAlign).toBe('right');
  });

  it('draws a fall-back day taller than its neighbours, and marks where the short ones end', () => {
    // 25 October 2026: Europe/Zagreb repeats 02:00, so the day is 1500 minutes long.
    const { container } = renderBoard(<TimeGridView grid={grid('2026-10-24', 3)} locale="en-GB" />);
    const body = container.querySelector('[data-testid="time-grid-body"]') as HTMLElement;

    // Every other column is 1440 minutes, so the body takes the longest day's height.
    expect(px(body, 'height')).toBeCloseTo(1500 * (HOUR_PX / 60), 1);

    // Two of the three days end early on that scale, and say so rather than reading as free time.
    const shortfalls = Array.from(
      container.querySelectorAll<HTMLElement>('[data-testid="outside-day"]'),
    );
    expect(shortfalls).toHaveLength(2);
    for (const marker of shortfalls) expect(px(marker, 'top')).toBeCloseTo(24 * HOUR_PX, 1);
  });

  it('draws the current-time line on today’s column only, with the time beside it', () => {
    const { container } = renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 3)}
        todayKey="2026-09-15"
        nowMinute={14 * 60 + 30}
        locale="en-GB"
      />,
    );
    const line = labelled(container, 'Now');

    expect(line.getAttribute('aria-label')).toBe('Now, 14:30');
    expect(px(line, 'top')).toBeCloseTo(14.5 * HOUR_PX, 1);
    // One line, not one per column.
    expect(
      Array.from(container.querySelectorAll('[aria-label]')).filter((node) =>
        node.getAttribute('aria-label')?.startsWith('Now'),
      ),
    ).toHaveLength(1);
    // And the reading is on screen as text, so the line is never the only signal (NFR-6).
    expect(screen.getByText('14:30')).toBeTruthy();
  });

  it('drops the hour label the current-time reading would be drawn through', () => {
    renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 1)}
        todayKey="2026-09-14"
        nowMinute={15 * 60 + 51}
        locale="en-GB"
      />,
    );
    // 15:51 sits nine minutes from the 16:00 row, which is less than a line of caption text.
    expect(screen.getByText('15:51')).toBeTruthy();
    expect(screen.queryByText('16:00')).toBeNull();
    // The rows either side are far enough away to keep theirs.
    expect(screen.getByText('15:00')).toBeTruthy();
    expect(screen.getByText('17:00')).toBeTruthy();
  });

  it('labels hour rows in the viewer’s locale and zone', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 1)} locale="en-GB" />);
    expect(screen.getByText('09:00')).toBeTruthy();
    expect(screen.getByText('23:00')).toBeTruthy();
  });
});

describe('an all-day event', () => {
  const holiday = event({
    id: 'h',
    title: 'Public holiday',
    // A whole local day: 1 Nov 2026 is CET (+1).
    startMs: Date.parse('2026-10-31T23:00:00.000Z'),
    endMs: Date.parse('2026-11-01T23:00:00.000Z'),
    allDay: true,
  });

  /**
   * The band was a display case: turning an event all-day moved it out of the grid and into a
   * chip that took no touches, so the All-day switch was a one-way door out of its own editor.
   */
  it('is a button, and reports itself the way a timed block does', () => {
    const selected: string[][] = [];
    renderBoard(
      <TimeGridView
        grid={grid('2026-11-01', 1, [holiday])}
        onSelectEvents={(events) => selected.push(events.map((it) => it.id))}
        locale="en-GB"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Public holiday, all day' }));
    expect(selected).toEqual([['h']]);
  });

  it('names its tags to a screen reader, which the chip has no room to draw (FR-13)', () => {
    renderBoard(
      <TimeGridView
        grid={grid('2026-11-01', 1, [{ ...holiday, tags: ['Family'] }])}
        locale="en-GB"
      />,
    );

    expect(screen.getByLabelText('Public holiday, all day, tagged Family')).toBeTruthy();
  });

  it('is inert, and says so, on a grid with nowhere for a press to lead', () => {
    renderBoard(<TimeGridView grid={grid('2026-11-01', 1, [holiday])} locale="en-GB" />);

    const chip = screen.getByLabelText('Public holiday, all day');
    expect(chip.getAttribute('role')).not.toBe('button');
  });
});

describe('the rule down a column', () => {
  /**
   * The bench, the all-day band and the grid are three stacked rows of the same seven columns,
   * and the line down a day has to run through all three. It did not: the header drew a neutral
   * hairline even on today, the all-day band drew nothing except on today, and only the body
   * drew today's cord — so the line broke twice on its way from the date to the grid.
   */
  it('is the same rule in the header, the all-day band and the body', () => {
    const holiday = event({
      id: 'h',
      title: 'Public holiday',
      startMs: Date.parse('2026-10-31T23:00:00.000Z'),
      endMs: Date.parse('2026-11-01T23:00:00.000Z'),
      allDay: true,
    });
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-11-01', 3, [holiday])} todayKey="2026-11-02" locale="en-GB" />,
    );

    const edge = (node: HTMLElement) => {
      const style = getComputedStyle(node);
      return [style.borderLeftWidth, style.borderLeftColor].join(' ');
    };
    const header = labelled(container, '2026-11-02');
    const body = container.querySelector('[data-testid="time-grid-body"]') as HTMLElement;
    // The gutter is first in both the band and the body; the three day columns follow it.
    const allDayCell = header.parentElement?.nextElementSibling?.children[2] as HTMLElement;
    const column = body.children[2] as HTMLElement;

    expect(edge(header)).toBe(edge(column));
    expect(edge(allDayCell)).toBe(edge(column));
    // And a day that is not today carries the *other* rule, or the cord would mark nothing.
    expect(edge(labelled(container, '2026-11-01'))).not.toBe(edge(header));
  });
});

describe('initialScrollMinute', () => {
  /** Where the reading for that hour would be drawn, relative to the top of the viewport. */
  const labelTopAt = (offsetMinute: number, hour: number) =>
    (hour * 60 - offsetMinute) * (HOUR_PX / 60) - typography.caption.lineHeight / 2;

  it('opens within half an hour of the working day when the current time is not on screen', () => {
    const opened = initialScrollMinute();
    expect(opened).toBeLessThanOrEqual(8 * 60 - 30);
    expect(opened).toBeGreaterThan(7 * 60 - 10);
  });

  it('opens within half an hour of the current time when it is', () => {
    const opened = initialScrollMinute(14 * 60);
    expect(opened).toBeLessThanOrEqual(14 * 60 - 30);
    expect(opened).toBeGreaterThan(13 * 60 - 10);
  });

  it('opens on a whole reading rather than slicing one on the header rule', () => {
    // The frame every user is guaranteed to see. An offset that lands mid-label puts a cut hour
    // against the header rule, which is the complaint that started this — one scroll position
    // further down the day.
    expect(labelTopAt(initialScrollMinute(14 * 60), 13)).toBeCloseTo(0, 1);
    expect(labelTopAt(initialScrollMinute(), 7)).toBeCloseTo(0, 1);
  });

  it('never scrolls above the top of the day', () => {
    expect(initialScrollMinute(10)).toBe(0);
  });
});

describe('the cord between appointments', () => {
  it('draws the gap between two events, and nothing around a single one', () => {
    const morning = event({
      id: 'e1',
      title: 'Standup',
      startMs: Date.parse('2026-09-14T07:00:00.000Z'),
      endMs: Date.parse('2026-09-14T08:00:00.000Z'),
    });
    const afternoon = event({
      id: 'e2',
      title: 'Review',
      startMs: Date.parse('2026-09-14T12:00:00.000Z'),
      endMs: Date.parse('2026-09-14T13:00:00.000Z'),
    });

    const one = renderBoard(<TimeGridView grid={grid('2026-09-14', 1, [morning])} />);
    expect(one.container.querySelectorAll('[data-testid="slack-cord"]')).toHaveLength(0);
    cleanup();

    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 1, [morning, afternoon])} />,
    );
    const cords = container.querySelectorAll<HTMLElement>('[data-testid="slack-cord"]');
    expect(cords).toHaveLength(1);
    // 10:00 to 14:00 local: it starts where the first event ends and stops where the next begins.
    expect(px(cords[0] as HTMLElement, 'top')).toBeCloseTo(10 * HOUR_PX, 1);
    expect(px(cords[0] as HTMLElement, 'height')).toBeCloseTo(4 * HOUR_PX, 1);
  });

  it('leaves a turnaround too short to read undrawn', () => {
    // Fifteen minutes is shorter than the nodes at the ends of the cord; a line that short is a
    // smudge, and it is not the free time anyone is looking for.
    const first = event({
      id: 'e1',
      startMs: Date.parse('2026-09-14T07:00:00.000Z'),
      endMs: Date.parse('2026-09-14T08:00:00.000Z'),
    });
    const second = event({
      id: 'e2',
      startMs: Date.parse('2026-09-14T08:15:00.000Z'),
      endMs: Date.parse('2026-09-14T09:00:00.000Z'),
    });
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 1, [first, second])} />,
    );

    expect(container.querySelectorAll('[data-testid="slack-cord"]')).toHaveLength(0);
  });
});

describe('the hour gutter', () => {
  /**
   * jsdom performs no layout, so the reading that overflowed cannot be caught by rendering it —
   * it was found by measuring the real thing in Chrome. What is asserted here is the arithmetic
   * that measurement produced, which is the same technique `tokens.test.ts` uses for the type
   * scale: state the requirement independently, and let the constant fail against it.
   */
  it('holds the widest clock reading at the weight the now rail draws it in', () => {
    // Measured in Chrome at `typography.caption` (11px, 0.2 tracking): "12:00 AM" was 47.7dp at
    // weight 400 and 51.2dp at weight 700. `clock.ts` dropped the day period, so the reading is
    // now that string's first five glyphs — the digits are tabular, so "23:00" and "00:00" are
    // the width of "12:00" exactly, about 32dp bold once " AM" comes off. The now reading is the
    // bold one, and it is the only label in the gutter that also pads its own ground.
    const WIDEST_BOLD_READING = 36;
    const RIGHT_OFFSET = spacing.xs;
    const NOW_LABEL_PADDING = 2 * 2;

    expect(GUTTER_WIDTH).toBeGreaterThanOrEqual(
      RIGHT_OFFSET + WIDEST_BOLD_READING + NOW_LABEL_PADDING,
    );
  });

  /**
   * And the reason it did **not** shrink to fit that reading.
   *
   * The clock stopped being the widest thing in the gutter when it lost its day period, but the
   * gutter has a second tenant: the band label above the grid, in tracked caps, naming a whole
   * row rather than one line. Sizing to the clock alone truncates it to `ALL-…`. This is the
   * constraint that is actually binding now, so it is the one stated here.
   */
  it('also holds the band label the all-day row is named by', () => {
    // Seven caps glyphs at `typography.caption` with `CAPS_LETTER_SPACING`: ~46dp of letterforms
    // plus 7 × 0.9 of tracking. Same technique as above — the requirement is stated
    // independently and the constant is made to fail against it.
    const BAND_LABEL = 46 + 7 * CAPS_LETTER_SPACING;

    expect(GUTTER_WIDTH).toBeGreaterThanOrEqual(BAND_LABEL + spacing.xs);
    // It is on screen whole, which is the failure the arithmetic is standing in for.
    renderBoard(
      <TimeGridView
        grid={grid('2026-11-01', 7, [
          event({
            id: 'h',
            title: 'Public holiday',
            startMs: Date.parse('2026-10-31T23:00:00.000Z'),
            endMs: Date.parse('2026-11-01T23:00:00.000Z'),
            allDay: true,
          }),
        ])}
        locale="en-GB"
      />,
    );
    expect(screen.getByText('All-\u200Bday')).toBeTruthy();
  });

  it('pins the midnight reading inside the body instead of over the day headers', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 1)} locale="en-GB" />);
    const halfLine = typography.caption.lineHeight / 2;

    // Centring used to be a negative `marginTop` on the shared style, which is why this reads
    // the box rather than the `top` alone: `top` was already 0 at midnight and the label was
    // still drawn seven pixels above the body.
    const boxTop = (node: HTMLElement) =>
      px(node, 'top') + Number.parseFloat(getComputedStyle(node).marginTop || '0');

    // Every reading is centred on the rail it names — half a line of caption text above it.
    expect(boxTop(screen.getByText('09:00'))).toBeCloseTo(9 * HOUR_PX - halfLine, 1);
    // Except midnight, whose rail is the top edge of the body: half a line above *that* is the
    // header band, and a gutter reading drawn there lands on top of the day it belongs to.
    expect(boxTop(screen.getByText('00:00'))).toBe(0);
  });
});

describe('a press on open grid', () => {
  /**
   * The geometry the whole open-grid tap rests on, at the level where it broke.
   *
   * `locationX`/`locationY` are typed as plain numbers but do not exist on the web target —
   * `react-native-web` calls `onPress` from the DOM `click` handler with a `MouseEvent`. So the
   * event shape these tests send is the one the browser actually delivers: coordinates, and no
   * location fields at all.
   */
  function column(container: HTMLElement): HTMLElement {
    const body = container.querySelector('[data-testid="time-grid-body"]');
    if (body === null) throw new Error('The grid body is not on screen');
    // The gutter is first; the day columns follow it.
    const found = body.querySelectorAll<HTMLElement>(':scope > div')[1];
    if (found === undefined) throw new Error('The grid has no day column');
    return found;
  }

  function grid() {
    return buildTimeGrid({ start: '2026-09-10', dayCount: 1, timeZone: ZAGREB, events: [] });
  }

  it('resolves the minute under the pointer without a native location reading', () => {
    const slots: number[] = [];
    const { container } = renderBoard(
      <TimeGridView grid={grid()} onSelectSlot={(_column, minute) => slots.push(minute)} />,
    );

    // jsdom reports a zero rect, so the viewport coordinate is the offset into the column.
    // 360dp at 72dp an hour is 05:00.
    fireEvent.click(column(container), { clientX: 40, clientY: 360 });

    expect(slots).toEqual([300]);
  });

  it('never hands the caller a minute that is not a number', () => {
    const slots: number[] = [];
    const { container } = renderBoard(
      <TimeGridView grid={grid()} onSelectSlot={(_column, minute) => slots.push(minute)} />,
    );

    // No coordinates and no location fields: nothing here can say where the press landed, and
    // the honest answer is to do nothing rather than to invent a time. Before the guard this
    // produced `NaN`, which passed the range check and reached `new Date()` in the editor.
    fireEvent.click(column(container), { clientX: undefined, clientY: undefined });

    for (const minute of slots) expect(Number.isFinite(minute)).toBe(true);
  });
});

/**
 * Pressing a column header opens that day (device pass, 2026-09-09).
 *
 * The month view has always taught that pressing a date opens it; a week whose headers ignored
 * that taught the opposite one screen later. The header is a target only where it means
 * something — a one-column grid already *is* the day view.
 */
describe('opening a day from its header', () => {
  const header = (name: string) => screen.queryByRole('button', { name });

  it('makes each column header a button on a week', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" onSelectDay={vi.fn()} />);

    expect(header('2026-09-16, Wed')).toBeTruthy();
  });

  it('reports the column that was pressed, not the one the week starts on', () => {
    const onSelectDay = vi.fn();
    renderBoard(
      <TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" onSelectDay={onSelectDay} />,
    );

    fireEvent.click(header('2026-09-16, Wed') as HTMLElement);

    expect(onSelectDay.mock.calls[0]![0]).toMatchObject({ key: '2026-09-16' });
  });

  it('leaves the header inert on a grid that is already one day', () => {
    // A target that does nothing is worse than no target: it invites the press and answers it
    // with silence.
    renderBoard(<TimeGridView grid={grid('2026-09-16', 1)} locale="en-GB" onSelectDay={vi.fn()} />);

    expect(header('2026-09-16, Wed')).toBeNull();
  });

  it('leaves the header inert when no caller wants the day', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" />);

    expect(header('2026-09-16, Wed')).toBeNull();
  });

  it('keeps naming today in the header it made pressable', () => {
    // The name carries today for a reader (NFR-6); making the cell a button must not cost it.
    renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 7)}
        todayKey="2026-09-16"
        locale="en-GB"
        onSelectDay={vi.fn()}
      />,
    );

    expect(header('2026-09-16, Wed, today')).toBeTruthy();
  });
});
