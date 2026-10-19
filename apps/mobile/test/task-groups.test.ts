/**
 * Task groups on the device (#537, ADR-028): kept on a phone with no account, carried through an
 * event's save and delete, and read from a replicated row.
 */
import { describe, expect, it } from 'vitest';
import { newTaskDraft } from '@kairos/ui';
import { leftByDelete, taskChanges } from '../src/event-tasks';
import {
  makeDraftGroup,
  makeGroup,
  parseStoredGroups,
  parseStoredTasks,
  releaseGroup,
  taskFromDraft,
} from '../src/local-tasks';
import type { OpenedEvent } from '../src/occurrences';
import { toStoredTask, toTaskGroup } from '../src/sync/mapping';
import type { StoredTask } from '../src/task-store';

const work = { id: 'g-work', name: 'Work', position: 0 };

function task(overrides: Partial<StoredTask> = {}): StoredTask {
  return { id: 't1', title: 'Lab report', dueMs: null, allDay: false, done: false, ...overrides };
}

describe('making a group on its own (#591)', () => {
  it('makes it last, under its trimmed name', () => {
    expect(makeGroup(' Exams ', [work], () => 'g-exams')).toEqual({
      id: 'g-exams',
      name: 'Exams',
      position: 1,
    });
  });

  it('makes nothing for an empty name, or one a group already has', () => {
    expect(makeGroup('  ', [work], () => 'x')).toBeNull();
    expect(makeGroup('work', [work], () => 'x')).toBeNull();
  });
});

describe('saving a draft with a group', () => {
  it('makes a typed group last, and puts the task in it', () => {
    const draft = { ...newTaskDraft(), title: 'Shelf', newGroup: 'Home' };
    const { draft: placed, made } = makeDraftGroup(draft, [work], () => 'g-home');

    expect(made).toEqual({ id: 'g-home', name: 'Home', position: 1 });
    expect(placed.groupId).toBe('g-home');
    expect(placed.newGroup).toBeUndefined();
    expect(taskFromDraft(placed, 't2').groupId).toBe('g-home');
  });

  it('makes nothing for a draft without a new group', () => {
    const draft = { ...newTaskDraft(), groupId: 'g-work' };
    expect(makeDraftGroup(draft, [work], () => 'x')).toEqual({ draft, made: null });
  });

  it('takes a task out of its group when the sheet chose none', () => {
    const before = task({ groupId: 'g-work' });
    const draft = { ...newTaskDraft(), id: 't1', title: 'Lab report' };
    expect(taskFromDraft(draft, 't1', before).groupId).toBeUndefined();
  });

  it('keeps an event’s task in the group the sheet chose', () => {
    const before = task({ eventId: 'e1', occurrenceStartMs: 0, dueMs: 0 });
    const draft = { ...newTaskDraft(), id: 't1', title: 'Coat', event: 'Lab', groupId: 'g-work' };
    expect(taskFromDraft(draft, 't1', before)).toMatchObject({ eventId: 'e1', groupId: 'g-work' });
  });
});

describe('deleting a group on the device', () => {
  it('keeps its tasks, in no group, and leaves the others alone', () => {
    const tasks = [task({ groupId: 'g-work' }), task({ id: 't2', groupId: 'g-home' })];
    expect(releaseGroup(tasks, 'g-work')).toEqual([task(), tasks[1]]);
  });
});

describe('what storage holds', () => {
  it('reads groups, and refuses a list with a nameless one', () => {
    expect(parseStoredGroups(JSON.stringify([work]))).toEqual([work]);
    expect(parseStoredGroups(JSON.stringify([work, { id: 'x', name: ' ', position: 1 }]))).toEqual(
      [],
    );
  });

  it('reads a task’s group, and refuses one that is not a string', () => {
    expect(parseStoredTasks(JSON.stringify([task({ groupId: 'g-work' })]))).toHaveLength(1);
    expect(parseStoredTasks(JSON.stringify([{ ...task(), groupId: 4 }]))).toEqual([]);
  });
});

describe('an event’s save and delete keep its tasks’ groups', () => {
  const at = Date.UTC(2026, 9, 6, 12);
  const linked = task({ eventId: 'e1', occurrenceStartMs: at, dueMs: at, groupId: 'g-work' });

  it('moves a task with its occurrence and keeps it in its group', () => {
    const changes = taskChanges(
      [linked],
      [{ id: 't1', title: 'Lab report', done: false }],
      { eventId: 'e1', occurrenceStartMs: at + 3_600_000 },
      () => 'new',
    );
    expect(changes.put[0]?.groupId).toBe('g-work');
  });

  it('leaves a task standalone in its group when its event is deleted', () => {
    const opened = { draft: { id: 'e1' }, occurrenceStartMs: null } as unknown as OpenedEvent;
    expect(leftByDelete([linked], opened, 'all')[0]).toEqual(
      task({ dueMs: at, groupId: 'g-work' }),
    );
  });
});

describe('a replicated row', () => {
  const row = {
    id: 't1',
    title: 'Lab report',
    due_utc: null,
    due_tz: null,
    due_all_day: 0,
    event_id: null,
    occurrence_start_utc: null,
    completed_at: null,
    notes: null,
  };

  it('reads a task’s group', () => {
    expect(toStoredTask({ ...row, group_id: 'g-work' }, 'Europe/Zagreb')?.groupId).toBe('g-work');
    expect(toStoredTask({ ...row, group_id: null }, 'Europe/Zagreb')).not.toHaveProperty('groupId');
  });

  it('reads a group, and leaves out one with no name', () => {
    expect(toTaskGroup({ id: 'g', name: 'Work', position: 2 })).toEqual({
      id: 'g',
      name: 'Work',
      position: 2,
    });
    expect(toTaskGroup({ id: 'g', name: '  ', position: 0 })).toBeNull();
  });
});
