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
  readSyncedTasks,
  removeSyncedTask,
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
