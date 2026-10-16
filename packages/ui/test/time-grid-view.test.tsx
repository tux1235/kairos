// @vitest-environment jsdom
/**
 * `TimeGridView` draws whatever `buildTimeGrid` decided. The geometry maths is covered in
 * `time-grid.test.ts`; what matters here is that the view puts it on screen on one minute
 * scale — including the three things a day/week view gets wrong most often: a DST day drawn
 * the same height as its neighbours, an overlap drawn at full width, and "now" carried by a
 * coloured line and nothing else.
 */
import { Dimensions } from 'react-native';
import type { ScaledSize } from 'react-native';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { GUTTER_WIDTH, TimeGridView, initialScrollMinute } from '../src/calendar/TimeGridView';
import { inks } from '../src/tokens';
import { buildTimeGrid } from '../src/calendar/time-grid';
import type { GridEvent } from '../src/calendar/month-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** 43dp per hour, the view's own scale (the Overprint comp's). */
const HOUR_PX = 43;
/** Half an hour label's height: a reading is centred on its line. */
const HOUR_LABEL_HALF = 6;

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

  it('draws one labelled column per day, named as it is printed, never by its key (#731)', () => {
    const { container } = renderBoard(<TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" />);
    const headers = Array.from(container.querySelectorAll('[aria-label]'));
    expect(headers).toHaveLength(7);
    expect(headers[0]?.getAttribute('aria-label')).toBe('Mon 14 September');
    expect(headers[6]?.getAttribute('aria-label')).toBe('Sun 20 September');
  });

  it('prints today’s date in the spot pink and says today in its name (NFR-6)', () => {
    // The comp's today: the date in pink, the weekday in key ink where the others are faint, and
    // `today` in the accessible name, so the pink is never the only channel.
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 7)} todayKey="2026-09-15" locale="en-GB" />,
    );

    const dates = container.querySelectorAll<HTMLElement>('[data-testid="today-date"]');
    expect(dates).toHaveLength(1);
    expect(dates[0]?.textContent).toBe('15');
    expect(getComputedStyle(dates[0] as HTMLElement).color).toBe(rgb(day.accent));
    expect(labelled(container, 'Tue 15 September').getAttribute('aria-label')).toContain('today');
    expect(labelled(container, 'Mon 14 September').getAttribute('aria-label')).not.toContain(
      'today',
    );
  });

  it('names a day already gone with its date in faint ink, not faded (#732)', () => {
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 3)} todayKey="2026-09-15" locale="en-GB" />,
    );
    const inner = (key: string) => labelled(container, key).firstElementChild as HTMLElement;
    const date = (key: string) => getComputedStyle(inner(key).lastElementChild as HTMLElement);

    expect(getComputedStyle(inner('Mon 14 September')).opacity).not.toBe('0.45');
    expect(date('Mon 14 September').color).toBe(rgb(day.textFaint));
    expect(date('Wed 16 September').color).toBe(rgb(day.text));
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

  it('says a block’s day on a board of several, where a repeat would read the same (#737)', () => {
    const at = Date.parse('2026-09-14T07:00:00.000Z');
    const standups = [0, 1].map((day) =>
      event({
        id: `s${day}`,
        title: 'Standup',
        startMs: at + day * 86_400_000,
        endMs: at + day * 86_400_000 + 1_800_000,
      }),
    );
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-09-14', 3, standups)} locale="en-GB" />,
    );

    expect(
      Array.from(container.querySelectorAll('[aria-label^="Standup"]')).map((node) =>
        node.getAttribute('aria-label'),
      ),
    ).toEqual([
      'Standup, Mon 14 September, 09:00 – 09:30',
      'Standup, Tue 15 September, 09:00 – 09:30',
    ]);
  });

  it('says a clash, as the agenda’s row does, and nothing on one that only touches (#737)', () => {
    const at = Date.parse('2026-09-14T07:00:00.000Z');
    const { container } = renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 1, [
          event({ id: 'a', title: 'Interview', startMs: at, endMs: at + 7_200_000 }),
          event({ id: 'b', title: 'Review', startMs: at + 3_600_000, endMs: at + 10_800_000 }),
          event({ id: 'c', title: 'After', startMs: at + 10_800_000, endMs: at + 14_400_000 }),
        ])}
        locale="en-GB"
      />,
    );

    expect(labelled(container, 'Interview').getAttribute('aria-label')).toBe(
      'Interview, 09:00 – 11:00, clashes with Review',
    );
    expect(labelled(container, 'Review').getAttribute('aria-label')).toBe(
      'Review, 10:00 – 12:00, clashes with Interview',
    );
    expect(labelled(container, 'After').getAttribute('aria-label')).toBe('After, 12:00 – 13:00');
  });

  it('overprints clashing events offset from each other, and leaves touching ones full width', () => {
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

    // The comp's clash: each keeps 68% of the column and the second starts 32% in, so the two
    // overlap and their inks overprint rather than being squeezed side by side.
    expect(Number.parseFloat(labelled(container, 'Interview').style.width)).toBeCloseTo(68, 5);
    expect(labelled(container, 'Interview').style.left).toBe('0%');
    expect(Number.parseFloat(labelled(container, 'Overlap').style.width)).toBeCloseTo(68, 5);
    expect(Number.parseFloat(labelled(container, 'Overlap').style.left)).toBeCloseTo(32, 5);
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

  it('prints an all-day event in the band, and closes the board with the key rule either way', () => {
    // The comp closes the day names and the band with one 2dp key-ink rule, whether or not the
    // band has anything in it.
    const closing = (container: HTMLElement) => {
      const body = container.querySelector('[data-testid="time-grid-body"]') as HTMLElement;
      return body.parentElement!.parentElement!.previousElementSibling as HTMLElement;
    };
    const plain = renderBoard(<TimeGridView grid={grid('2026-11-02', 1)} locale="en-GB" />);
    expect(getComputedStyle(closing(plain.container)).borderBottomWidth).toBe('2px');
    cleanup();

    const holiday = event({
      id: 'h',
      title: 'Public holiday',
      // A whole local day: 1 Nov 2026 is CET (+1).
      startMs: Date.parse('2026-10-31T23:00:00.000Z'),
      endMs: Date.parse('2026-11-01T23:00:00.000Z'),
      allDay: true,
    });
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-11-01', 1, [holiday])} locale="en-GB" />,
    );
    expect(screen.getByText('Public holiday')).toBeTruthy();
    expect(getComputedStyle(closing(container)).borderBottomWidth).toBe('2px');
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

  it('gives the keyboard only named stops, never the columns themselves (NFR-6, #728)', () => {
    // A column is a Pressable for pointer geometry. On the web it was a Tab stop with no name,
    // seven of them on a week, between the header and the first event.
    const at = Date.parse('2026-09-15T07:00:00.000Z');
    const { container } = renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 7, [
          event({ id: 'a', title: 'Paper 2', startMs: at, endMs: at + 3_600_000 }),
        ])}
        locale="en-GB"
        onSelectDay={vi.fn()}
      />,
    );
    const stops = Array.from(container.querySelectorAll<HTMLElement>('[tabindex="0"]'));

    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) expect(stop.getAttribute('aria-label')).toBeTruthy();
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
    // A label needs a role to be read on the web; the line is a drawn mark (#730).
    expect(line.getAttribute('role')).toBe('img');
    // Centred on the minute: the line is 2.5dp thick.
    expect(px(line, 'top')).toBeCloseTo(14.5 * HOUR_PX - 1.25, 1);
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
    // 15:51 sits nine minutes from the 16 row, which is less than the pill is tall.
    expect(screen.getByText('15:51')).toBeTruthy();
    expect(screen.queryByText('16')).toBeNull();
    // The rows either side are far enough away to keep theirs.
    expect(screen.getByText('15')).toBeTruthy();
    expect(screen.getByText('17')).toBeTruthy();
  });

  it('keeps the hour label the reading only comes near, as the comp keeps 11 under 10:40', () => {
    renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 1)}
        todayKey="2026-09-14"
        nowMinute={10 * 60 + 40}
        locale="en-GB"
      />,
    );
    expect(screen.getByText('10:40')).toBeTruthy();
    expect(screen.getByText('11')).toBeTruthy();
  });

  it('sizes the now pill and a timed task’s mark for Text Size (#533)', () => {
    vi.spyOn(Dimensions, 'get').mockReturnValue({
      width: 390,
      height: 844,
      scale: 1,
      fontScale: 2,
    } as ScaledSize);
    const grid = buildTimeGrid({
      start: '2026-09-14',
      dayCount: 1,
      timeZone: ZAGREB,
      tasks: [
        {
          id: 't',
          title: 'Hand in',
          dueMs: Date.parse('2026-09-14T13:00:00.000Z'),
          allDay: false,
          done: false,
        },
      ],
    });
    renderBoard(
      <TimeGridView
        grid={grid}
        todayKey="2026-09-14"
        nowMinute={10 * 60 + 40}
        locale="en-GB"
        onSelectTask={vi.fn()}
      />,
    );

    // The pill stops at 1.2x, so it still fits the gutter: 16dp becomes 19.2.
    expect(screen.getByTestId('now-pill').style.height).toBe('19.2px');
    // The task's line follows the scale in full: a 14dp line at 2x and 4dp of air.
    expect(screen.getByTestId('grid-task').style.height).toBe('32px');
    vi.restoreAllMocks();
  });

  it('labels hour rows with the two-digit hour, as the comp does', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 1)} locale="en-GB" />);
    expect(screen.getByText('09')).toBeTruthy();
    expect(screen.getByText('23')).toBeTruthy();
  });

  it('prints an event that has ended in grey at half strength, its words at full (#732)', () => {
    const at = Date.parse('2026-09-14T07:00:00.000Z');
    const { container } = renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 1, [
          event({ id: 'a', title: 'Earlier', startMs: at, endMs: at + 3_600_000 }),
          event({ id: 'b', title: 'Later', startMs: at + 18_000_000, endMs: at + 21_600_000 }),
        ])}
        todayKey="2026-09-14"
        nowMinute={12 * 60}
        locale="en-GB"
      />,
    );

    const earlier = labelled(container, 'Earlier');
    const later = labelled(container, 'Later');
    const screenOf = (block: HTMLElement) =>
      getComputedStyle(block.firstElementChild as HTMLElement).backgroundColor;
    const graphite = (alpha: number) =>
      rgb(inks.light.graphite).replace('rgb', 'rgba').replace(')', `, ${alpha})`);

    // The ink at half: the screen at half its strength, the edge at half.
    expect(screenOf(earlier)).toBe(graphite(0.15));
    expect(getComputedStyle(earlier).borderTopColor).toBe(graphite(0.5));
    expect(getComputedStyle(earlier).opacity).not.toBe('0.5');
    expect(getComputedStyle(screen.getByText('Earlier')).color).toBe(rgb(day.textMuted));
    expect(getComputedStyle(later).borderTopColor).toBe(rgb(inks.light.blue));
    expect(getComputedStyle(screen.getByText('Later')).color).toBe(rgb(day.text));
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

