/**
 * #158: a CalDAV calendar (iCloud) on the mirror model #157 set up for Google (SSD §6.6).
 *
 * One resource is one event: its series master, its `RECURRENCE-ID` overrides and its `EXDATE`s,
 * so the ICS codecs do the mapping both ways (#223's import, #159's export) and occurrences
 * round-trip without a CalDAV-specific mapping. A resource's URL is `event.provider_event_id` and
 * its etag is `event.etag`.
 *
 * Pull is RFC 6578 `sync-collection`: changed members are fetched with one `calendar-multiget`
 * (skipping any whose etag Kairos already has, which covers its own writes), deleted ones are
 * deleted, and a refused token falls back to a full listing, which also deletes whatever the
 * server no longer has. Push writes a changed event back whole with `If-Match`; a `412` means the
 * server copy moved, and the provider wins (re-read and overwrite, and say so). A new local event
 * becomes a new resource with `If-None-Match: *`. The same pull-then-push rules as Google: a
 * local change since `pushed_at` that a pull overwrites is a provider win, and a push never writes
 * back what the same sync just pulled (`pulledIds`).
 *
 * Colour and tags travel as RFC 7986 `COLOR` and `CATEGORIES` in the same codecs (#284).
 *
 * A local delete reaches the server through a tombstone (#285, `drainCalDavTombstones`).
 */
import { randomUUID } from 'node:crypto';
import type {
  EventInput,
  EventPatch,
  EventStore,
  ExceptionInput,
  ProviderTombstone,
  StoredEvent,
  SyncCalendar,
} from '@kairos/db';
import {
  CalDavAuthError,
  CalDavSyncTokenInvalidError,
  deleteCalDavResource,
  getCalDavResource,
  multigetCalDav,
  putCalDavResource,
  syncCalDavCollection,
  type CalDavCredentials,
  type CalDavResource,
} from './caldav-client.js';
import { icsAppearance, pulledAppearance } from './appearance.js';
import { PreconditionFailedError } from './google-client.js';
import { needsPush, type PullSummary, type PushSummary } from './google-sync.js';
import { calendarToIcs } from './ics-export.js';
import { icsToEvents, type ImportedException } from './ics-import.js';
import { drainTombstones, type DrainSummary } from './tombstone-drain.js';
import { CALDAV_NO_REPLY, pendingReplies, settleReply } from './reply.js';

// The same stand-in for "every event" as google-sync.ts.
const ALL_EVENTS_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

/** An update never moves an event between calendars. Colour and tags are left to
 * `pulledAppearance` (#284), so the user's own survive a resource that carries neither. */
function toPatch({
  calendar_id: _calendarId,
  colour: _colour,
  tags: _tags,
  ...patch
}: EventInput): EventPatch {
  return patch;
}

function toExceptionInput(eventId: string, imported: ImportedException): ExceptionInput {
  return imported.cancelled
    ? {
        event_id: eventId,
        recurrence_id: imported.recurrence_id,
        cancelled: true,
        override_payload: null,
      }
    : {
        event_id: eventId,
        recurrence_id: imported.recurrence_id,
        cancelled: false,
        override_payload: imported.override_payload,
      };
}

interface Counts {
  created: number;
  updated: number;
  exceptions: number;
  skipped: number;
  providerWon: number;
}

