/**
 * "The provider won" — read off the device, and said once (#165, #210, NFR-9, SSD §6.6).
 *
 * SSD §6.6 is "mirrored, not owned": on a genuine conflict the provider's copy replaces Kairos's
 * **and the user is told**. `pushCalendar` has always done the replacing; until `0009` nothing
 * recorded it, so the client had nothing to read (ADR-012). This is the read.
 *
 * Against a real SQLite, for the reason `sync-store.test.ts` gives: `schema.ts` is a mirror of a
 * migration rather than a design, and a mirror can be wrong in ways no hand-written fake would
 * catch — a column `0009` does not have, or a join that drops the very row the notice is about.
 *
 * The watermark half (`readSeenWins`/`writeSeenWins`) is AsyncStorage, which in this harness is
 * `localStorage` and exists only under jsdom — it is covered in `provider-win-notice.test.tsx`.
 * What is here is everything that decides *whether there is a sentence*, which is pure.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/react-native';
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import { schema } from '../src/sync/schema';
import { readProviderWins } from '../src/sync/conflict-store';
import { baseline, outstanding } from '../src/provider-wins';

let db: AbstractPowerSyncDatabase;
let directory: string;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'kairos-wins-'));
  db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: 'kairos.sqlite', dbLocation: directory },
  });
  await db.init();
  await db.execute(
    'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
    ['cal-1', 'user-1', 'Personal', '#3B82F6'],
  );
});

afterEach(async () => {
  await db.close();
  rmSync(directory, { recursive: true, force: true });
});

/** An event, as PowerSync would have replicated it down. */
async function seedEvent(id: string, title: string): Promise<void> {
  await db.execute(
    `INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, all_day)
     VALUES (?,?,?,?,?,?,0)`,
    [id, 'cal-1', title, '2026-09-21T09:00:00.000Z', '2026-09-21T10:00:00.000Z', 'Europe/Zagreb'],
  );
}

/** A provider win, as `recordProviderWon` writes it and the stream replicates it. */
async function seedWin(id: string, eventId: string, occurredAt: string): Promise<void> {
  await db.execute(
    `INSERT INTO sync_conflict (id, event_id, account_connection_id, reason, occurred_at)
     VALUES (?,?,?,'provider_won',?)`,
    [id, eventId, 'conn-1', occurredAt],
  );
}

describe('readProviderWins', () => {
  it('is empty on a device nothing has overwritten', async () => {
    await seedEvent('event-1', 'Standup');
    expect(await readProviderWins(db)).toEqual([]);
  });

  it('names the event the provider overwrote', async () => {
    await seedEvent('event-1', 'Standup');
    await seedWin('win-1', 'event-1', '2026-09-21T08:00:00.000Z');

    expect(await readProviderWins(db)).toEqual([
      { occurredMs: Date.parse('2026-09-21T08:00:00.000Z'), title: 'Standup' },
    ]);
  });

  /**
   * `0009` defaults `occurred_at` to Postgres's `now()`, which replicates as Postgres spells it —
   * a space instead of the `T`, and a bare two-digit offset. Sorting that as text would put
   * `09:00+02` after `10:00Z` and state the wrong event's title, which is why this goes through
   * `parseInstant` and never through `ORDER BY`.
   */
  it('reads a Postgres-spelled timestamp as the instant it is, not as text', async () => {
    await seedEvent('event-1', 'Standup');
    await seedEvent('event-2', 'Retro');
    await seedWin('win-1', 'event-1', '2026-09-21 12:00:00+02');
    await seedWin('win-2', 'event-2', '2026-09-21 11:00:00+00');

    // 12:00+02 is 10:00Z, so Retro at 11:00Z is the newer of the two despite sorting first.
    expect((await readProviderWins(db)).map((win) => win.title)).toEqual(['Retro', 'Standup']);
  });

  it('puts the newest first', async () => {
    await seedEvent('event-1', 'Standup');
    await seedEvent('event-2', 'Retro');
    await seedWin('win-1', 'event-1', '2026-09-21T08:00:00.000Z');
    await seedWin('win-2', 'event-2', '2026-09-21T09:00:00.000Z');

    expect((await readProviderWins(db)).map((win) => win.title)).toEqual(['Retro', 'Standup']);
  });

  /**
   * The two tables replicate independently, so a conflict can land a moment before the event it
   * is about. Left out rather than stated without a name — it is not lost, and the next read
   * after the event arrives states it. The same trade `event-store.ts` makes for a colour that
   * has not replicated, in the other direction: there the event matters more than the colour,
   * here a sentence that cannot say *what* was overwritten is not worth saying yet.
   */
  it('leaves out a conflict whose event has not replicated yet', async () => {
    await seedWin('win-1', 'event-missing', '2026-09-21T08:00:00.000Z');
    expect(await readProviderWins(db)).toEqual([]);
  });

  it('drops a row whose timestamp cannot be read at all', async () => {
    await seedEvent('event-1', 'Standup');
    await seedWin('win-1', 'event-1', 'not a time');
    // Nothing could place it, and a notice with no instant can never be watermarked away —
    // it would be stated on every launch for ever. Dropped, the way a damaged event row is.
    expect(await readProviderWins(db)).toEqual([]);
  });

  it('reads an untitled event as an empty title rather than dropping it', async () => {
    await db.execute(
      `INSERT INTO event (id, calendar_id, start_utc, end_utc, tz, all_day)
       VALUES (?,?,?,?,?,0)`,
      ['event-1', 'cal-1', '2026-09-21T09:00:00.000Z', '2026-09-21T10:00:00.000Z', 'UTC'],
    );
    await seedWin('win-1', 'event-1', '2026-09-21T08:00:00.000Z');

    expect((await readProviderWins(db))[0]?.title).toBe('');
  });
});

