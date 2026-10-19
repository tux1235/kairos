/**
 * Tasks on the calendar surface (#467, FR-14): which day a task lands on, the order a day's tasks
 * take, and the Tasks tab's groups.
 *
 * The views draw what this decides, so the question that can go wrong — *which day is a due on* —
 * is asserted here in one line rather than read off a screen. A due reaches the board as an
 * instant: a timed one is the instant itself, and a date-only one is that date's midnight in the
 * home zone (the mapping in `apps/mobile` carries it there, ADR-008). Both are read in the home
 * zone, and the DST days below are where a naive reading would put them on the wrong day.
 */
import { describe, expect, it } from 'vitest';
import {
  compareGridTasks,
  eventTaskLabel,
  groupTasks,
  newTaskDraft,
  setTaskDate,
  setTaskDue,
  setTaskTime,
  setTaskTimed,
  taskDayKey,
  taskDueLabel,
  taskDueTime,
  taskNotes,
} from '../src/calendar/tasks';
import type { GridTask } from '../src/calendar/tasks';
import { buildAgenda } from '../src/calendar/agenda';
import { buildMonthGrid } from '../src/calendar/month-grid';
import { buildTimeGrid } from '../src/calendar/time-grid';

const ZAGREB = 'Europe/Zagreb';
const AUCKLAND = 'Pacific/Auckland';
const HOUR = 3_600_000;

function task(overrides: Partial<GridTask> & { id: string }): GridTask {
  return { title: 'Lab report', dueMs: null, allDay: false, done: false, ...overrides };
}

/** Local Zagreb midnight of a date, the way a date-only due reaches the board. */
function zagrebMidnight(year: number, month: number, day: number, offsetHours: number): number {
  return Date.UTC(year, month - 1, day) - offsetHours * HOUR;
}

describe('a task’s notes (#762)', () => {
  it('keeps them as typed, and nothing but space as none', () => {
    expect(taskNotes('milk\neggs')).toBe('milk\neggs');
    expect(taskNotes('  milk ')).toBe('  milk ');
    expect(taskNotes(' \n ')).toBeUndefined();
    expect(taskNotes('')).toBeUndefined();
    expect(taskNotes(null)).toBeUndefined();
    expect(taskNotes(undefined)).toBeUndefined();
  });
});

describe('which day a task lands on', () => {
  it('reads a timed due in the home zone, not in UTC', () => {
    // 00:30 in Zagreb on 4 October is still 3 October in UTC.
    const due = Date.UTC(2026, 9, 3, 22, 30);
    expect(taskDayKey(task({ id: 'a', dueMs: due }), ZAGREB)).toBe('2026-10-04');
    expect(taskDayKey(task({ id: 'a', dueMs: due }), 'UTC')).toBe('2026-10-03');
  });

  it('keeps a timed due on its day on the spring-forward day', () => {
    // 29 March 2026: Zagreb goes from 02:00 to 03:00. 00:30 is still CET (UTC+1), 23:30 is CEST.
    const early = Date.UTC(2026, 2, 28, 23, 30);
    const late = Date.UTC(2026, 2, 29, 21, 30);
    expect(taskDayKey(task({ id: 'a', dueMs: early }), ZAGREB)).toBe('2026-03-29');
    expect(taskDayKey(task({ id: 'b', dueMs: late }), ZAGREB)).toBe('2026-03-29');
  });

  it('keeps a timed due on its day on the fall-back day', () => {
    // 25 October 2026: Zagreb goes from 03:00 back to 02:00, so the day is 25 hours long.
    const late = Date.UTC(2026, 9, 25, 22, 30);
    expect(taskDayKey(task({ id: 'a', dueMs: late }), ZAGREB)).toBe('2026-10-25');
  });

  it('puts a date-only due on its date, whichever offset that midnight has', () => {
    const spring = zagrebMidnight(2026, 3, 29, 1);
    const autumn = zagrebMidnight(2026, 10, 25, 2);
    expect(taskDayKey(task({ id: 'a', dueMs: spring, allDay: true }), ZAGREB)).toBe('2026-03-29');
    expect(taskDayKey(task({ id: 'b', dueMs: autumn, allDay: true }), ZAGREB)).toBe('2026-10-25');
  });

  it('has no day for a task with no due', () => {
    expect(taskDayKey(task({ id: 'a' }), ZAGREB)).toBeNull();
  });
});