describe('the board’s lines', () => {
  /**
   * The comp prints the hours as hairlines and nothing else: no rule down a column, no band of
   * ground behind the day names. Structure is the hours and the one 2dp key rule.
   */
  it('prints no rule down a column, in the header or the body', () => {
    const { container } = renderBoard(
      <TimeGridView grid={grid('2026-11-01', 3)} todayKey="2026-11-02" locale="en-GB" />,
    );
    const body = container.querySelector('[data-testid="time-grid-body"]') as HTMLElement;
    const width = (node: HTMLElement) => getComputedStyle(node).borderLeftWidth || '0px';

    expect(width(labelled(container, 'Mon 2 November'))).toBe('0px');
    expect(width(body.children[2] as HTMLElement)).toBe('0px');
  });
});

describe('initialScrollMinute', () => {
  /** Where the reading for that hour would be drawn, relative to the top of the viewport. */
  const labelTopAt = (offsetMinute: number, hour: number) =>
    (hour * 60 - offsetMinute) * (HOUR_PX / 60) - HOUR_LABEL_HALF;

  it('opens half an hour before the working day, with now inside it, as the comp opens on 08:30', () => {
    expect(initialScrollMinute()).toBe(8 * 60 + 30);
    expect(initialScrollMinute(10 * 60 + 40)).toBe(8 * 60 + 30);
    // The working day is the person's own (FR-15).
    expect(initialScrollMinute(10 * 60, 7 * 60)).toBe(6 * 60 + 30);
  });

  it('opens half an hour above now when now is outside the working day', () => {
    const late = initialScrollMinute(21 * 60);
    expect(late).toBeLessThanOrEqual(21 * 60 - 30);
    expect(late).toBeGreaterThan(20 * 60 - 10);
    const early = initialScrollMinute(6 * 60 + 15);
    expect(early).toBeLessThanOrEqual(6 * 60 - 15);
  });

  it('opens on a whole reading when it opens on now, rather than slicing one on the rule', () => {
    // The frame every user is guaranteed to see. An offset that lands mid-label puts a cut hour
    // against the rule, one scroll position further down the day.
    expect(labelTopAt(initialScrollMinute(21 * 60), 20)).toBeCloseTo(0, 1);
  });

  it('never scrolls above the top of the day', () => {
    expect(initialScrollMinute(10)).toBe(0);
  });
});

