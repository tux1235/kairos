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
  /** ADR-010. `null` means the event is drawn in its calendar's colour instead
   * (0006_event_uid_colour_tags.sql's `colour` column, same hex check as `calendar.colour`). */
  colour: string | null;
  /** ADR-010. No element is ever null or empty (0006's `event_tags_no_null_or_empty` check). */
  tags: string[];
  /** ADR-009's cross-provider identity key (the iCalendar UID). Optional/`null` for a purely
   * local event that has never been exported, invited, or synced from a provider. Not on the
   * public contract (openapi.yaml) — ADR-009: "not user-facing" — so `services/api`'s request
   * validation never reads it off a client body; only ICS import and #157's provider sync set
   * it. Omitted (rather than explicitly `null`) lets the column's own DB default apply. */
  uid?: string | null;
  /** Provider concurrency token (0001_init.sql's comment: "Providers are mirrored, not owned",
   * SSD §6.6). Set only by #157's sync engine on a row it created or pulled; `null` for a purely
   * local event. Never on the public contract — `services/api`'s `toPublicEvent` strips it. */
  etag?: string | null;
  /** The provider's own event id (0007_google_connection.sql) — how #157 addresses this row for
   * an update/delete, distinct from `uid`'s cross-provider identity role (ADR-009). Never on the
   * public contract. */
  provider_event_id?: string | null;
}

/** A partial update. `calendar_id` is deliberately not patchable — moving an event between
 * calendars is a different operation (and a different RLS check) from editing it in place. */
export type EventPatch = Partial<Omit<EventInput, 'calendar_id'>>;

export interface StoredEvent extends EventInput {
  id: string;
  /** Never in a write payload — DB-managed (0007's `event_set_updated_at` trigger). #157's push
   * sweep compares this against `calendar.pushed_at` to find locally-changed rows; optional
   * because the in-memory dev store doesn't simulate the trigger's clock. */
  updated_at?: string;
}

/** ADR-008 decision 3 (`EventOverride` in openapi.yaml): one occurrence's own fields — only those
 * that differ from its series. Never `rrule` or `calendar_id`. */
export type EventOverride = Partial<
  Pick<
    EventInput,
    | 'title'
    | 'start_utc'
    | 'end_utc'
    | 'tz'
    | 'all_day'
    | 'location'
    | 'notes'
    | 'url'
    | 'busy_status'
    | 'alerts'
    | 'alarm'
  >
>;

/** One `event_exception` row (0001, 0005, 0010): an occurrence of a series that was cancelled, or
 * that carries an override — never both, never neither (0005's check). */
export type ExceptionInput = {
  event_id: string;
  /** The UTC instant the series would have put this occurrence at (RFC 5545 `RECURRENCE-ID`). */
  recurrence_id: string;
  /** The provider's own id for this one occurrence (0010). Never on the public contract. */
  provider_event_id?: string | null;
  /** This occurrence's provider concurrency token (0010). Never on the public contract. */
  etag?: string | null;
} & (
  | { cancelled: true; override_payload: null }
  | { cancelled: false; override_payload: EventOverride }
);

export type StoredException = ExceptionInput & {
  id: string;
  /** DB-managed (0010's trigger); what a push compares against `calendar.pushed_at`. */
  updated_at?: string;
};

/** One invitee of an event (`participant`, 0001) — FR-8. `user_id` stays whatever it was; a
 * provider knows invitees by address only. */
export interface ParticipantInput {
  email: string;
  role: 'organiser' | 'required' | 'optional';
  rsvp_status: 'needs_action' | 'accepted' | 'declined' | 'tentative';
  /** #161 (0012): the new time this attendee proposed (iTIP COUNTER), both or neither. Left out,
   * a write keeps what is stored; `null` clears it. Only Microsoft Graph carries one. */
  proposed_start_utc?: string | null;
  proposed_end_utc?: string | null;
}