describe('the order of a day’s tasks', () => {
  it('puts date-only tasks first, then timed ones by time, then by title', () => {
    const day = zagrebMidnight(2026, 10, 6, 2);
    const tasks = [
      task({ id: 'late', title: 'Call', dueMs: day + 15 * HOUR }),
      task({ id: 'dated-b', title: 'Pack', dueMs: day, allDay: true }),
      task({ id: 'early', title: 'Print', dueMs: day + 9 * HOUR }),
      task({ id: 'dated-a', title: 'Buy milk', dueMs: day, allDay: true }),
    ];
    expect([...tasks].sort(compareGridTasks).map((it) => it.id)).toEqual([
      'dated-a',
      'dated-b',
      'early',
      'late',
    ]);
  });

  it('keeps one event’s tasks in the order its checklist lists them', () => {
    const start = zagrebMidnight(2026, 10, 6, 2) + 14 * HOUR;
    const tasks = [
      { ...task({ id: 'coat', title: 'Lab coat', dueMs: start }), eventId: 'lab' },
      { ...task({ id: 'goggles', title: 'Safety goggles', dueMs: start }), eventId: 'lab' },
      { ...task({ id: 'sheet', title: 'Print the lab sheet', dueMs: start }), eventId: 'lab' },
      task({ id: 'alone', title: 'Call', dueMs: start }),
    ];
    expect([...tasks].sort(compareGridTasks).map((it) => it.id)).toEqual([
      'alone',
      'coat',
      'goggles',
      'sheet',
    ]);
  });
});

describe('the views carry a day’s tasks', () => {
  const tuesday = zagrebMidnight(2026, 10, 6, 2);
  const tasks = [
    task({ id: 'timed', dueMs: tuesday + 15 * HOUR }),
    task({ id: 'dated', dueMs: tuesday, allDay: true }),
    task({ id: 'undated' }),
  ];

  it('files them under the column of the time grid they are due on', () => {
    const grid = buildTimeGrid({ start: '2026-10-05', dayCount: 7, timeZone: ZAGREB, tasks });
    const byDay = grid.columns.map((column) => [column.key, column.tasks.map((it) => it.id)]);
    expect(byDay.filter(([, ids]) => ids!.length > 0)).toEqual([
      ['2026-10-06', ['dated', 'timed']],
    ]);
  });

  it('files them under the month cell they are due on', () => {
    const grid = buildMonthGrid({ year: 2026, month: 10, timeZone: ZAGREB, tasks });
    const cell = grid.weeks.flat().find((it) => it.key === '2026-10-06');
    expect(cell?.tasks.map((it) => it.id)).toEqual(['dated', 'timed']);
    expect(cell?.events).toEqual([]);
  });

  it('draws an agenda day that has only tasks on it', () => {
    const days = buildAgenda({ from: '2026-10-01', dayCount: 31, timeZone: ZAGREB, tasks });
    expect(days.map((day) => [day.key, day.tasks.map((it) => it.id), day.events])).toEqual([
      ['2026-10-06', ['dated', 'timed'], []],
    ]);
  });
});

describe('the Tasks tab’s groups', () => {
  const today = '2026-10-03';
  const at = (day: number, hour = 0) => zagrebMidnight(2026, 10, day, 2) + hour * HOUR;

  it('reads overdue, today, each later date and no date, with done kept apart', () => {
    const groups = groupTasks(
      [
        task({ id: 'later', dueMs: at(6), allDay: true }),
        task({ id: 'none' }),
        task({ id: 'past', dueMs: at(1, 9) }),
        task({ id: 'today', dueMs: at(3, 15) }),
        task({ id: 'done-past', dueMs: at(1), allDay: true, done: true }),
        task({ id: 'next', dueMs: at(4, 9) }),
        task({ id: 'done-none', done: true }),
      ],
      today,
      ZAGREB,
    );

    expect(groups.open.map((group) => [group.key, group.tasks.map((it) => it.id)])).toEqual([
      ['overdue', ['past']],
      ['today', ['today']],
      ['2026-10-04', ['next']],
      ['2026-10-06', ['later']],
      ['none', ['none']],
    ]);
    expect(groups.done.map((it) => it.id)).toEqual(['done-past', 'done-none']);
  });

  it('leaves out a group with nothing in it', () => {
    const groups = groupTasks([task({ id: 'none' })], today, ZAGREB);
    expect(groups.open.map((group) => group.key)).toEqual(['none']);
    expect(groups.done).toEqual([]);
  });
});

