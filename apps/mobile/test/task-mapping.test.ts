/**
 * Crossing between a replicated `task` row and the board's task (#467, #455, ADR-022).
 *
 * The due follows ADR-008's all-day rule, so the zone cases are the point of the file: a timed due
 * is one instant everywhere, and a date-only due is a **date** — set in Auckland, it must land on
 * the same date in Zagreb, which reading its instant in the home zone would not do.
 */
import { describe, expect, it } from 'vitest';
import { toStoredTask, toTaskPut, toTaskWrite } from '../src/sync/mapping';
import type { TaskRow } from '../src/sync/mapping';
import type { StoredTask } from '../src/task-store';

const HOME = 'Europe/Zagreb';
const HOUR = 3_600_000;

function row(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id: 'task-1',
    title: 'Lab report',
    due_utc: null,
    due_tz: null,
    due_all_day: 0,
    event_id: null,
    occurrence_start_utc: null,
    completed_at: null,
    group_id: null,
    notes: null,
    ...overrides,
  };
}

describe('toStoredTask', () => {
  it('reads notes as typed, line breaks kept, and blank ones as none (#762)', () => {
    expect(toStoredTask(row({ notes: 'milk\neggs\nbread' }), HOME)?.notes).toBe(
      'milk\neggs\nbread',
    );
    expect(toStoredTask(row({ notes: '  ' }), HOME)).not.toHaveProperty('notes');
    expect(toStoredTask(row(), HOME)).not.toHaveProperty('notes');
  });

  it('reads an undated open task', () => {
    expect(toStoredTask(row(), HOME)).toEqual({
      id: 'task-1',
      title: 'Lab report',
      dueMs: null,
      allDay: false,
      done: false,
    });
  });

  it('reads done from completed_at, so there is no second column to disagree with it', () => {
    expect(toStoredTask(row({ completed_at: '2026-10-03 12:00:00+00' }), HOME)?.done).toBe(true);
  });

  it('keeps a timed due as the instant it is, whatever zone it was set in', () => {
    const task = toStoredTask(
      row({ due_utc: '2026-10-06T13:00:00Z', due_tz: 'Pacific/Auckland' }),
      HOME,
    );
    expect(task).toMatchObject({ dueMs: Date.UTC(2026, 9, 6, 13), allDay: false });
  });

  it('carries a date-only due set in another zone to the same date at home (ADR-008)', () => {
    // Midnight on 6 October in Auckland (NZDT, UTC+13) is 11:00 on 5 October in UTC — read in
    // Zagreb that is still the 5th. The board needs Zagreb's own midnight of the 6th.
    const task = toStoredTask(
      row({ due_utc: '2026-10-05T11:00:00Z', due_tz: 'Pacific/Auckland', due_all_day: 1 }),
      HOME,
    );
    expect(task).toMatchObject({ dueMs: Date.UTC(2026, 9, 5, 22), allDay: true });
  });

  it('reads a linked task as due at its occurrence’s original start, keeping the key', () => {
    // ADR-022: a linked task has no due of its own. `resolveTasks` reads it from the event; as
    // stored it is due at the start it names, which is how one whose event is gone is drawn.
    const task = toStoredTask(
      row({ event_id: 'event-1', occurrence_start_utc: '2026-10-06T12:00:00Z' }),
      HOME,
    );
    expect(task).toMatchObject({
      dueMs: Date.UTC(2026, 9, 6, 12),
      allDay: false,
      eventId: 'event-1',
      occurrenceStartMs: Date.UTC(2026, 9, 6, 12),
    });
  });

  it('drops a row with no title, or an unreadable due, rather than drawing it wrong', () => {
    expect(toStoredTask(row({ title: null }), HOME)).toBeNull();
    expect(toStoredTask(row({ due_utc: 'not a time', due_tz: HOME }), HOME)).toBeNull();
  });
});

describe('toTaskWrite', () => {
  function task(overrides: Partial<StoredTask> = {}): StoredTask {
    return {
      id: 'task-1',
      title: 'Lab report',
      dueMs: null,
      allDay: false,
      done: false,
      ...overrides,
    };
  }

  it('writes no due as no instant and no zone, both or neither', () => {
    expect(toTaskWrite(task(), HOME)).toEqual({
      title: 'Lab report',
      notes: null,
      due_utc: null,
      due_tz: null,
      due_all_day: 0,
      event_id: null,
      occurrence_start_utc: null,
    });
  });

  it('writes a due in the home zone, which is what setting it in the app means', () => {
    const midnight = Date.UTC(2026, 9, 5, 22);
    expect(toTaskWrite(task({ dueMs: midnight, allDay: true }), HOME)).toEqual({
      title: 'Lab report',
      notes: null,
      due_utc: '2026-10-05T22:00:00.000Z',
      due_tz: HOME,
      due_all_day: 1,
      event_id: null,
      occurrence_start_utc: null,
    });
    expect(toTaskWrite(task({ dueMs: midnight + 15 * HOUR }), HOME).due_all_day).toBe(0);
  });

  it('writes only the title and notes of a linked task, whose due is its event’s', () => {
    expect(
      toTaskWrite(task({ dueMs: Date.UTC(2026, 9, 6, 12), eventId: 'event-1' }), HOME),
    ).toEqual({ title: 'Lab report', notes: null });
  });

  it('writes notes as typed, and blank ones as none (#762)', () => {
    expect(toTaskWrite(task({ notes: 'milk\neggs\nbread' }), HOME).notes).toBe('milk\neggs\nbread');
    expect(toTaskWrite(task({ notes: ' \n ' }), HOME).notes).toBeNull();
    expect(toTaskWrite(task({ notes: 'milk', eventId: 'event-1' }), HOME)).toEqual({
      title: 'Lab report',
      notes: 'milk',
    });
  });
});

describe('toTaskPut', () => {
  const task: StoredTask = {
    id: 'task-1',
    title: 'Bring lab coat',
    dueMs: Date.UTC(2026, 9, 6, 12),
    allDay: false,
    done: false,
  };

  it('writes an event’s task as its link and no due, which `0015` requires', () => {
    expect(
      toTaskPut({ ...task, eventId: 'event-1', occurrenceStartMs: Date.UTC(2026, 9, 6, 12) }, HOME),
    ).toEqual({
      title: 'Bring lab coat',
      notes: null,
      due_utc: null,
      due_tz: null,
      due_all_day: 0,
      event_id: 'event-1',
      occurrence_start_utc: '2026-10-06T12:00:00.000Z',
    });
  });

  it('writes a task its event left as a due and no link', () => {
    expect(toTaskPut(task, HOME)).toEqual({
      title: 'Bring lab coat',
      notes: null,
      due_utc: '2026-10-06T12:00:00.000Z',
      due_tz: HOME,
      due_all_day: 0,
      event_id: null,
      occurrence_start_utc: null,
    });
  });
});
