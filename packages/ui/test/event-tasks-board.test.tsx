// @vitest-environment jsdom
/**
 * An event's tasks on the board, inside the event (owner, 2026-10-03, #467).
 *
 * What is the views' own: a block lists its tasks where it has the lines, counts the rest, and
 * counts them all where it has one line to spare; an all-day chip counts them; the agenda hangs
 * them under the event's row with their checkbox; and every event's name says how many it has.
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { AgendaView } from '../src/calendar/AgendaView';
import { TaskCount } from '../src/calendar/TaskChip';
import { TimeGridView, blockLayout } from '../src/calendar/TimeGridView';
import { buildAgenda } from '../src/calendar/agenda';
import { buildTimeGrid } from '../src/calendar/time-grid';
import type { GridEvent } from '../src/calendar/month-grid';
import type { GridTask } from '../src/calendar/tasks';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Tuesday 6 October 2026, 14:00 in Zagreb (CEST, +2). */
const TUE_1400 = Date.UTC(2026, 9, 6, 12);

const coat: GridTask = {
  id: 'coat',
  title: 'Bring lab coat',
  dueMs: TUE_1400,
  allDay: false,
  done: false,
};
const sheet: GridTask = {
  id: 'sheet',
  title: 'Print worksheet',
  dueMs: TUE_1400,
  allDay: false,
  done: true,
};
const goggles: GridTask = {
  id: 'goggles',
  title: 'Goggles',
  dueMs: TUE_1400,
  allDay: false,
  done: false,
};

function lab(hours: number, tasks: GridTask[]): GridEvent {
  return {
    id: 'lab',
    title: 'Chemistry lab',
    startMs: TUE_1400,
    endMs: TUE_1400 + hours * HOUR,
    allDay: false,
    colour: '#3B82F6',
    tasks,
  };
}

function day(events: GridEvent[]) {
  const grid = buildTimeGrid({ start: '2026-10-06', dayCount: 1, timeZone: ZAGREB, events });
  renderBoard(<TimeGridView grid={grid} locale="en-GB" onSelectEvents={vi.fn()} />);
}

describe('what a block has room for', () => {
  it('lists every task under the range when there are lines for both', () => {
    expect(blockLayout(4, 2, false)).toEqual({
      titleLines: 1,
      range: true,
      listed: 2,
      more: 0,
      count: false,
      inline: false,
    });
  });

  it('gives up the range before a task', () => {
    expect(blockLayout(3, 2, false)).toMatchObject({ range: false, listed: 2, more: 0 });
  });

  it('lists what fits and counts the rest on the last line', () => {
    expect(blockLayout(3, 4, false)).toMatchObject({ range: false, listed: 1, more: 3 });
  });

  it('counts them all where one line is left', () => {
    expect(blockLayout(2, 3, false)).toMatchObject({ listed: 0, more: 0, count: true });
  });

  it('marks them at the end of the title line where there is no other line (#497)', () => {
    expect(blockLayout(1, 3, false)).toMatchObject({
      listed: 0,
      more: 0,
      count: false,
      inline: true,
    });
    expect(blockLayout(1, 3, true)).toMatchObject({ titleLines: 1, count: false, inline: true });
  });

  it('only ever counts them in a narrow column, under a title of one or two lines', () => {
    expect(blockLayout(2, 2, true)).toMatchObject({ titleLines: 1, count: true, listed: 0 });
    expect(blockLayout(4, 2, true)).toMatchObject({ titleLines: 2, count: true, listed: 0 });
  });

  it('is what it always was with no tasks', () => {
    expect(blockLayout(2, 0, false)).toMatchObject({ titleLines: 1, range: true });
    expect(blockLayout(2, 0, true)).toMatchObject({ titleLines: 2, range: false });
    expect(blockLayout(1, 0, false)).toMatchObject({ titleLines: 1, range: false, inline: false });
  });
});

describe('an event’s tasks on the time grid', () => {
  it('are listed in a block with the lines, done ones struck, and said in its name', () => {
    day([lab(1.5, [coat, sheet])]);

    expect(screen.getByText('Bring lab coat')).toBeTruthy();
    expect(getComputedStyle(screen.getByText('Print worksheet')).textDecoration).toBe(
      'line-through',
    );
    expect(
      screen.getByRole('button', { name: 'Chemistry lab, 14:00 – 15:30, 2 tasks, 1 done' }),
    ).toBeTruthy();
  });

  it('are counted by how many are open where the block has one line to spare', () => {
    day([lab(0.5, [coat, sheet, goggles])]);

    expect(screen.queryByText('Bring lab coat')).toBeNull();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('are counted on the title line of a block with no other line (#497)', () => {
    day([{ ...lab(0.25, [coat, sheet, goggles]) }]);

    expect(screen.queryByText('Bring lab coat')).toBeNull();
    expect(screen.getByText('Chemistry lab')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('are the square alone at the end of a narrow block’s only line (#497)', () => {
    renderBoard(<TaskCount tasks={[coat, goggles]} markOnly />);
    expect(screen.queryByText('2')).toBeNull();
  });

  it('are not in the band, which is the standalone tasks’', () => {
    day([lab(1, [coat])]);
    expect(screen.queryByText('All-​day')).toBeNull();
  });

  it('are counted on an all-day event’s chip', () => {
    day([{ ...lab(24, [coat, goggles]), allDay: true, title: 'Sports day' }]);
    expect(screen.getByRole('button', { name: 'Sports day, all day, 2 tasks' })).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });
});

describe('an event’s tasks in the agenda', () => {
  it('are its row’s count, as the comp lists events alone, and say how many', () => {
    const days = buildAgenda({
      from: '2026-10-01',
      dayCount: 31,
      timeZone: ZAGREB,
      events: [{ ...lab(1, [coat, sheet, goggles]), location: '', notes: '' }],
    });
    renderBoard(<AgendaView days={days} timeZone={ZAGREB} locale="en-GB" onSelect={vi.fn()} />);

    expect(screen.getByRole('button', { name: /^Chemistry lab, .*3 tasks, 1 done$/ })).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Bring lab coat' })).toBeNull();
  });

  it('leave a standalone task its place by time among the events', () => {
    const late: GridTask = {
      ...goggles,
      id: 'late',
      title: 'Lab report',
      dueMs: TUE_1400 + 4 * HOUR,
    };
    const early: GridTask = { ...goggles, id: 'early', title: 'Print', dueMs: TUE_1400 - 4 * HOUR };
    const days = buildAgenda({
      from: '2026-10-01',
      dayCount: 31,
      timeZone: ZAGREB,
      events: [{ ...lab(1, []), location: '', notes: '' }],
      tasks: [early, late],
    });
    renderBoard(<AgendaView days={days} timeZone={ZAGREB} locale="en-GB" onSelect={vi.fn()} />);

    const rows = screen.getAllByRole('button').map((it) => it.getAttribute('aria-label') ?? '');
    expect(
      rows
        .filter((name) => /^(Print|Lab report|Chemistry lab)/.test(name))
        .map((name) => name.split(',')[0]),
    ).toEqual(['Print', 'Chemistry lab', 'Lab report']);
  });
});