describe('setting a due on the task sheet', () => {
  const now = Date.UTC(2026, 9, 3, 12);

  it('starts with no due, and a due turned on is today, as a date', () => {
    const draft = newTaskDraft();
    expect(draft.dueMs).toBeNull();
    const due = setTaskDue(draft, true, ZAGREB, now);
    expect(due.allDay).toBe(true);
    expect(due.dueMs).toBe(zagrebMidnight(2026, 10, 3, 2));
    expect(setTaskDue(due, false, ZAGREB, now)).toMatchObject({ dueMs: null, allDay: false });
  });

  it('gives a time turned on 09:00 of that day, and takes it back to the date when off', () => {
    const dated = setTaskDue(newTaskDraft(), true, ZAGREB, now);
    const timed = setTaskTimed(dated, true, ZAGREB);
    expect(timed.allDay).toBe(false);
    expect(taskDueTime(timed, ZAGREB)).toEqual({ hour: 9, minute: 0 });
    expect(setTaskTimed(timed, false, ZAGREB).dueMs).toBe(dated.dueMs);
  });

  it('keeps the wall-clock time when the date moves across a DST change', () => {
    const timed = setTaskTime(
      setTaskTimed(setTaskDue(newTaskDraft(), true, ZAGREB, now), true, ZAGREB),
      { hour: 15, minute: 30 },
      ZAGREB,
    );
    const moved = setTaskDate(timed, { year: 2026, month: 10, day: 26 }, ZAGREB);
    // 26 October is CET, UTC+1.
    expect(moved.dueMs).toBe(Date.UTC(2026, 9, 26, 14, 30));
  });

  it('moves a date-only due to that date’s own midnight', () => {
    const dated = setTaskDue(newTaskDraft(), true, AUCKLAND, now);
    const moved = setTaskDate(dated, { year: 2027, month: 4, day: 5 }, AUCKLAND);
    // Auckland leaves NZDT on 4 April 2027, so 5 April is UTC+12.
    expect(moved.dueMs).toBe(Date.UTC(2027, 3, 4, 12));
  });
});

describe('how a due reads', () => {
  const tuesday = zagrebMidnight(2026, 10, 6, 2);

  it('says the date, and the time when there is one', () => {
    const dated = task({ id: 'a', dueMs: tuesday, allDay: true });
    const timed = task({ id: 'b', dueMs: tuesday + 15 * HOUR });
    expect(taskDueLabel(dated, ZAGREB, 'en-GB')).toBe('Tue 6 Oct');
    expect(taskDueLabel(timed, ZAGREB, 'en-GB')).toBe('Tue 6 Oct · 15:00');
  });

  it('says nothing for a task with no due', () => {
    expect(taskDueLabel(task({ id: 'a' }), ZAGREB, 'en-GB')).toBe('');
  });
});

describe('how an event’s task reads', () => {
  const tuesday = zagrebMidnight(2026, 10, 6, 2);

  it('says the event and when it starts, leaving the date to the head above', () => {
    const timed = task({ id: 'a', dueMs: tuesday + 14 * HOUR });
    const dated = task({ id: 'b', dueMs: tuesday, allDay: true });
    expect(eventTaskLabel('Chemistry lab', timed, ZAGREB, 'en-GB')).toBe(
      'Chemistry lab · Tue 14:00',
    );
    expect(eventTaskLabel('Sports day', dated, ZAGREB, 'en-GB')).toBe('Sports day · Tue');
  });
});
