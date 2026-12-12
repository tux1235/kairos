/**
 * The synced tasks, against a real SQLite (`vitest.config.ts`'s `@powersync/node` alias), for the
 * reason `sync-store.test.ts` gives: the queries are the thing most likely to be wrong, and a
 * mirror of `0015` can be wrong in ways no fake would catch.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/react-native';
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import { schema } from '../src/sync/schema';
import {
  fileSyncedTasks,
  putSyncedTasks,
  readSyncedGroups,
  readSyncedTasks,
  removeSyncedGroup,
  removeSyncedTask,
  renameSyncedGroup,
  saveSyncedTask,
  setSyncedTaskDone,
} from '../src/sync/synced-tasks';
import type { StoredTask } from '../src/task-store';

let db: AbstractPowerSyncDatabase;
let directory: string;

const HOME = 'Europe/Zagreb';

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'kairos-tasks-'));
  db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: 'kairos.sqlite', dbLocation: directory },
  });
  await db.init();
});

afterEach(async () => {
  await db.close();
  rmSync(directory, { recursive: true, force: true });
});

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

describe('saving a task', () => {
  it('creates it, and reads it back as it was saved', async () => {
    const due = Date.UTC(2026, 9, 5, 22);
    await saveSyncedTask(db, task({ dueMs: due, allDay: true }), HOME);

    expect(await readSyncedTasks(db, HOME)).toEqual([task({ dueMs: due, allDay: true })]);
    const row = await db.get<{ due_tz: string; owner_id: string | null }>(
      'SELECT due_tz, owner_id FROM task',
    );
    // The zone it was set in; the owner is the server's to fill from the uploading session.
    expect(row).toEqual({ due_tz: HOME, owner_id: null });
  });

  it('changes the title and due without undoing a tick made in the meantime', async () => {
    await saveSyncedTask(db, task(), HOME);
    await setSyncedTaskDone(db, 'task-1', true);

    await saveSyncedTask(db, task({ title: 'Lab report, final' }), HOME);

    expect(await readSyncedTasks(db, HOME)).toEqual([
      task({ title: 'Lab report, final', done: true }),
    ]);
  });

  it('never writes a due onto a task linked to an event', async () => {
    await db.execute(
      'INSERT INTO task (id, title, event_id, occurrence_start_utc) VALUES (?, ?, ?, ?)',
      ['task-1', 'Bring lab coat', 'event-1', '2026-10-06T12:00:00Z'],
    );

    await saveSyncedTask(
      db,
      task({ title: 'Bring the lab coat', dueMs: Date.UTC(2026, 9, 6, 12), eventId: 'event-1' }),
      HOME,
    );

    const row = await db.get<{ title: string; due_utc: string | null; event_id: string }>(
      'SELECT title, due_utc, event_id FROM task',
    );
    expect(row).toEqual({ title: 'Bring the lab coat', due_utc: null, event_id: 'event-1' });
  });
});

describe('ticking and removing a task', () => {
  it('ticks it done, and opens it again', async () => {
    await saveSyncedTask(db, task(), HOME);

    await setSyncedTaskDone(db, 'task-1', true);
    expect((await readSyncedTasks(db, HOME))[0]?.done).toBe(true);

    await setSyncedTaskDone(db, 'task-1', false);
    expect((await readSyncedTasks(db, HOME))[0]?.done).toBe(false);
  });

  it('removes it', async () => {
    await saveSyncedTask(db, task(), HOME);
    await removeSyncedTask(db, 'task-1');
    expect(await readSyncedTasks(db, HOME)).toEqual([]);
  });

  it('queues every write for upload, so a tick made offline reaches the account', async () => {
    await saveSyncedTask(db, task(), HOME);
    await setSyncedTaskDone(db, 'task-1', true);

    const queued = await db.getAll<{ data: string }>('SELECT data FROM ps_crud ORDER BY id');
    expect(queued.map((entry) => JSON.parse(entry.data).type)).toEqual(['task', 'task']);
  });
});

describe('writing an event’s tasks whole (#467)', () => {
  const at = Date.UTC(2026, 9, 6, 12);

  it('creates a task on an event as its link, ticked if it was ticked in the editor', async () => {
    await putSyncedTasks(
      db,
      [
        task({
          title: 'Bring lab coat',
          dueMs: at,
          eventId: 'event-1',
          occurrenceStartMs: at,
          done: true,
        }),
      ],
      HOME,
    );

    const row = await db.get<Record<string, unknown>>(
      'SELECT due_utc, due_tz, event_id, occurrence_start_utc, completed_at FROM task',
    );
    expect(row).toMatchObject({
      due_utc: null,
      due_tz: null,
      event_id: 'event-1',
      occurrence_start_utc: '2026-10-06T12:00:00.000Z',
    });
    expect(row.completed_at).not.toBeNull();
  });

  it('leaves a task standalone, due when its event was, without undoing its tick', async () => {
    await putSyncedTasks(
      db,
      [task({ dueMs: at, eventId: 'event-1', occurrenceStartMs: at })],
      HOME,
    );
    await setSyncedTaskDone(db, 'task-1', true);

    await putSyncedTasks(db, [task({ dueMs: at, allDay: false })], HOME);

    expect(await readSyncedTasks(db, HOME)).toEqual([task({ dueMs: at, done: true })]);
  });

  it('makes a task whose event could not be found standalone when the sheet saves a due', async () => {
    await putSyncedTasks(
      db,
      [task({ dueMs: at, eventId: 'event-1', occurrenceStartMs: at })],
      HOME,
    );

    await saveSyncedTask(db, task({ dueMs: at + 3_600_000 }), HOME);

    expect(await readSyncedTasks(db, HOME)).toEqual([task({ dueMs: at + 3_600_000 })]);
  });
});

describe('a task’s notes (#762)', () => {
  it('saves them as typed, line breaks and all, and clears them', async () => {
    await saveSyncedTask(db, task({ notes: 'milk\neggs\nbread' }), HOME);
    expect(await readSyncedTasks(db, HOME)).toEqual([task({ notes: 'milk\neggs\nbread' })]);

    await saveSyncedTask(db, task(), HOME);
    expect(await readSyncedTasks(db, HOME)).toEqual([task()]);
  });

  it('keeps them on an event’s task written whole', async () => {
    const at = Date.UTC(2026, 9, 6, 12);
    const linked = task({ dueMs: at, eventId: 'event-1', occurrenceStartMs: at, notes: 'Goggles' });
    await putSyncedTasks(db, [linked], HOME);
    expect((await readSyncedTasks(db, HOME))[0]?.notes).toBe('Goggles');
  });
});

describe('task groups (#537, ADR-028)', () => {
  const work = { id: 'group-1', name: 'Work', position: 0 };

  it('makes a group and files a task in it, read back as the task’s group', async () => {
    await saveSyncedTask(db, task(), HOME);
    await fileSyncedTasks(db, [work], [{ taskId: 'task-1', groupId: 'group-1' }]);

    expect(await readSyncedGroups(db)).toEqual([work]);
    expect(await readSyncedTasks(db, HOME)).toEqual([task({ groupId: 'group-1' })]);
  });

  it('files in a transaction of its own, so a refused filing cannot take the save with it', async () => {
    await saveSyncedTask(db, task(), HOME);
    await fileSyncedTasks(db, [work], [{ taskId: 'task-1', groupId: 'group-1' }]);

    const queued = await db.getAll<{ tx_id: number; data: string }>(
      'SELECT tx_id, data FROM ps_crud ORDER BY id',
    );
    const entries = queued.map((entry) => ({ tx: entry.tx_id, ...JSON.parse(entry.data) }));
    expect(entries.map((entry) => entry.type)).toEqual(['task', 'task_group', 'task']);
    expect(entries[0]!.tx).not.toBe(entries[1]!.tx);
    expect(entries[1]!.tx).toBe(entries[2]!.tx);
    // The group goes up before the task that names it, and never with an owner of its own.
    expect(entries[1]!.data).toEqual({ name: 'Work', position: 0 });
    expect(entries[2]!.data).toEqual({ group_id: 'group-1' });
  });

  it('keeps a task’s group when its title and due are saved again', async () => {
    await saveSyncedTask(db, task(), HOME);
    await fileSyncedTasks(db, [work], [{ taskId: 'task-1', groupId: 'group-1' }]);

    await saveSyncedTask(db, task({ title: 'Lab report, final', groupId: 'group-1' }), HOME);

    expect(await readSyncedTasks(db, HOME)).toEqual([
      task({ title: 'Lab report, final', groupId: 'group-1' }),
    ]);
  });

  it('renames a group', async () => {
    await fileSyncedTasks(db, [work], []);
    await renameSyncedGroup(db, 'group-1', 'Studio');

    expect(await readSyncedGroups(db)).toEqual([{ ...work, name: 'Studio' }]);
  });

  it('deletes a group and keeps its tasks, in no group', async () => {
    await saveSyncedTask(db, task(), HOME);
    await saveSyncedTask(db, task({ id: 'task-2', title: 'Email Ana' }), HOME);
    await fileSyncedTasks(
      db,
      [work],
      [
        { taskId: 'task-1', groupId: 'group-1' },
        { taskId: 'task-2', groupId: 'group-1' },
      ],
    );

    await removeSyncedGroup(db, 'group-1');

    expect(await readSyncedGroups(db)).toEqual([]);
    const left = await readSyncedTasks(db, HOME);
    expect(left.map((it) => [it.id, it.groupId])).toEqual([
      ['task-1', undefined],
      ['task-2', undefined],
    ]);
  });
});