/** Writes resources onto the calendar's local rows — the pull's work, and a `412`'s re-read. */
function resourceWriter(
  calendar: SyncCalendar,
  calendarTz: string,
  eventStore: EventStore,
  local: StoredEvent[],
  pulledIds: Set<string>,
  counts: Counts,
) {
  const byHref = new Map(
    local
      .filter((event) => event.provider_event_id != null)
      .map((event) => [event.provider_event_id as string, event]),
  );
  // An unlinked local row sharing a UID is adopted rather than duplicated (ADR-009).
  const unlinkedByUid = new Map(
    local
      .filter((event) => event.provider_event_id == null && event.uid != null)
      .map((event) => [event.uid as string, event]),
  );

  return {
    byHref,
    /** `onWin` is called when the row being overwritten changed locally since the last push. */
    async write(resource: CalDavResource, onWin?: (eventId: string) => Promise<void>) {
      const { events, exceptions } = icsToEvents(resource.calendarData, calendar.id, calendarTz);
      const master = events[0];
      if (master === undefined) {
        counts.skipped++;
        return;
      }
      const existing =
        byHref.get(resource.href) ?? (master.uid ? unlinkedByUid.get(master.uid) : undefined);
      if (
        existing !== undefined &&
        onWin !== undefined &&
        needsPush(existing, calendar.pushed_at)
      ) {
        counts.providerWon++;
        await onWin(existing.id);
      }
      const addressing = { etag: resource.etag || null, provider_event_id: resource.href };
      const saved =
        existing === undefined
          ? await eventStore.createEvent({ ...master, ...addressing })
          : await eventStore.updateEvent(existing.id, {
              ...toPatch(master),
              ...pulledAppearance(existing, icsAppearance(master)),
              ...addressing,
            });
      if (!saved.ok) return;
      if (existing === undefined) counts.created++;
      else counts.updated++;
      pulledIds.add(saved.value.id);
      byHref.set(resource.href, saved.value);

      // The resource's occurrences are the series' occurrences: the rest go.
      const wanted = exceptions.filter((exception) => exception.uid === master.uid);
      const keys = new Set(wanted.map((exception) => Date.parse(exception.recurrence_id)));
      for (const row of await eventStore.listExceptions([saved.value.id])) {
        if (keys.has(Date.parse(row.recurrence_id))) continue;
        await eventStore.deleteMirroredException(row.id);
        counts.exceptions++;
      }
      for (const exception of wanted) {
        const written = await eventStore.upsertException(
          toExceptionInput(saved.value.id, exception),
        );
        if (!written.ok) continue;
        pulledIds.add(written.value.id);
        counts.exceptions++;
      }
    },
  };
}

export async function pullCalDavCalendar(
  creds: CalDavCredentials,
  calendar: SyncCalendar,
  calendarTz: string,
  eventStore: EventStore,
  onSyncToken: (token: string) => Promise<void>,
  onProviderWon?: (eventId: string) => Promise<void>,
): Promise<PullSummary> {
  const url = calendar.provider_calendar_id;
  let full = calendar.sync_token === null;
  let listing: Awaited<ReturnType<typeof syncCalDavCollection>>;
  try {
    listing = await syncCalDavCollection(creds, url, calendar.sync_token);
  } catch (err) {
    if (!(err instanceof CalDavSyncTokenInvalidError)) throw err;
    full = true;
    listing = await syncCalDavCollection(creds, url, null);
  }

  const local = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id });
  const pulledIds = new Set<string>();
  const counts: Counts = { created: 0, updated: 0, exceptions: 0, skipped: 0, providerWon: 0 };
  const writer = resourceWriter(calendar, calendarTz, eventStore, local, pulledIds, counts);

  // A full listing names everything the server has, so whatever it doesn't name is gone too.
  const gone = new Set(listing.deleted);
  if (full) {
    const present = new Set(listing.changed.map((member) => member.href));
    for (const href of writer.byHref.keys()) if (!present.has(href)) gone.add(href);
  }
  let deleted = 0;
  for (const href of gone) {
    const event = writer.byHref.get(href);
    if (event === undefined) continue;
    await eventStore.deleteMirroredEvent(event.id);
    writer.byHref.delete(href);
    deleted++;
  }

  const toFetch = listing.changed
    .filter((member) => writer.byHref.get(member.href)?.etag !== member.etag)
    .map((member) => member.href);
  const resources = toFetch.length === 0 ? [] : await multigetCalDav(creds, url, toFetch);
  for (const resource of resources) {
    await writer.write(resource, onProviderWon ?? (async () => undefined));
  }

  // #798: a quiet incremental sync keeps the old token, which stays valid, rather than write the
  // `calendar` row (a PowerSync operation) for nothing.
  const listed = listing.changed.length > 0 || listing.deleted.length > 0;
  if (listing.syncToken !== calendar.sync_token && (full || listed)) {
    await onSyncToken(listing.syncToken);
  }
  return {
    created: counts.created,
    updated: counts.updated,
    deleted,
    skippedInstances: counts.skipped,
    exceptions: counts.exceptions,
    providerWon: counts.providerWon,
    readOnlyProviderEventIds: new Set(),
    pulledIds,
  };
}

