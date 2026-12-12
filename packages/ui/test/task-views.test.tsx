// @vitest-environment jsdom
/**
 * Tasks on the board's views and on their own sheet (#467, FR-14).
 *
 * `tasks.test.ts` proves which day a task lands on. What is these views' own: a task is told
 * from an event by its square rather than by colour (NFR-6), done is said in words as well as
 * drawn, a chip on the board opens the sheet and never ticks in place, a row's checkbox is a target
 * of its own, and the sheet sets a due through the editor's rows.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { AgendaView } from '../src/calendar/AgendaView';
import { MonthView, shownInCell } from '../src/calendar/MonthView';
import { TaskRow } from '../src/calendar/TaskRow';
import { TaskSheet } from '../src/calendar/TaskSheet';
import { TimeGridView, bandTaskReading } from '../src/calendar/TimeGridView';
import { DayTasksSheet } from '../src/calendar/DayTasksSheet';
import { DisplaySheet } from '../src/calendar/DisplaySheet';
import { buildAgenda } from '../src/calendar/agenda';
import { buildMonthGrid } from '../src/calendar/month-grid';
import { buildTimeGrid } from '../src/calendar/time-grid';
import { newTaskDraft, taskDueDate } from '../src/calendar/tasks';
import { WHEEL_ITEM_HEIGHT } from '../src/components/wheel-geometry';
import type { GridTask, TaskDraft } from '../src/calendar/tasks';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Local Zagreb midnight, Tuesday 6 October 2026 (CEST). */
const OCT_6 = Date.UTC(2026, 9, 5, 22);

function task(overrides: Partial<GridTask> & { id: string }): GridTask {
  return { title: 'Lab report', dueMs: OCT_6, allDay: true, done: false, ...overrides };
}