describe('the hour gutter', () => {
  it('holds the now reading’s pill, its widest tenant', () => {
    // The pill is 36dp, the comp's; the two-digit hours are narrower.
    expect(GUTTER_WIDTH).toBeGreaterThanOrEqual(36);
    renderBoard(
      <TimeGridView
        grid={grid('2026-09-14', 7)}
        todayKey="2026-09-15"
        nowMinute={10 * 60 + 40}
        locale="en-GB"
      />,
    );
    const pill = screen.getByText('10:40').parentElement as HTMLElement;
    expect(Number.parseFloat(getComputedStyle(pill).width)).toBeLessThanOrEqual(GUTTER_WIDTH);
    expect(getComputedStyle(pill).backgroundColor).toBe(rgb(day.accent));
  });

  it('pins the midnight reading inside the body instead of over the band', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 1)} locale="en-GB" />);

    // Every reading is centred on the line it names. Midnight's line is the top edge of the
    // body, and a reading drawn above it lands on the band.
    expect(px(screen.getByText('09'), 'top')).toBeCloseTo(9 * HOUR_PX - HOUR_LABEL_HALF, 1);
    expect(px(screen.getByText('00'), 'top')).toBe(0);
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
    // 215dp at 43dp an hour is 05:00.
    fireEvent.click(column(container), { clientX: 40, clientY: 215 });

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

    expect(header('Wed 16 September')).toBeTruthy();
  });

  it('reports the column that was pressed, not the one the week starts on', () => {
    const onSelectDay = vi.fn();
    renderBoard(
      <TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" onSelectDay={onSelectDay} />,
    );

    fireEvent.click(header('Wed 16 September') as HTMLElement);

    expect(onSelectDay.mock.calls[0]![0]).toMatchObject({ key: '2026-09-16' });
  });

  it('leaves the header inert on a grid that is already one day', () => {
    // A target that does nothing is worse than no target: it invites the press and answers it
    // with silence.
    renderBoard(<TimeGridView grid={grid('2026-09-16', 1)} locale="en-GB" onSelectDay={vi.fn()} />);

    expect(header('Wed 16 September')).toBeNull();
  });

  it('leaves the header inert when no caller wants the day', () => {
    renderBoard(<TimeGridView grid={grid('2026-09-14', 7)} locale="en-GB" />);

    expect(header('Wed 16 September')).toBeNull();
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

    expect(header('Wed 16 September, today')).toBeTruthy();
  });
});
