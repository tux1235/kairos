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
import { GROUPS_KEY, TASKS_KEY } from '../src/local-tasks';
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
    // Due sets today and opens nothing (#590); the Date row opens the wheel, and tomorrow is the
    // next row down. Matched loosely: the wheel's digits are the machine's locale's (`4`, `04`, `4.`).
    fireEvent.click(screen.getByRole('button', { name: /^Due date, / }));
    fireEvent.click(screen.getByRole('button', { name: /^Due date day, 0?4\.?$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: /^Lab report, / })).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as { dueMs: number }[];
    expect(stored).toMatchObject([{ title: 'Lab report', dueMs: TOMORROW, allDay: true }]);
  });

  it('writes notes on a task and keeps them, line breaks and all (#762)', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Get groceries' } });
    fireEvent.click(screen.getByRole('button', { name: 'Notes, None' }));
    fireEvent.change(within(screen.getByTestId('sheet-plane')).getByLabelText('Notes'), {
      target: { value: 'milk\neggs\nbread' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByRole('button', { name: /^Get groceries, .*has notes$/ }),
    ).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as unknown[];
    expect(stored).toMatchObject([{ title: 'Get groceries', notes: 'milk\neggs\nbread' }]);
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

  it('moves a task into Today when midnight passes with the tab open (#666)', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false }]);
    // 23:59:59.9 in Zagreb: the minute tick re-arms every 100ms until the faked clock moves.
    vi.setSystemTime(Date.parse('2026-10-03T21:59:59.900Z'));
    renderScreen(<TasksScreen />);
    await screen.findByText('Lab report');
    expect(screen.queryByRole('heading', { name: 'Today1' })).toBeNull();

    vi.setSystemTime(Date.parse('2026-10-03T22:00:00.200Z'));

    expect(await screen.findByRole('heading', { name: 'Today1' })).toBeTruthy();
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
  it('counts a task due tomorrow in the week’s band, and opens it from the day’s tasks (#631)', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false }]);
    await renderScreenReady(<CalendarScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /, 1 task$/ }));
    expect(screen.getByText(/^Tasks · /)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lab report' }));

    expect(screen.getByText('Edit task')).toBeTruthy();
    expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Lab report');
  });

  it('ticks a task from the day’s tasks, and keeps the sheet open (#631)', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false }]);
    await renderScreenReady(<CalendarScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /, 1 task$/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lab report' }));

    expect(await screen.findByRole('button', { name: /, 1 task, 1 done$/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Lab report' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('starts a new task due on the day from the day’s tasks (#631)', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: false }]);
    await renderScreenReady(<CalendarScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /, 1 task$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Buy flasks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: /, 2 tasks$/ })).toBeTruthy();
    const stored = JSON.parse((await AsyncStorage.getItem(TASKS_KEY))!) as object[];
    expect(stored).toContainEqual(
      expect.objectContaining({ title: 'Buy flasks', dueMs: TOMORROW, allDay: true }),
    );
  });

  it('hides done tasks from the board when the layers sheet says so', async () => {
    await seed([{ id: 'c', title: 'Lab report', dueMs: TOMORROW, allDay: true, done: true }]);
    await renderScreenReady(<CalendarScreen />);
    expect(await screen.findByRole('button', { name: /, 1 task, 1 done$/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(
      within(screen.getByRole('tablist', { name: 'Done tasks' })).getByRole('tab', {
        name: 'Hide',
      }),
    );

    expect(screen.queryByRole('button', { name: /1 task/ })).toBeNull();
  });
});

describe('task groups (#537, ADR-028)', () => {
  const work = { id: 'g-work', name: 'Work', position: 0 };

  async function seedGroups(groups: object[]) {
    await AsyncStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  }

  async function stored<T>(key: string): Promise<T> {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as T;
  }

  it('makes a group from the task sheet, and lists the task under it first', async () => {
    await seed([{ id: 'c', title: 'Pay rent', dueMs: TOMORROW, allDay: true, done: false }]);
    renderScreen(<TasksScreen />);
    await screen.findByText('Pay rent');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Lab report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Group, None' }));
    const field = screen.getByLabelText('Make a group');
    fireEvent.change(field, { target: { value: ' Work ' } });
    fireEvent.blur(field);
    expect(screen.getByRole('radio', { name: 'Group, Work' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('button', { name: 'Edit group Work' });
    const heads = screen.getAllByRole('heading').map((head) => head.textContent);
    expect(heads.slice(0, 3)).toEqual(['Tasks2 open', 'Work1', expect.stringMatching(/4/)]);
    const groups = await stored<{ id: string; name: string }[]>(GROUPS_KEY);
    expect(groups).toMatchObject([{ name: 'Work', position: 0 }]);
    const tasks = await stored<{ title: string; groupId?: string }[]>(TASKS_KEY);
    expect(tasks.find((it) => it.title === 'Lab report')?.groupId).toBe(groups[0]!.id);
  });

  it('makes no group when the sheet is cancelled', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Lab report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Group, None' }));
    const field = screen.getByLabelText('Make a group');
    fireEvent.change(field, { target: { value: 'Work' } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await stored<unknown[]>(GROUPS_KEY)).toEqual([]);
  });

  // #591: the owner found making a group easily lost. A typed name is made with `Make`, and kept
  // when Save is pressed straight from the field, before it was ever left.
  it('makes a typed group with Make', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Lab report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Group, None' }));
    fireEvent.change(screen.getByLabelText('Make a group'), { target: { value: 'Work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make' }));

    expect(screen.getByRole('radio', { name: 'Group, Work' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('keeps a typed group when Save is pressed straight from the field', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Lab report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Group, None' }));
    fireEvent.change(screen.getByLabelText('Make a group'), { target: { value: 'Work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: 'Edit group Work' })).toBeTruthy();
    expect(await stored<unknown[]>(GROUPS_KEY)).toMatchObject([{ name: 'Work' }]);
  });

  it('sets the masthead’s actions as one pair above the name when they crowd it (#627)', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    // Its words alone: a plus here beside the New task button's read as two pluses.
    const group = screen.getByRole('button', { name: 'New group' });
    expect(group.textContent).toBe('New group');
    expect(group.querySelector('svg')).toBeNull();
    // Unmeasured, the controls sit on the row above the name, so the name is never squeezed
    // into `Task-s` beside them.
    const name = screen.getByRole('heading', { name: /^Tasks/ });
    const newTask = screen.getByRole('button', { name: 'New task' });
    expect(newTask.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group.parentElement).toBe(newTask.parentElement);
  });

  it('makes a group from the Tasks tab, with nothing in it yet', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    const make = () => screen.getByRole('button', { name: 'Make' });
    expect(make().getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Exams ' } });
    fireEvent.click(make());

    expect(await screen.findByRole('button', { name: 'Edit group Exams' })).toBeTruthy();
    expect(await stored<unknown[]>(GROUPS_KEY)).toMatchObject([{ name: 'Exams', position: 0 }]);
  });

  it('keeps a typed name when the sheet closes without making it (#649)', async () => {
    renderScreen(<TasksScreen />);
    await screen.findByText('Nothing to do yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Exams' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await vi.waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Exams');
    fireEvent.click(screen.getByRole('button', { name: 'Make' }));
    await screen.findByRole('button', { name: 'Edit group Exams' });

    // Made, it is gone: the next new group starts empty.
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('');
  });

  it('makes no second group with a name one already has', async () => {
    await seedGroups([work]);
    renderScreen(<TasksScreen />);
    await screen.findByRole('button', { name: 'Edit group Work' });

    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make' }));

    expect(await stored<unknown[]>(GROUPS_KEY)).toHaveLength(1);
  });

  it('keeps a group with nothing open, saying so', async () => {
    await seedGroups([work]);
    await seed([
      { id: 'd', title: 'Filed', dueMs: null, allDay: false, done: true, groupId: 'g-work' },
    ]);
    renderScreen(<TasksScreen />);

    expect(await screen.findByRole('button', { name: 'Edit group Work' })).toBeTruthy();
    expect(screen.getByText('Nothing open.')).toBeTruthy();
  });

  it('renames a group from Edit', async () => {
    await seedGroups([work]);
    await seed([
      { id: 'c', title: 'Lab report', dueMs: null, allDay: false, done: false, groupId: 'g-work' },
    ]);
    renderScreen(<TasksScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit group Work' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Studio ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: 'Edit group Studio' })).toBeTruthy();
    expect(await stored<unknown[]>(GROUPS_KEY)).toEqual([{ ...work, name: 'Studio' }]);
  });

  it('says only that an empty group went, not that its tasks are still here (#650)', async () => {
    await seedGroups([work]);
    renderScreen(<TasksScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit group Work' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Work' }));

    expect(await screen.findByText('Deleted Work.')).toBeTruthy();
    expect(screen.queryByText(/still here/)).toBeNull();
  });

  it('deletes a group once asked, and its tasks go back under their dates', async () => {
    await seedGroups([work]);
    await seed([
      {
        id: 'c',
        title: 'Lab report',
        dueMs: TOMORROW,
        allDay: true,
        done: false,
        groupId: 'g-work',
      },
      { id: 'd', title: 'Email Ana', dueMs: null, allDay: false, done: false, groupId: 'g-work' },
    ]);
    renderScreen(<TasksScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit group Work' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Its 2 tasks stay in Tasks, under their dates.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Work' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Edit group Work' })).toBeNull(),
    );
    const heads = screen.getAllByRole('heading').map((head) => head.textContent);
    expect(heads).toEqual(['Tasks2 open', expect.stringMatching(/4/), 'No date1']);
    expect(screen.getByText('Deleted Work. Its tasks are still here.')).toBeTruthy();
    expect(await stored<unknown[]>(GROUPS_KEY)).toEqual([]);
    const tasks = await stored<{ groupId?: string }[]>(TASKS_KEY);
    expect(tasks.every((it) => it.groupId === undefined)).toBe(true);
  });
});