export async function pushCalDavCalendar(
  creds: CalDavCredentials,
  calendar: SyncCalendar,
  eventStore: EventStore,
  onPushed: (pushedAt: string) => Promise<void>,
  // The same sync's `pullCalDavCalendar(...).pulledIds` — never written straight back.
  pulledIds: Set<string> = new Set(),
  now: () => Date = () => new Date(),
  onProviderWon?: (eventId: string) => Promise<void>,
  // #486: the connection's own address — whose replies are said not to have gone.
  selfEmail?: string | null,
): Promise<PushSummary> {
  const summary: PushSummary = { pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 };
  if (!calendar.writable) return summary;

  const local = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id });
  const exceptions = await eventStore.listExceptions(local.map((event) => event.id));
  const changed = local.filter(
    (event) =>
      !pulledIds.has(event.id) &&
      (needsPush(event, calendar.pushed_at) ||
        exceptions.some(
          (row) =>
            row.event_id === event.id &&
            !pulledIds.has(row.id) &&
            needsPush(row, calendar.pushed_at),
        )),
  );
  const counts: Counts = { created: 0, updated: 0, exceptions: 0, skipped: 0, providerWon: 0 };
  const collection = calendar.provider_calendar_id.endsWith('/')
    ? calendar.provider_calendar_id
    : `${calendar.provider_calendar_id}/`;

  for (const event of changed) {
    const uid = event.uid ?? `${event.id}@kairos.app`;
    const ics = calendarToIcs(
      calendar.name,
      [{ ...event, uid }],
      now(),
      exceptions.filter((row) => row.event_id === event.id),
    );
    try {
      if (event.provider_event_id == null) {
        const href = new URL(`${randomUUID()}.ics`, collection).toString();
        const etag = await putCalDavResource(creds, href, ics, null);
        await eventStore.updateEvent(event.id, { provider_event_id: href, etag, uid });
        summary.pushed++;
        continue;
      }
      try {
        const etag = await putCalDavResource(
          creds,
          event.provider_event_id,
          ics,
          event.etag ?? '*',
        );
        await eventStore.updateEvent(event.id, { etag });
        summary.pushed++;
      } catch (err) {
        if (!(err instanceof PreconditionFailedError)) throw err;
        const fresh = await getCalDavResource(creds, event.provider_event_id);
        if (fresh === null) await eventStore.deleteMirroredEvent(event.id);
        else {
          // Read back in the event's own zone, as Google's 412 path does.
          await resourceWriter(calendar, event.tz, eventStore, local, new Set(), counts).write(
            fresh,
          );
        }
        summary.providerWon++;
        await onProviderWon?.(event.id);
      }
    } catch (err) {
      summary.failed++;
      console.error(
        `caldav-sync pushCalDavCalendar: calendar ${calendar.id} refused event ${event.id}: ` +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  // #486: a reply to an iCloud invitation isn't sent yet, and the user is told so (NFR-9).
  const replies = pendingReplies(
    local,
    await eventStore.listParticipants(local.map((event) => event.id)),
    calendar.pushed_at,
    pulledIds,
    selfEmail,
  );
  for (const { self } of replies) await settleReply(eventStore, self, CALDAV_NO_REPLY);

  // #798: as Google's: nothing pulled and nothing to push leaves `pushed_at` where it is.
  if (pulledIds.size > 0 || changed.length > 0 || replies.length > 0) {
    await onPushed(now().toISOString());
  }
  return summary;
}

/**
 * #285: tells the server what was deleted in Kairos since the last sync (see `tombstone-drain.ts`).
 * A deleted event's resource is deleted, `If-Match` its etag. One resource is a whole series, so an
 * occurrence put back is told by writing the series again as it now stands.
 */
export function drainCalDavTombstones(
  creds: CalDavCredentials,
  calendar: SyncCalendar,
  eventStore: EventStore,
  now: () => Date = () => new Date(),
): Promise<DrainSummary> {
  const tell = async (tombstone: ProviderTombstone, series: StoredEvent | undefined) => {
    if (series === undefined || tombstone.recurrence_id === null) {
      await deleteCalDavResource(creds, tombstone.provider_event_id, tombstone.etag);
      return;
    }
    const ics = calendarToIcs(
      calendar.name,
      [{ ...series, uid: series.uid ?? `${series.id}@kairos.app` }],
      now(),
      await eventStore.listExceptions([series.id]),
    );
    const etag = await putCalDavResource(
      creds,
      tombstone.provider_event_id,
      ics,
      series.etag ?? '*',
    );
    await eventStore.updateEvent(series.id, { etag });
    // A second occurrence of the same series writes against this new etag.
    series.etag = etag;
  };
  return drainTombstones(
    'caldav-sync',
    calendar,
    eventStore,
    tell,
    (err) => err instanceof CalDavAuthError,
  );
}
