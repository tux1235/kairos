/**
 * Task groups on the Tasks tab (#537, ADR-028): which tasks a group lists, the order groups take,
 * and the task sheet's Group choice.
 */
import { describe, expect, it } from 'vitest';
import {
  groupNamed,
  groupTasks,
  newTaskDraft,
  nextGroupPosition,
  orderGroups,
  setTaskGroup,
  taskGroupDeleteNote,
} from '../src';
import type { GridTask, NamedTaskGroup } from '../src';

const ZONE = 'Europe/Zagreb';
const TODAY = '2026-10-08';
/** Zagreb midnight, 8 October 2026 (CEST). */
const MIDNIGHT = Date.UTC(2026, 9, 7, 22);
const DAY = 86_400_000;

function task(id: string, overrides: Partial<GridTask> = {}): GridTask {
  return { id, title: id, dueMs: null, allDay: false, done: false, ...overrides };
}

const work: NamedTaskGroup = { id: 'g-work', name: 'Work', position: 0 };
const home: NamedTaskGroup = { id: 'g-home', name: 'Home', position: 1 };

describe('groupTasks with named groups', () => {
  it('lists a grouped task in its group alone, groups first and in their order', () => {
    const tasks = [
      task('report', { groupId: 'g-work', dueMs: MIDNIGHT + DAY, allDay: true }),
      task('shelf', { groupId: 'g-home' }),
      task('rent', { dueMs: MIDNIGHT, allDay: true }),
    ];
    const grouped = groupTasks(tasks, TODAY, ZONE, [home, work]);

    expect(
      grouped.named.map(({ group, tasks: members }) => [group.name, members.map((t) => t.id)]),
    ).toEqual([
      ['Work', ['report']],
      ['Home', ['shelf']],
    ]);
    expect(grouped.open).toEqual([{ key: 'today', tasks: [tasks[2]] }]);
  });

  it('keeps an overdue grouped task in its group, in due order', () => {
    const late = task('late', { groupId: 'g-work', dueMs: MIDNIGHT - 2 * DAY, allDay: true });
    const later = task('later', { groupId: 'g-work', dueMs: MIDNIGHT + 3 * DAY, allDay: true });
    const grouped = groupTasks([later, late], TODAY, ZONE, [work]);

    expect(grouped.named[0]?.tasks).toEqual([late, later]);
    expect(grouped.open).toEqual([]);
  });

  it('keeps a group with nothing open, so it can still be renamed or deleted', () => {
    const done = task('filed', { groupId: 'g-work', done: true });
    const grouped = groupTasks([done], TODAY, ZONE, [work]);

    expect(grouped.named).toEqual([{ group: work, tasks: [] }]);
    expect(grouped.done).toEqual([done]);
  });

  it('files a task whose group is not here under its date', () => {
    const orphan = task('orphan', { groupId: 'g-gone' });
    const grouped = groupTasks([orphan], TODAY, ZONE, [work]);

    expect(grouped.open).toEqual([{ key: 'none', tasks: [orphan] }]);
  });

  it('is the date groups alone when there are no groups', () => {
    const grouped = groupTasks([task('a')], TODAY, ZONE);

    expect(grouped.named).toEqual([]);
    expect(grouped.open).toHaveLength(1);
  });
});

describe('the order of groups', () => {
  it('goes by position, then name', () => {
    const a = { id: '1', name: 'Zeta', position: 0 };
    const b = { id: '2', name: 'Alpha', position: 1 };
    const c = { id: '3', name: 'Beta', position: 1 };
    expect(orderGroups([b, c, a])).toEqual([a, b, c]);
  });

  it('puts a new group last', () => {
    expect(nextGroupPosition([])).toBe(0);
    expect(nextGroupPosition([work, { ...home, position: 4 }])).toBe(5);
  });
});

describe('the sheet’s Group choice', () => {
  const draft = newTaskDraft();

  it('chooses an existing group, and none again', () => {
    const inWork = setTaskGroup(draft, { id: 'g-work' }, [work]);
    expect(inWork.groupId).toBe('g-work');
    expect(setTaskGroup(inWork, null, [work])).toEqual(draft);
  });

  it('holds a typed name as a new group, to be made on save', () => {
    const typed = setTaskGroup(draft, { name: '  Errands ' }, [work]);
    expect(typed.newGroup).toBe('Errands');
    expect(typed.groupId).toBeUndefined();
  });

  it('picks the group a typed name already names, whatever its case', () => {
    expect(groupNamed([work, home], ' work')).toBe(work);
    const typed = setTaskGroup(draft, { name: 'WORK' }, [work]);
    expect(typed).toEqual({ ...draft, groupId: 'g-work' });
  });

  it('ignores a blank name', () => {
    const inWork = setTaskGroup(draft, { id: 'g-work' }, [work]);
    expect(setTaskGroup(inWork, { name: '   ' }, [work])).toBe(inWork);
  });
});

describe('the delete question', () => {
  it('says the tasks stay', () => {
    expect(taskGroupDeleteNote(0)).toBe('It has no tasks.');
    expect(taskGroupDeleteNote(1)).toBe('Its 1 task stays in Tasks, under its date.');
    expect(taskGroupDeleteNote(3)).toBe('Its 3 tasks stay in Tasks, under their dates.');
  });
});
