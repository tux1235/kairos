/**
 * Reading "the provider won" off the device (#165, #210, ADR-012).
 *
 * One query and nothing else, the way `event-store.ts` is the SQL and nothing else. There is no
 * write half: every `sync_conflict` row is made server-side by `pushCalendar`'s `412` branch, so
 * the client only ever reads — and reads it off the `owned_calendar` sync stream, because
 * ADR-012 decision 2 gives this table no REST surface at all.
 *
 * What gets *done* with the rows — which of them the reader has already been told about — is
 * `provider-wins.ts`, which is pure and has no database.
 */
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import { parseInstant } from './mapping';

/** One event a provider overwrote, in the terms the notice needs and no others. */
export interface ProviderWin {
  /** When the provider's copy replaced this device's, as a UTC instant. */
  occurredMs: number;
  /** The event's title **now** — `''` when the row carries none. */
  title: string;
}

/**
 * Every provider win this device can name, newest first.
 *
 * **Joined to `event`, not left-joined.** The two tables replicate independently, so a conflict
 * can arrive a moment before the event it is about; a sentence that cannot say which event was
 * overwritten is not worth saying, and nothing is lost by waiting — the row stays, and the next
 * read after the event lands states it.
 *
 * **Ordered in TypeScript, not in SQL.** `occurred_at` is a `timestamptz` and PowerSync carries
 * it as whatever text Postgres wrote — `2026-09-21 12:00:00+02` as readily as an ISO instant —
 * so `ORDER BY` would sort two spellings of the same afternoon into the wrong order. A row whose
 * instant cannot be read at all is dropped rather than carried: it could never be marked read
 * (the watermark is an instant), so it would be stated on every launch for ever.
 *
 * Unfiltered by date on purpose. The table only grows and nothing expires it (ADR-012's accepted
 * trade-off), but a provider win is the exception and not the steady state, so this stays a
 * handful of rows at this phase's volume — and `reason` is checked here rather than assumed, so
 * a later ADR widening `0009`'s constraint cannot silently put a different kind of row in this
 * sentence.
 */
export async function readProviderWins(db: AbstractPowerSyncDatabase): Promise<ProviderWin[]> {
  const rows = await db.getAll<{ occurred_at: string | null; title: string | null }>(
    `SELECT sync_conflict.occurred_at AS occurred_at, event.title AS title
       FROM sync_conflict
       JOIN event ON event.id = sync_conflict.event_id
      WHERE sync_conflict.reason = 'provider_won'`,
  );

  return rows
    .flatMap((row) => {
      const occurredMs = parseInstant(row.occurred_at);
      return occurredMs === null ? [] : [{ occurredMs, title: row.title ?? '' }];
    })
    .sort((a, b) => b.occurredMs - a.occurredMs);
}
