import { randomUUID } from 'node:crypto';
import type { SeedCalendar, SeedEvent } from './seed.js';
import {
  overlapsRange,
  type EventInput,
  type EventStore,
  type ExceptionInput,
  type FeedCalendar,
  type ProviderTombstone,
  type StoredParticipant,
  type StoredEvent,
  type StoredException,
} from './event-store.js';

/** 0005's `event_exception_cancelled_xor_override`, which Postgres enforces live. */
function assertCancelledXorOverride(input: ExceptionInput): void {
  const hasOverride =
    input.override_payload !== null && Object.keys(input.override_payload).length > 0;
  if (input.cancelled === hasOverride) {
    throw new Error('event_exception must be cancelled xor override (0005)');
  }
}

/**
 * An in-process event store, seeded from `@kairos/db`'s fixture data.
 *
 * This is the data layer `services/api` falls back to when no Supabase project is configured —
 * the default for local dev (`pnpm dev`) and for tests. It gives Dev A's editor somewhere real
 * to write during P1 without a live Postgres project or auth; nothing survives a process
 * restart. `createSupabaseEventStore` is the persistent, RLS-enforced replacement, used once
 * `SUPABASE_URL`/`SUPABASE_ANON_KEY` are set (see `services/api`'s `buildApp`).
 *
 * `updated_at` is simulated here the same way 0007's `event_set_updated_at` trigger behaves live
 * — set on creation, bumped on every update — so #157's push sweep (`needsPush`, which compares
 * it against `calendar.pushed_at`) has something real to test against in this store too, not just
 * against Postgres.
 */
