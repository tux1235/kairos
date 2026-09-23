import { randomUUID } from 'node:crypto';
import type { SeedCalendar, SeedEvent } from './seed.js';
import {
  overlapsRange,
  type EventInput,
  type EventStore,
  type StoredEvent,
} from './event-store.js';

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
      return { ok: true, value: undefined };
    },
  };
}
