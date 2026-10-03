/**
 * The synced tasks, in the device's SQLite (#467, ADR-002, ADR-022).
 *
 * The same footing `event-store.ts` gives events: every read and write is local, and PowerSync
 * queues the writes for `connector.ts` to upload. **`owner_id` is never written here**: `0015`
 * defaults it to `auth.uid()`, so the server fills it from the session that uploads the row, and a
 * task written while signed out (#106) belongs to whoever signs back in to send it — which is the
 * only account the device will send it for.
 */
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import { formatInstant, toStoredTask, toTaskPut, toTaskWrite } from './mapping';
import type { TaskWrite } from './mapping';
import type { TaskRow } from './mapping';
import type { StoredTask } from '../task-store';

/** Every task on the device, as the board's. A row that cannot be drawn is left out. */
export async function readSyncedTasks(
  db: AbstractPowerSyncDatabase,
  homeZone: string,
): Promise<StoredTask[]> {
  const rows = await db.getAll<TaskRow>(
    'SELECT id, title, due_utc, due_tz, due_all_day, event_id, occurrence_start_utc, ' +
      'completed_at FROM task',
  );
  return rows.flatMap((row) => toStoredTask(row, homeZone) ?? []);
}

/**
 * Create the task, or change the title and due of the one with its id.
 *
 * An update writes only the columns `toTaskWrite` names, so a tick that replicated in while the
 * sheet was open is kept, and a linked task's link is never touched.
 */
export async function saveSyncedTask(
  db: AbstractPowerSyncDatabase,
  task: StoredTask,
  tz: string,
): Promise<void> {
  await db.writeTransaction((tx) => upsert(tx, task, toTaskWrite(task, tz)));
}

/**
 * Write these tasks whole, in one transaction (#467): an event's new tasks, ones that moved with
 * their occurrence, and ones a delete left standalone. `completed_at` is written only for a new
 * task; an existing one keeps whatever tick it has.
 */
export async function putSyncedTasks(
  db: AbstractPowerSyncDatabase,
  tasks: readonly StoredTask[],
  tz: string,
): Promise<void> {
  await db.writeTransaction(async (tx) => {
    for (const task of tasks) await upsert(tx, task, toTaskPut(task, tz));
  });
}

type Transaction = Parameters<Parameters<AbstractPowerSyncDatabase['writeTransaction']>[0]>[0];

async function upsert(tx: Transaction, task: StoredTask, write: TaskWrite): Promise<void> {
  const columns = Object.keys(write);
  const values = Object.values(write) as (string | number | null)[];
  const existing = await tx.getOptional('SELECT 1 FROM task WHERE id = ?', [task.id]);
  if (existing === null) {
    await tx.execute(
      `INSERT INTO task (id, ${columns.join(', ')}, completed_at) ` +
        `VALUES (?, ${columns.map(() => '?').join(', ')}, ?)`,
      [task.id, ...values, task.done ? formatInstant(Date.now()) : null],
    );
    return;
  }
  await tx.execute(
    `UPDATE task SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
    [...values, task.id],
  );
}

/** Tick a task done now, or open it again. */
export async function setSyncedTaskDone(
  db: AbstractPowerSyncDatabase,
  id: string,
  done: boolean,
): Promise<void> {
  await db.execute('UPDATE task SET completed_at = ? WHERE id = ?', [
    done ? formatInstant(Date.now()) : null,
    id,
  ]);
}

export async function removeSyncedTask(db: AbstractPowerSyncDatabase, id: string): Promise<void> {
  await db.execute('DELETE FROM task WHERE id = ?', [id]);
}