export interface StoredParticipant extends ParticipantInput {
  id: string;
  event_id: string;
  /** When the invitation was added — what a push compares against `pushed_at` (#161). */
  created_at?: string;
  /** #486 (0025): when the row last changed — a newer one than `pushed_at` on the user's own row
   * is a reply not yet sent. */
  updated_at?: string;
  /** #486: why the provider did not take the user's last reply; `null` once it did. */
  reply_error?: string | null;
}

/** #285 (0012): a mirrored event deleted in Kairos, or one occurrence put back to its series, that
 * the provider has not been told about yet. Written by the database's delete triggers, never by
 * a caller; drained by the sync before its next pull. */
export interface ProviderTombstone {
  id: string;
  calendar_id: string;
  /** The deleted event's provider id, or for an occurrence its series'. */
  provider_event_id: string;
  etag: string | null;
  /** Set only for an occurrence: its (still present) series and which occurrence. */
  event_id: string | null;
  recurrence_id: string | null;
  /** The provider's own id for that occurrence, when a push or pull recorded one (0010). */
  instance_id: string | null;
}

/** A calendar mirrored from a remote ICS feed (0011, #160) and its refresh state. */
export interface FeedCalendar {
  id: string;
  name: string;
  feed_url: string;
  feed_etag: string | null;
  feed_last_modified: string | null;
  /** The last refresh attempt, successful or not — what the refresh loop schedules from. */
  feed_refreshed_at: string | null;
  /** The last attempt's failure; `null` after a success. Replicates for the client to surface. */
  feed_error: string | null;
  /** The owner's `home_tz`: resolves a feed's all-day and floating-time events, the same answer
   * a file import gives (`icsToEvents`' `defaultTz`), on every refresh rather than only the first. */
  home_tz: string;
}

/** One refresh's outcome. A failure leaves `etag`/`lastModified` out, keeping the last good ones. */
export interface FeedRefresh {
  etag?: string | null;
  lastModified?: string | null;
  error: string | null;
  refreshedAt: string;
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
  /** A user's delete. On a mirrored calendar it leaves a tombstone (#285) for the sync. */
  deleteEvent(id: string): Promise<EventResult<void>>;
  /** #285: the sync's own delete — the provider already deleted it, so no tombstone. */
  deleteMirroredEvent(id: string): Promise<EventResult<void>>;
  /** #205: the exceptions of these series. Nothing reads them over REST — the client has them
   * over PowerSync — so this and the two below serve provider sync and ICS (#159, #223). */
  listExceptions(eventIds: string[]): Promise<StoredException[]>;
  /** Creates or replaces the one row for `(event_id, recurrence_id)`. */
  upsertException(input: ExceptionInput): Promise<EventResult<StoredException>>;
  deleteException(id: string): Promise<EventResult<void>>;
  /** #285: the sync's own delete of an occurrence row — no tombstone. */
  deleteMirroredException(id: string): Promise<EventResult<void>>;
  /** #285: what this calendar's provider has yet to be told, oldest first. */
  listTombstones(calendarId: string): Promise<ProviderTombstone[]>;
  deleteTombstone(id: string): Promise<void>;
  /** #160: a new read-only `ics` calendar owned by the caller. */
  createFeedCalendar(input: {
    name: string;
    feedUrl: string;
    /** Whether it is drawn as an overlay (0026, #655). */
    overlay: boolean;
  }): Promise<SeedCalendar>;
  /** Every feed calendar the caller can see — every user's under the service role (the sweep). */
  listFeedCalendars(): Promise<FeedCalendar[]>;
  recordFeedRefresh(calendarId: string, refresh: FeedRefresh): Promise<void>;
  /** #161: the invitees of these events. */
  listParticipants(eventIds: string[]): Promise<StoredParticipant[]>;
  /** #161: makes an event's invitees exactly `participants`, keyed by address. An existing row
   * keeps its id, `created_at` and role, and takes the new `rsvp_status` only: 0003's trigger lets
   * a non-owner (the sync sweep) change nothing else, and a provider's reply is what changes. */
  setParticipants(eventId: string, participants: ParticipantInput[]): Promise<void>;
  /** #486: the outcome of sending the user's reply — `null` when the provider took it. */
  recordReply(participantId: string, error: string | null): Promise<void>;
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
