/**
 * #285: telling a provider what was deleted in Kairos. 0012's triggers leave a `provider_tombstone`
 * when a user deletes a mirrored event, or puts one occurrence back to its series (deletes its
 * `event_exception`). The sync drains them **before** it pulls: Outlook lists a calendar whole on
 * every pull, so an event still there would come straight back as new.
 *
 * Each tombstone ends one of four ways:
 *
 * - **told**: the provider took it (or already had it: a delete of something gone is success);
 * - **dropped**: the provider refused it for good (a `4xx`, a moved copy's `412`, or something it
 *   cannot express), or the calendar is read-only. Logged, and the provider's copy stands (SSD
 *   §6.6: the provider wins); the next pull brings it back;
 * - **pending**: a transient failure (`5xx`, the network). Kept, and the caller skips this
 *   calendar's pull for this sync, so what was deleted is not re-imported meanwhile;
 * - a rejected grant is rethrown, like any other sync step's, so the connection is marked.
 */
import type { EventStore, ProviderTombstone, StoredEvent, SyncCalendar } from '@kairos/db';
import { PreconditionFailedError } from './google-client.js';

export interface DrainSummary {
  told: number;
  dropped: number;
  pending: number;
}

/** A tombstone the provider has no way to act on (Outlook cannot restore a deleted occurrence). */
export class UntellableError extends Error {}

// The same stand-in for "every event" as google-sync.ts.
const ALL_EVENTS_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

function describe(tombstone: ProviderTombstone): string {
  return tombstone.recurrence_id === null
    ? `the deletion of ${tombstone.provider_event_id}`
    : `the occurrence ${tombstone.recurrence_id} of ${tombstone.provider_event_id}`;
}

/** A refusal the provider will repeat however often it is asked. */
function isRefusal(err: unknown): boolean {
  if (err instanceof UntellableError || err instanceof PreconditionFailedError) return true;
  return /: 4\d\d\b/.test(err instanceof Error ? err.message : String(err));
}

/**
 * Drains one calendar's tombstones. `tell` does the provider's part for one tombstone, given the
 * series for an occurrence (which it may update, as a CalDAV write does its etag).
 */
export async function drainTombstones(
  provider: string,
  calendar: SyncCalendar,
  eventStore: EventStore,
  tell: (tombstone: ProviderTombstone, series: StoredEvent | undefined) => Promise<void>,
  isCredentialFailure: (err: unknown) => boolean,
): Promise<DrainSummary> {
  const summary: DrainSummary = { told: 0, dropped: 0, pending: 0 };
  const tombstones = await eventStore.listTombstones(calendar.id);
  if (tombstones.length === 0) return summary;

  const drop = async (tombstone: ProviderTombstone, why: string) => {
    console.error(
      `${provider}: calendar ${calendar.id} dropped ${describe(tombstone)}: ${why}; ` +
        "the provider's copy stands",
    );
    await eventStore.deleteTombstone(tombstone.id);
    summary.dropped++;
  };

  if (!calendar.writable) {
    for (const tombstone of tombstones) await drop(tombstone, 'the calendar is read-only');
    return summary;
  }

  const seriesById = tombstones.some((tombstone) => tombstone.event_id !== null)
    ? new Map(
        (await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id })).map(
          (event) => [event.id, event],
        ),
      )
    : new Map<string, StoredEvent>();

  for (const tombstone of tombstones) {
    const series = tombstone.event_id === null ? undefined : seriesById.get(tombstone.event_id);
    if (tombstone.event_id !== null && series === undefined) {
      // The series went too; its own tombstone deletes the lot.
      await eventStore.deleteTombstone(tombstone.id);
      summary.dropped++;
      continue;
    }
    try {
      await tell(tombstone, series);
      await eventStore.deleteTombstone(tombstone.id);
      summary.told++;
    } catch (err) {
      if (isCredentialFailure(err)) throw err;
      const message = err instanceof Error ? err.message : String(err);
      if (isRefusal(err)) {
        await drop(tombstone, message);
      } else {
        summary.pending++;
        console.error(
          `${provider}: calendar ${calendar.id} kept ${describe(tombstone)} for the next sync: ` +
            message,
        );
      }
    }
  }
  return summary;
}
