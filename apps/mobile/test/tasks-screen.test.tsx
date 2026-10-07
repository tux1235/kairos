// @vitest-environment jsdom
/**
 * Tasks on the calendar surface (#467, FR-14), screen by screen.
 *
 * `packages/ui` proves the views draw a task they are handed. What lives only here is the wiring:
 * a task made on the Tasks tab is on the board's days, ticking it is kept, the board's Done tasks
 * setting hides it, and all of it is on the device with nothing waiting on a network (NFR-2) —
 * the issue's own manual check, as far as jsdom can carry it.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CalendarScreen from '../app/(app)/index';
import TasksScreen from '../app/(app)/tasks';
import { TASKS_KEY } from '../src/local-tasks';
import { renderScreen, renderScreenReady } from './screen';

/** 11:00 on Saturday 3 October 2026 in Europe/Zagreb, the harness's home zone. */
const NOW = Date.parse('2026-10-03T09:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await AsyncStorage.clear();
});

async function seed(tasks: object[]) {
  await AsyncStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
}

/** Local Zagreb midnight, Sunday 4 October 2026 (CEST): tomorrow. */
const TOMORROW = Date.UTC(2026, 9, 3, 22);

describe('the Tasks tab', () => {
  it('says how to start when there are no tasks', async () => {
    renderScreen(<TasksScreen />);

    expect(await screen.findByText('Nothing to do yet.')).toBeTruthy();
  });

  it('adds a task due tomorrow through the sheet, and keeps it on the device', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    // Awaited: under a loaded run the sheet can mount a tick after the press.
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Lab report' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Due' }));
    // The date wheel opens on today; tomorrow is the next row down. Matched loosely: the wheel's
    // digits are the machine's locale's (`4`, `04`, `4.`).
    fireEvent.click(screen.getByRole('button', { name: /^Due date day, 0?4\.?$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: /^Lab report, / })).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as { dueMs: number }[];
    expect(stored).toMatchObject([{ title: 'Lab report', dueMs: TOMORROW, allDay: true }]);
  });

  it('groups by Overdue, Today, a date and No date, and keeps done ones under Done', async () => {
    await seed([
      { id: 'a', title: 'Late essay', dueMs: TOMORROW - 3 * 86_400_000, allDay: true, done: false },
      { id: 'b', title: 'Call home', dueMs: NOW + 3_600_000, allDay: false, done: false },
      { id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false },
      { id: 'd', title: 'Buy chalk', dueMs: null, allDay: false, done: false },
      { id: 'e', title: 'Old one', dueMs: null, allDay: false, done: true },
    ]);
    renderScreen(<TasksScreen />);
    await screen.findByText('Late essay');

    // A date head is the machine's locale's, so only its day is asserted.
    const heads = screen.getAllByRole('heading').map((head) => head.textContent);
    expect(heads).toEqual([
      'Tasks4 open',
      'Overdue1',
      'Today1',
      expect.stringMatching(/4/),
      'No date1',
    ]);
    // Done is collapsed until asked for.
    expect(screen.queryByText('Old one')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done, 1' }));
    expect(screen.getByText('Old one')).toBeTruthy();
  });

  it('ticks a task done from its checkbox and moves it under Done', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false }]);
    renderScreen(<TasksScreen />);

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Lab report' }));

    expect(await screen.findByRole('button', { name: 'Done, 1' })).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as { done: boolean }[];
    expect(stored[0]?.done).toBe(true);
  });
});

describe('clearing the Done group (#535)', () => {
  const tasks = [
    { id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false },
    { id: 'd', title: 'Old one', dueMs: null, allDay: false, done: true },
    { id: 'e', title: 'Older one', dueMs: TOMORROW, allDay: true, done: true },
  ];

  it('asks first, and Cancel keeps every done task', async () => {
    await seed(tasks);
    renderScreen(<TasksScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Clear done tasks' }));
    expect(screen.getByRole('button', { name: 'Delete 2 tasks' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Done, 2' })).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as unknown[];
    expect(stored).toHaveLength(3);
  });

  it('deletes every done task once confirmed, keeps the open ones, and says how many went', async () => {
    await seed(tasks);
    renderScreen(<TasksScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Clear done tasks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete 2 tasks' }));

    expect(await screen.findByText('Deleted 2 done tasks.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Done, / })).toBeNull();
    expect(screen.getByText('Lab report')).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as { id: string }[];
    expect(stored.map((task) => task.id)).toEqual(['c']);
  });
});

describe('tasks on the board', () => {
  it('draws a task due tomorrow in the week’s band, and opens its sheet from the chip', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false }]);
    await renderScreenReady(<CalendarScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Lab report, task' }));

    expect(screen.getByText('Edit task')).toBeTruthy();
    expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Lab report');
  });

  it('hides done tasks from the board when the layers sheet says so', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: true }]);
    await renderScreenReady(<CalendarScreen />);
    expect(await screen.findByRole('button', { name: 'Lab report, task, done' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(
      within(screen.getByRole('tablist', { name: 'Done tasks' })).getByRole('tab', {
        name: 'Hide',
      }),
    );

    expect(screen.queryByRole('button', { name: /Lab report/ })).toBeNull();
  });
});