export function createInMemoryEventStore(
  calendars: SeedCalendar[],
  events: SeedEvent[],
  now: () => Date = () => new Date(),
): EventStore {
  // A copy: `createFeedCalendar` adds to it, and the seed array is shared module state.
  const calendarList = [...calendars];
  const calendarIds = new Set(calendarList.map((calendar) => calendar.id));
  const feeds = new Map<string, FeedCalendar>();
  const participants = new Map<string, StoredParticipant>();
  const store = new Map<string, StoredEvent>(
    events.map((event) => [
      event.id,
      {
        ...event,
        notes: null,
        url: null,
        alerts: [],
        alarm: false,
        colour: null,
        tags: [],
        uid: null,
        etag: null,
        provider_event_id: null,
        updated_at: now().toISOString(),
      },
    ]),
  );

  const exceptions = new Map<string, StoredException>();
  const tombstones: ProviderTombstone[] = [];

  // 0012's triggers: only a calendar with an account (a provider source; a feed has none).
  const isMirrored = (calendarId: string) =>
    ['google', 'microsoft', 'caldav'].includes(
      calendarList.find((calendar) => calendar.id === calendarId)?.source ?? '',
    );

  function removeEvent(id: string, tombstone: boolean): boolean {
    const event = store.get(id);
    if (!event) return false;
    store.delete(id);
    // `on delete cascade`, as 0001 declares it. The series is gone by the time its occurrences'
    // triggers run, so they leave no tombstone of their own.
    for (const [exceptionId, exception] of exceptions) {
      if (exception.event_id === id) exceptions.delete(exceptionId);
    }
    if (tombstone && event.provider_event_id != null && isMirrored(event.calendar_id)) {
      tombstones.push({
        id: randomUUID(),
        calendar_id: event.calendar_id,
        provider_event_id: event.provider_event_id,
        etag: event.etag ?? null,
        event_id: null,
        recurrence_id: null,
        instance_id: null,
      });
    }
    return true;
  }

  function removeException(id: string, tombstone: boolean): boolean {
    const exception = exceptions.get(id);
    if (!exception) return false;
    exceptions.delete(id);
    const series = store.get(exception.event_id);
    if (tombstone && series?.provider_event_id != null && isMirrored(series.calendar_id)) {
      tombstones.push({
        id: randomUUID(),
        calendar_id: series.calendar_id,
        provider_event_id: series.provider_event_id,
        etag: null,
        event_id: series.id,
        recurrence_id: exception.recurrence_id,
        instance_id: exception.provider_event_id ?? null,
      });
    }
    return true;
  }

  return {
    async listCalendars() {
      return calendarList;
    },

    async listEvents({ from, to, calendarId }) {
      const fromMs = Date.parse(from);
      const toMs = Date.parse(to);
      return [...store.values()].filter((event) => {
        if (calendarId !== undefined && event.calendar_id !== calendarId) return false;
        return overlapsRange(event, fromMs, toMs);
      });
    },

    async createEvent(input: EventInput) {
      if (!calendarIds.has(input.calendar_id)) return { ok: false, error: 'invalid_calendar' };
      const saved: StoredEvent = { ...input, id: randomUUID(), updated_at: now().toISOString() };
      store.set(saved.id, saved);
      return { ok: true, value: saved };
    },

    async updateEvent(id, patch) {
      const existing = store.get(id);
      if (!existing) return { ok: false, error: 'not_found' };
      const saved: StoredEvent = { ...existing, ...patch, updated_at: now().toISOString() };
      if (Date.parse(saved.end_utc) < Date.parse(saved.start_utc)) {
        return { ok: false, error: 'invalid_range' };
      }
      store.set(id, saved);
      return { ok: true, value: saved };
    },

    async deleteEvent(id) {
      return removeEvent(id, true)
        ? { ok: true, value: undefined }
        : { ok: false, error: 'not_found' };
    },

    async deleteMirroredEvent(id) {
      return removeEvent(id, false)
        ? { ok: true, value: undefined }
        : { ok: false, error: 'not_found' };
    },

    async listExceptions(eventIds) {
      const wanted = new Set(eventIds);
      return [...exceptions.values()].filter((exception) => wanted.has(exception.event_id));
    },

    async upsertException(input) {
      assertCancelledXorOverride(input);
      if (!store.has(input.event_id)) return { ok: false, error: 'not_found' };
      const at = Date.parse(input.recurrence_id);
      const existing = [...exceptions.values()].find(
        (exception) =>
          exception.event_id === input.event_id && Date.parse(exception.recurrence_id) === at,
      );
      const saved: StoredException = {
        ...input,
        recurrence_id: new Date(at).toISOString(),
        id: existing?.id ?? randomUUID(),
        updated_at: now().toISOString(),
      };
      exceptions.set(saved.id, saved);
      return { ok: true, value: saved };
    },

    async deleteException(id) {
      return removeException(id, true)
        ? { ok: true, value: undefined }
        : { ok: false, error: 'not_found' };
    },

    async deleteMirroredException(id) {
      return removeException(id, false)
        ? { ok: true, value: undefined }
        : { ok: false, error: 'not_found' };
    },

    async listTombstones(calendarId) {
      return tombstones.filter((tombstone) => tombstone.calendar_id === calendarId);
    },

    async deleteTombstone(id) {
      const index = tombstones.findIndex((tombstone) => tombstone.id === id);
      if (index !== -1) tombstones.splice(index, 1);
    },

    async createFeedCalendar({ name, feedUrl, overlay }) {
      const calendar: SeedCalendar = {
        id: randomUUID(),
        owner_id: calendarList[0]?.owner_id ?? 'dev-user',
        source: 'ics',
        name,
        colour: '#3B82F6',
        visible: true,
        writable: false,
        overlay,
      };
      calendarList.push(calendar);
      calendarIds.add(calendar.id);
      feeds.set(calendar.id, {
        id: calendar.id,
        name,
        feed_url: feedUrl,
        feed_etag: null,
        feed_last_modified: null,
        feed_refreshed_at: null,
        feed_error: null,
        // The dev store has no profile to read one from.
        home_tz: 'UTC',
      });
      return calendar;
    },

    async listFeedCalendars() {
      return [...feeds.values()];
    },

    async listParticipants(eventIds) {
      const wanted = new Set(eventIds);
      return [...participants.values()].filter((p) => wanted.has(p.event_id));
    },

    async setParticipants(eventId, next) {
      const keep = new Set(next.map((p) => p.email.toLowerCase()));
      for (const [id, p] of participants) {
        if (p.event_id === eventId && !keep.has(p.email.toLowerCase())) participants.delete(id);
      }
      for (const input of next) {
        const existing = [...participants.values()].find(
          (p) => p.event_id === eventId && p.email.toLowerCase() === input.email.toLowerCase(),
        );
        if (existing) {
          const before = JSON.stringify([
            existing.rsvp_status,
            existing.proposed_start_utc,
            existing.proposed_end_utc,
          ]);
          existing.rsvp_status = input.rsvp_status;
          if (input.proposed_start_utc !== undefined) {
            existing.proposed_start_utc = input.proposed_start_utc;
            existing.proposed_end_utc = input.proposed_end_utc ?? null;
          }
          // 0025's trigger: only a write that changes the row bumps it.
          const after = JSON.stringify([
            existing.rsvp_status,
            existing.proposed_start_utc,
            existing.proposed_end_utc,
          ]);
          if (after !== before) existing.updated_at = now().toISOString();
        } else {
          const id = randomUUID();
          const stamp = now().toISOString();
          participants.set(id, {
            ...input,
            id,
            event_id: eventId,
            created_at: stamp,
            updated_at: stamp,
          });
        }
      }
    },

    async recordReply(participantId, error) {
      const row = participants.get(participantId);
      if (row) Object.assign(row, { reply_error: error, updated_at: now().toISOString() });
    },

    async recordFeedRefresh(calendarId, refresh) {
      const feed = feeds.get(calendarId);
      if (!feed) return;
      if (refresh.etag !== undefined) feed.feed_etag = refresh.etag;
      if (refresh.lastModified !== undefined) feed.feed_last_modified = refresh.lastModified;
      feed.feed_error = refresh.error;
      feed.feed_refreshed_at = refresh.refreshedAt;
    },
  };
}
