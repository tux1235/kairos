import type { SeedCalendar } from './seed.js';

/** The writable fields of an event (SSD §6.4) — everything `create` needs. */
export interface EventInput {
  calendar_id: string;
  title: string;
  start_utc: string;
  end_utc: string;
  tz: string;
  all_day: boolean;
  rrule: string | null;
  location: string | null;
  notes: string | null;
  url: string | null;
  busy_status: 'busy' | 'free' | 'tentative';
  /** ADR-008: signed minutes before `start_utc`, matching packages/ui's alerts.ts. No element is
   * ever null (0005_reminders_and_overrides.sql's `event_alerts_no_nulls` check). */
  alerts: number[];
  /** ADR-008. Android-only; the client ignores it elsewhere. */
  alarm: boolean;
}

/** A partial update. `calendar_id` is deliberately not patchable — moving an event between
 * calendars is a different operation (and a different RLS check) from editing it in place. */
export type EventPatch = Partial<Omit<EventInput, 'calendar_id'>>;

export interface StoredEvent extends EventInput {
  id: string;
}

export interface EventRange {
  /** UTC instant, inclusive. */
  from: string;
  /** UTC instant, exclusive. */
  to: string;
  calendarId?: string;
}

/**
 * `not_found` covers both "no such row" and "a row that isn't yours" — RLS makes the two
 * indistinguishable on purpose, and this store keeps that guarantee rather than leaking
 * existence through a 403 (see `createSupabaseEventStore`). `invalid_calendar` is the create-time
 * version of the same thing: the given `calendar_id` doesn't exist, or isn't the caller's.
 * `invalid_range` is a patch whose merged result would end before it starts — `EventPatch` lets a
 * caller send only one of `start_utc`/`end_utc`, so this can only be caught once merged against
 * the stored row, which is why it lives here rather than in the API's body-shape validation.
 */
export type EventStoreErrorKind = 'not_found' | 'invalid_calendar' | 'invalid_range';

export type EventResult<T> = { ok: true; value: T } | { ok: false; error: EventStoreErrorKind };

/**
 * The data layer `services/api` writes events through. Two implementations exist: an in-memory
 * one (`createInMemoryEventStore`) for local dev and tests, and a Supabase-backed one
 * (`createSupabaseEventStore`) for a configured project — `services/api` picks between them per
 * request. Event CRUD is FR-3; this interface is what unblocks the editor's persistence
 * (`apps/mobile/src/calendar-store.ts`), which is Dev A's stream to consume, not this file's.
 */
export interface EventStore {
  listCalendars(): Promise<SeedCalendar[]>;
  listEvents(range: EventRange): Promise<StoredEvent[]>;
  createEvent(input: EventInput): Promise<EventResult<StoredEvent>>;
  updateEvent(id: string, patch: EventPatch): Promise<EventResult<StoredEvent>>;
  deleteEvent(id: string): Promise<EventResult<void>>;
}

/** A series master's own end never bounds it — recurrence is expanded client-side (FR-5). */
export function overlapsRange(
  event: { start_utc: string; end_utc: string; rrule: string | null },
  fromMs: number,
  toMs: number,
): boolean {
  if (event.rrule !== null) return true;
  return Date.parse(event.start_utc) < toMs && Date.parse(event.end_utc) > fromMs;
}