/** Instants as `outstanding` compares them — the shape `readProviderWins` hands over. */
const at = (iso: string, title: string) => ({ occurredMs: Date.parse(iso), title });

describe('outstanding', () => {
  it('says nothing when nothing has been overwritten', () => {
    expect(outstanding([], 0)).toBeNull();
  });

  it('states the one win, by name', () => {
    expect(outstanding([at('2026-09-21T08:00:00Z', 'Standup')], 0)).toEqual({
      count: 1,
      title: 'Standup',
    });
  });

  it('counts several, and names the newest', () => {
    expect(
      outstanding(
        [
          at('2026-09-21T10:00:00Z', 'Retro'),
          at('2026-09-21T09:00:00Z', 'Standup'),
          at('2026-09-21T08:00:00Z', 'Review'),
        ],
        0,
      ),
    ).toEqual({ count: 3, title: 'Retro' });
  });

  it('says nothing about a win the reader has already been told about', () => {
    const seen = Date.parse('2026-09-21T09:00:00Z');
    expect(outstanding([at('2026-09-21T09:00:00Z', 'Standup')], seen)).toBeNull();
  });

  it('states only what happened since the last one was read', () => {
    const seen = Date.parse('2026-09-21T09:00:00Z');
    expect(
      outstanding(
        [at('2026-09-21T10:00:00Z', 'Retro'), at('2026-09-21T09:00:00Z', 'Standup')],
        seen,
      ),
    ).toEqual({ count: 1, title: 'Retro' });
  });
});

describe('baseline', () => {
  /** Midday on the day the fixtures above are written against. */
  const NOW = Date.parse('2026-09-21T12:00:00Z');

  /**
   * A phone signing in to an account that has been syncing for months replicates every conflict
   * the table ever kept — ADR-012 accepts that it only grows. Stating them would open a new
   * device on "Your changes to 47 events were replaced", about edits made on another phone and
   * already read there. The first read on a device is therefore a baseline and not a sentence:
   * this is where "seen" gets decided, which ADR-012 leaves to the client on purpose.
   */
  it('swallows everything already on a device that has no record of its own', () => {
    const wins = [at('2026-09-21T10:00:00Z', 'Retro'), at('2026-09-21T08:00:00Z', 'Standup')];
    expect(outstanding(wins, baseline(wins, NOW))).toBeNull();
  });

  /**
   * The case a high-water mark of the rows present gets wrong, and the reason this takes a
   * clock. The first read runs the moment a session opens — before replication has delivered
   * anything — so the baseline is taken against an **empty** device, and the months of old
   * conflicts arrive after it. What makes them old is when they occurred, not when they landed.
   */
  it('swallows conflicts that replicate after it was taken', () => {
    const from = baseline([], NOW);
    const late = [at('2026-09-21T10:00:00Z', 'Retro'), at('2026-09-20T08:00:00Z', 'Standup')];
    expect(outstanding(late, from)).toBeNull();
  });

  it('still states one that happens after the device got here', () => {
    const from = baseline([], NOW);
    expect(outstanding([at('2026-09-21T13:00:00Z', 'Retro')], from)).toEqual({
      count: 1,
      title: 'Retro',
    });
  });

  /** A device whose clock is behind the server's must not state what had already arrived. */
  it('is never lower than the newest win already on the device', () => {
    const wins = [at('2026-09-21T14:00:00Z', 'Retro')];
    expect(outstanding(wins, baseline(wins, NOW))).toBeNull();
  });
});