describe('a task on the board', () => {
  function board(tasks: GridTask[], onSelectTask = vi.fn()) {
    const grid = buildTimeGrid({ start: '2026-10-05', dayCount: 7, timeZone: ZAGREB, tasks });
    renderBoard(<TimeGridView grid={grid} locale="en-GB" onSelectTask={onSelectTask} />);
    return onSelectTask;
  }

  it('draws a timed task in the grid at its due time, and says the time (#531)', () => {
    board([task({ id: 'a', title: 'Hand in', dueMs: OCT_6 + 15 * HOUR, allDay: false })]);

    const chip = screen.getByRole('button', { name: 'Hand in, task, 15:00' });
    expect(screen.getByTestId('time-grid-body').contains(chip)).toBe(true);
    // Centred on 15:00: 15 hours of 43dp, less half the 18dp mark.
    const mark = screen.getByTestId('grid-task');
    expect(parseFloat(mark.style.top)).toBeCloseTo(15 * 43 - 9);
  });

  it('shrinks to its square at the block’s end when it lands on an event, still named (#531)', () => {
    const at = OCT_6 + 18 * HOUR;
    const grid = buildTimeGrid({
      start: '2026-10-06',
      dayCount: 1,
      timeZone: ZAGREB,
      events: [
        {
          id: 'e',
          title: 'Study group',
          startMs: at,
          endMs: at + HOUR,
          allDay: false,
          colour: '#3B82F6',
        },
      ],
      tasks: [task({ id: 'a', title: 'Hand in', dueMs: at, allDay: false })],
    });
    renderBoard(<TimeGridView grid={grid} locale="en-GB" onSelectTask={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Hand in, task, 18:00' })).toBeTruthy();
    expect(screen.queryByText('Hand in')).toBeNull();
    expect(screen.getByTestId('grid-task').style.right).toBe('0px');
  });

  it('counts date-only tasks above the grid, one line a day, even one (#631)', () => {
    board([
      task({ id: 'a', title: 'Alpha' }),
      task({ id: 'b', title: 'Beta', dueMs: OCT_6 + 24 * HOUR }),
      task({ id: 'c', title: 'Gamma', dueMs: OCT_6 + 24 * HOUR, done: true }),
      task({ id: 'd', title: 'Delta', dueMs: OCT_6 + 24 * HOUR }),
    ]);

    const band = screen.getByRole('button', { name: 'Tue 6 Oct, 1 task' }).parentElement!;
    expect(band.textContent).toContain('1 task');
    expect(screen.getByRole('button', { name: 'Wed 7 Oct, 3 tasks, 1 done' }).textContent).toBe(
      '3 tasks',
    );
    // No title in the band, and none on the grid: the day's sheet is where they are read.
    expect(screen.queryByText('Alpha')).toBeNull();
    expect(screen.queryByRole('button', { name: /more tasks|Fewer tasks/ })).toBeNull();
  });

  it('counts a day’s timed tasks too, and still draws them on the grid (#672)', () => {
    board([
      task({ id: 'a', title: 'Alpha' }),
      task({ id: 'b', title: 'Beta' }),
      task({ id: 'c', title: 'Hand in', dueMs: OCT_6 + 15 * HOUR, allDay: false }),
    ]);

    expect(screen.getByRole('button', { name: 'Tue 6 Oct, 3 tasks' }).textContent).toBe('3 tasks');
    expect(screen.getByRole('button', { name: 'Hand in, task, 15:00' })).toBeTruthy();
  });

  it('opens the band for a day whose only task has a time (#672)', () => {
    board([task({ id: 'a', title: 'Hand in', dueMs: OCT_6 + 15 * HOUR, allDay: false })]);

    expect(screen.getByRole('button', { name: 'Tue 6 Oct, 1 task' })).toBeTruthy();
  });

  it('ticks the day’s square only when its timed tasks are done as well (#672)', () => {
    board([
      task({ id: 'a', done: true }),
      task({ id: 'b', title: 'Hand in', dueMs: OCT_6 + 15 * HOUR, allDay: false }),
    ]);

    expect(screen.getByRole('button', { name: 'Tue 6 Oct, 2 tasks, 1 done' })).toBeTruthy();
  });

  it('opens the day’s tasks when the count is pressed (#631)', () => {
    const grid = buildTimeGrid({
      start: '2026-10-05',
      dayCount: 7,
      timeZone: ZAGREB,
      tasks: [task({ id: 'a' })],
    });
    const open = vi.fn();
    renderBoard(<TimeGridView grid={grid} locale="en-GB" onSelectDayTasks={open} />);

    fireEvent.click(screen.getByRole('button', { name: 'Tue 6 Oct, 1 task' }));

    expect(open).toHaveBeenCalledWith(expect.objectContaining({ key: '2026-10-06' }));
  });

  it('opens the task sheet when a timed chip is pressed, and never ticks in place', () => {
    const open = board([task({ id: 'a', dueMs: OCT_6 + 15 * HOUR, allDay: false })]);

    fireEvent.click(screen.getByRole('button', { name: 'Lab report, task, 15:00' }));

    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('says a done task is done', () => {
    board([task({ id: 'a', dueMs: OCT_6 + 15 * HOUR, allDay: false, done: true })]);

    expect(screen.getByRole('button', { name: 'Lab report, task, 15:00, done' })).toBeTruthy();
  });
});

describe('the count in the band (#631)', () => {
  it('reads in words where the column has room, and the number alone where it has not', () => {
    expect(bandTaskReading(3, 117, 1)).toBe('3 tasks');
    expect(bandTaskReading(1, 117, 1)).toBe('1 task');
    expect(bandTaskReading(3, 50, 1)).toBe('3');
    // Words at 125% Text Size need a wider column.
    expect(bandTaskReading(3, 66, 1)).toBe('3 tasks');
    expect(bandTaskReading(3, 66, 1.25)).toBe('3');
    // A column not yet measured reads in words, as a block's range does.
    expect(bandTaskReading(3, 0, 1)).toBe('3 tasks');
  });
});

describe('a day’s tasks (#631)', () => {
  function sheet(tasks: GridTask[]) {
    const props = { onToggle: vi.fn(), onSelect: vi.fn(), onNew: vi.fn(), onDismiss: vi.fn() };
    renderBoard(
      <DayTasksSheet dayMs={OCT_6} tasks={tasks} timeZone={ZAGREB} locale="en-GB" {...props} />,
    );
    return props;
  }

  it('is named for its day and lists open tasks before done ones', () => {
    sheet([
      task({ id: 'a', title: 'Already done', done: true }),
      task({ id: 'b', title: 'Still to do' }),
    ]);

    expect(screen.getByText('Tasks · Tue 6 Oct')).toBeTruthy();
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Still to do')).toBeLessThan(text.indexOf('Already done'));
  });

  it('says a timed task’s time on its row (#672)', () => {
    sheet([task({ id: 'a', title: 'Hand in', dueMs: OCT_6 + 15 * HOUR, allDay: false })]);

    expect(screen.getByText('15:00')).toBeTruthy();
  });

  it('ticks from the checkbox, opens from the row, and starts a new task on the day', () => {
    const props = sheet([task({ id: 'b', title: 'Still to do' })]);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Still to do' }));
    expect(props.onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));

    fireEvent.click(screen.getByRole('button', { name: 'Still to do' }));
    expect(props.onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    expect(props.onNew).toHaveBeenCalled();
  });

  it('says so when the day has nothing left on it', () => {
    sheet([]);

    expect(screen.getByText('Nothing due this day.')).toBeTruthy();
  });
});

describe('a task in a month cell', () => {
  function month(tasks: GridTask[], events = 0, density: 'compact' | 'full' = 'compact') {
    const grid = buildMonthGrid({
      year: 2026,
      month: 10,
      timeZone: ZAGREB,
      tasks,
      events: Array.from({ length: events }, (_, index) => ({
        id: `e${index}`,
        title: `Event ${index}`,
        startMs: OCT_6 + (9 + index) * HOUR,
        endMs: OCT_6 + (10 + index) * HOUR,
        allDay: false,
        colour: '#3B82F6',
      })),
    });
    const { container } = renderBoard(
      <MonthView
        grid={grid}
        todayKey="2026-10-08"
        density={density}
        locale="en-GB"
        onSelectDay={vi.fn()}
      />,
    );
    return container;
  }

  it('counts towards the cell’s name, and marks the cell with the comp’s square', () => {
    const container = month([task({ id: 'a' }), task({ id: 'b', title: 'Pack' })], 3);

    const cell = screen.getByRole('button', { name: /^Tuesday 6 October, 3 events, 2 tasks/ });
    expect(cell.querySelectorAll('[data-testid="cell-task"]')).toHaveLength(1);
    // A compact cell prints dots, not titles.
    expect(screen.queryByText('Lab report')).toBeNull();
    void container;
  });

  it('marks a day only while something on it is still to do', () => {
    month([task({ id: 'a', done: true })]);

    const cell = screen.getByRole('button', { name: /^Tuesday 6 October/ });
    expect(cell.querySelectorAll('[data-testid="cell-task"]')).toHaveLength(0);
  });

  it('cuts the square in red, and says overdue, when it was due before today', () => {
    month([task({ id: 'a' })]);

    const cell = screen.getByRole('button', { name: /^Tuesday 6 October, .*overdue$/ });
    const mark = cell.querySelector('[data-testid="cell-task"]') as HTMLElement;
    expect(getComputedStyle(mark).borderTopColor).toBe(rgb(day.danger));
  });

  it('lists open tasks before done ones at full density, after the day’s event', () => {
    month(
      [
        task({ id: 'a', title: 'Already done', done: true }),
        task({ id: 'b', title: 'Still to do' }),
      ],
      1,
      'full',
    );

    const text = screen.getByRole('button', { name: /^Tuesday 6 October/ }).textContent ?? '';
    expect(text.indexOf('Event 0')).toBeLessThan(text.indexOf('Still to do'));
    expect(text.indexOf('Still to do')).toBeLessThan(text.indexOf('Already done'));
  });

  it('is a mark or a line in the cell, never a target of its own', () => {
    month([task({ id: 'a' })]);

    expect(screen.queryByRole('button', { name: /Lab report/ })).toBeNull();
  });
});

describe('a task in the agenda', () => {
  function agenda(tasks: GridTask[]) {
    const onToggleTask = vi.fn();
    const onSelectTask = vi.fn();
    const days = buildAgenda({ from: '2026-10-01', dayCount: 31, timeZone: ZAGREB, tasks });
    renderBoard(
      <AgendaView
        days={days}
        timeZone={ZAGREB}
        locale="en-GB"
        onSelect={vi.fn()}
        onSelectTask={onSelectTask}
        onToggleTask={onToggleTask}
      />,
    );
    return { onToggleTask, onSelectTask };
  }

  it('draws a day with only a task on it', () => {
    agenda([task({ id: 'a' })]);

    expect(screen.getByRole('heading', { name: /^Tue 6 Oct/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Lab report' })).toBeTruthy();
  });

  it('ticks from the checkbox and opens from the rest of the row', () => {
    const { onToggleTask, onSelectTask } = agenda([task({ id: 'a' })]);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Lab report' }));
    expect(onToggleTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    expect(onSelectTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Lab report' }));
    expect(onSelectTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });
});

describe('a task row', () => {
  it('says done three ways: the tick, the struck title, and the word', () => {
    renderBoard(
      <TaskRow
        task={task({ id: 'a', done: true })}
        detail="Tue 6 Oct"
        onToggle={vi.fn()}
        onPress={vi.fn()}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Lab report' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    // jsdom reports the longhand through the shorthand.
    expect(getComputedStyle(screen.getByText('Lab report')).textDecoration).toBe('line-through');
    expect(screen.getByRole('button', { name: 'Lab report, Tue 6 Oct, done' })).toBeTruthy();
  });

  it('marks a task with notes at the end of its line, and says so (#762)', () => {
    renderBoard(
      <>
        <TaskRow
          task={task({ id: 'a', title: 'Get groceries', notes: 'milk\neggs' })}
          detail="Tue 6 Oct"
          onToggle={vi.fn()}
          onPress={vi.fn()}
        />
        <TaskRow
          task={task({ id: 'b', title: 'Call the dentist', notes: 'Ask about Friday' })}
          onToggle={vi.fn()}
          onPress={vi.fn()}
        />
        <TaskRow task={task({ id: 'c' })} detail="Tue 6 Oct" onToggle={vi.fn()} onPress={vi.fn()} />
      </>,
    );

    expect(
      screen.getByRole('button', { name: 'Get groceries, Tue 6 Oct, has notes' }),
    ).toBeTruthy();
    expect(screen.getByText('Tue 6 Oct ·')).toBeTruthy();
    // No date: the mark alone on the line.
    expect(screen.getByRole('button', { name: 'Call the dentist, has notes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lab report, Tue 6 Oct' })).toBeTruthy();
  });
});

describe('the task sheet', () => {
  /** The sheet over a draft it owns, the way the screens hold one. */
  function sheet(initial: TaskDraft, extra: Record<string, unknown> = {}) {
    let draft = initial;
    const onSave = vi.fn();
    function Held() {
      const [held, setHeld] = useState(initial);
      return (
        <TaskSheet
          draft={held}
          onChange={(next) => {
            draft = next;
            setHeld(next);
          }}
          onSave={onSave}
          onDismiss={vi.fn()}
          timeZone={ZAGREB}
          locale="en-GB"
          {...extra}
        />
      );
    }
    renderBoard(<Held />);
    return { onSave, current: () => draft };
  }

  it('writes notes on their pop-up, line breaks kept, and Done keeps them (#762)', () => {
    const { current, onSave } = sheet({ ...newTaskDraft(), title: 'Get groceries' });

    fireEvent.click(screen.getByRole('button', { name: 'Notes, None' }));
    const plane = screen.getByTestId('sheet-plane');
    fireEvent.change(within(plane).getByLabelText('Notes'), {
      target: { value: 'milk\neggs\nbread' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(current().notes).toBe('milk\neggs\nbread');
    expect(screen.getByRole('button', { name: 'Notes, milk\neggs\nbread' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ notes: 'milk\neggs\nbread' }));
  });

  it('reads Add notes for a task with none, or with only spaces', () => {
    sheet({ ...newTaskDraft(), title: 'Get groceries', notes: ' \n ' });
    expect(screen.getByRole('button', { name: 'Notes, None' })).toBeTruthy();
    expect(screen.getByText('Add notes')).toBeTruthy();
  });

  it('holds Save back until there is a title', () => {
    const { onSave } = sheet(newTaskDraft());

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Lab report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalled();
  });

  it('offers the date and the Time switch once Due is on, with no wheel over them (#590)', () => {
    const { current } = sheet({ ...newTaskDraft(), title: 'Lab report' });

    expect(screen.queryByText('Time')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Due' }));

    // The docked date wheel covered the Time switch on a phone, so nobody found the time.
    expect(current().allDay).toBe(true);
    expect(screen.getByRole('switch', { name: 'Time' })).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /^Due date day/ })).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /^Due date, / }));
    expect(screen.getAllByRole('button', { name: /^Due date day/ }).length).toBeGreaterThan(0);
  });

  it('sets a time once Time is on, reading 09:00', () => {
    const { current } = sheet({ ...task({ id: 'a' }), id: 'a' });

    fireEvent.click(screen.getByRole('switch', { name: 'Time' }));

    expect(current().allDay).toBe(false);
    // The time pops up to be set (#657); its reading is there once it closes.
    expect(screen.getByTestId('sheet-plane').textContent).toContain('Due time');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Due time, 09:00' })).toBeTruthy();
  });

  it('saves the day in the band, straight from the open pop-up mid-spin (#782)', () => {
    const { onSave } = sheet({ ...task({ id: 'a' }), id: 'a' });
    fireEvent.click(screen.getByRole('button', { name: /^Due date, / }));

    // The day column, flicked to the 20th and still coasting: no settle has come.
    const list = screen.getByRole('button', { name: 'Due date day, 1' }).parentElement!
      .parentElement!.parentElement!;
    list.scrollTop = 19 * WHEEL_ITEM_HEIGHT;
    fireEvent.scroll(list);
    // The reading behind the pop-up (hidden from a reader while it is open) has already moved.
    expect(
      screen.getByRole('button', { name: /^Due date, .*20 October/, hidden: true }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }));
    expect(taskDueDate(onSave.mock.calls[0]?.[0], ZAGREB)).toEqual({
      year: 2026,
      month: 10,
      day: 20,
    });
  });

  it('offers Delete only on a task that exists', () => {
    sheet({ ...newTaskDraft(), title: 'New one' }, { onDelete: vi.fn() });
    expect(screen.getByText('New task')).toBeTruthy();
    cleanup();

    const onDelete = vi.fn();
    sheet({ ...task({ id: 'a' }), id: 'a' }, { onDelete });
    expect(screen.getByText('Edit task')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalled();
  });
});

describe('the view panel’s done-tasks setting', () => {
  it('is offered for the whole board, and reports a change', () => {
    const onDoneTasksChange = vi.fn();
    renderBoard(
      <DisplaySheet
        visible
        overlays={[]}
        onToggleOverlay={vi.fn()}
        freeTime={false}
        onFreeTimeChange={vi.fn()}
        density="compact"
        onDensityChange={vi.fn()}
        doneTasks="show"
        onDoneTasksChange={onDoneTasksChange}
        onDismiss={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Hide' }));

    expect(onDoneTasksChange).toHaveBeenCalledWith('hide');
  });
});

describe('how many lines a compact month cell draws', () => {
  it('draws everything that fits, up to the cap', () => {
    expect(shownInCell(3, 3, 4)).toBe(3);
    expect(shownInCell(3, 3, 3)).toBe(3);
  });

  it('keeps a line for +N more when there is more than fits', () => {
    // A desktop cell: three items and the count under them.
    expect(shownInCell(5, 3, 6)).toBe(3);
    // A phone cell with room for three lines: two items and the count, never a clipped count.
    expect(shownInCell(4, 3, 3)).toBe(2);
    expect(shownInCell(4, 3, 1)).toBe(0);
  });
});
