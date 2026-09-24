import { randomUUID } from 'node:crypto';
import type { SeedCalendar, SeedEvent } from './seed.js';
import {
  overlapsRange,
  type EventInput,
  type EventStore,
  type ExceptionInput,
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
  const calendarIds = new Set(calendars.map((calendar) => calendar.id));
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

  return {
    async listCalendars() {
      return calendars;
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
      if (!store.has(id)) return { ok: false, error: 'not_found' };
      store.delete(id);
      // `on delete cascade`, as 0001 declares it.
      for (const [exceptionId, exception] of exceptions) {
        if (exception.event_id === id) exceptions.delete(exceptionId);
      }
      return { ok: true, value: undefined };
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
      if (!exceptions.delete(id)) return { ok: false, error: 'not_found' };
      return { ok: true, value: undefined };
    },
  };
}
