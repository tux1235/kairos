/**
 * The device's PowerSync database (ADR-002).
 *
 * Opened lazily and once. Opening is cheap and local — it creates the SQLite file and applies
 * `schema.ts` — and it is deliberately **not** connecting: `connect` needs a session, and calling
 * it without one would replicate an empty result set down over whatever is on the device. The
 * connection is therefore owned by `calendar-events.ts`, which knows whether anybody is signed
 * in; local reads and writes work fully without it, which is what NFR-2 asks of a device that
 * has never been online.
 *
 * **Native only.** `@op-engineering/op-sqlite` is a native module, so this file cannot be
 * imported by the web target or by the jsdom test harness. `schema.ts` and `mapping.ts` are pure
 * and are where the logic worth testing lives.
 */
import { PowerSyncDatabase } from '@powersync/react-native';
import { schema } from './schema';

let database: PowerSyncDatabase | undefined;

/** The one database for this device. */
export function powerSync(): PowerSyncDatabase {
  database ??= new PowerSyncDatabase({
    schema,
    database: { dbFilename: 'kairos.sqlite' },
  });
  return database;
}

/**
 * Put a different database behind `powerSync()`. **Only tests call this**, the same way only
 * tests pass `AuthProvider` its `client` — the suite needs a fresh file per test, and a singleton
 * keyed to one filename cannot give it one. Passing `undefined` restores the lazy device default.
 */
export function setPowerSyncDatabase(next: PowerSyncDatabase | undefined): void {
  database = next;
}
