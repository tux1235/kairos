import { createClient } from '@supabase/supabase-js';
import type { SeedCalendar } from './seed.js';
import {
  overlapsRange,
  type EventInput,
  type EventStore,
  type FeedCalendar,
  type ProviderTombstone,
  type StoredEvent,
  type StoredParticipant,
  type StoredException,
} from './event-store.js';
import { subjectFromToken } from './supabase-connection-store.js';

const CALENDAR_COLUMNS = 'id, owner_id, source, name, colour, visible, writable, overlay';
const EVENT_COLUMNS =
  'id, calendar_id, title, start_utc, end_utc, tz, all_day, rrule, location, notes, url, busy_status, alerts, alarm, colour, tags, uid, etag, provider_event_id, updated_at';

const FEED_COLUMNS =
  'id, owner_id, name, feed_url, feed_etag, feed_last_modified, feed_refreshed_at, feed_error';

// One literal: supabase-js reads the column list's type from it.
const PARTICIPANT_COLUMNS =
  'id, event_id, email, role, rsvp_status, created_at, proposed_start_utc, proposed_end_utc, updated_at, reply_error';

const TOMBSTONE_COLUMNS =
  'id, calendar_id, provider_event_id, etag, event_id, recurrence_id, instance_id';

const EXCEPTION_COLUMNS =
  'id, event_id, recurrence_id, cancelled, override_payload, provider_event_id, etag, updated_at';

/**
 * #795: how many ids one `in.(…)` filter carries. PostgREST echoes the query back in
 * `Content-Location`, and Node refuses a response whose headers pass 16 KB, which a list of
 * ~390 UUIDs reaches. 200 keeps each request near 8 KB.
 */
const IN_LIST_BATCH = 200;

function inBatches(ids: string[]): string[][] {
  const batches = [];
  for (let start = 0; start < ids.length; start += IN_LIST_BATCH) {
    batches.push(ids.slice(start, start + IN_LIST_BATCH));
  }
  return batches;
}

/** Postgres spells a `timestamptz` `2026-09-17T10:00:00+00:00`; everything else here uses ISO. */
function normaliseException(row: StoredException): StoredException {
  return { ...row, recurrence_id: new Date(Date.parse(row.recurrence_id)).toISOString() };
}

/** Postgres spells an instant its own way (`+00:00`), so compare instants, not strings. */
function sameInstant(a: string | null | undefined, b: string | null): boolean {
  if (a == null || b === null) return (a ?? null) === b;
  return Date.parse(a) === Date.parse(b);
}

/** Postgres error codes RLS/constraints raise that this store treats as "not your calendar". */
const CALENDAR_REJECTED_CODES = new Set([
  '42501', // insufficient_privilege — the `with check` on `event_all_via_calendar` failed.
  '23503', // foreign_key_violation — calendar_id doesn't exist at all.
]);

// check_violation — `event_ends_after_it_starts` (0001_init.sql). A patch carrying only one of
// start_utc/end_utc merges against the stored row inside Postgres itself, so this is the only
// point where an out-of-order result can be caught.
const CHECK_VIOLATION_CODE = '23514';

/**
 * A Supabase-backed event store, scoped to one signed-in user's access token.
 *
 * Every query runs through PostgREST carrying the caller's JWT, never the anon key alone, so Row
 * Level Security (`0002_rls_policies.sql`) is the actual authorisation boundary (SSD §12.2) —
 * this file trusts Postgres, it does not re-implement its checks. A write to a calendar the
 * caller doesn't own is indistinguishable from a write to one that doesn't exist: RLS makes the
 * row invisible, and reporting `forbidden` instead of `not_found` would leak more than the 404
 * a caller already gets.
 */
export function createSupabaseEventStore(
  url: string,
  anonKey: string,
  accessToken: string,
): EventStore {
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  async function listParticipants(eventIds: string[]): Promise<StoredParticipant[]> {
    const participants: StoredParticipant[] = [];
    for (const batch of inBatches(eventIds)) {
      const { data, error } = await client
        .from('participant')
        .select(PARTICIPANT_COLUMNS)
        .in('event_id', batch);
      if (error) throw new Error(error.message);
      participants.push(...((data ?? []) as StoredParticipant[]));
    }
    return participants;
  }

  /** #285: 0012's `delete_mirrored_*`, which delete without leaving a tombstone. */
  async function deleteMirrored(
    fn: 'delete_mirrored_event' | 'delete_mirrored_exception',
    id: string,
  ): Promise<{ ok: true; value: undefined } | { ok: false; error: 'not_found' }> {
    const { data, error } = await client.rpc(fn, { target: id });
    if (error) throw new Error(error.message);
    return data === true ? { ok: true, value: undefined } : { ok: false, error: 'not_found' };
  }

  async function listExceptions(eventIds: string[]): Promise<StoredException[]> {
    const exceptions: StoredException[] = [];
    for (const batch of inBatches(eventIds)) {
      const { data, error } = await client
        .from('event_exception')
        .select(EXCEPTION_COLUMNS)
        .in('event_id', batch);
      if (error) throw new Error(error.message);
      exceptions.push(...((data ?? []) as StoredException[]).map(normaliseException));
    }
    return exceptions;
  }

  return {
    async listCalendars() {
      const { data, error } = await client.from('calendar').select(CALENDAR_COLUMNS);
      if (error) throw new Error(error.message);
      return (data ?? []) as SeedCalendar[];
    },

    async listEvents({ from, to, calendarId }) {
      let query = client.from('event').select(EVENT_COLUMNS);
      if (calendarId !== undefined) query = query.eq('calendar_id', calendarId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const fromMs = Date.parse(from);
      const toMs = Date.parse(to);
      return ((data ?? []) as StoredEvent[]).filter((event) => overlapsRange(event, fromMs, toMs));
    },

    async createEvent(input: EventInput) {
      const { data, error } = await client
        .from('event')
        .insert(input)
        .select(EVENT_COLUMNS)
        .single();
      if (error) {
        if (CALENDAR_REJECTED_CODES.has(error.code))
          return { ok: false, error: 'invalid_calendar' };
        throw new Error(error.message);
      }
      return { ok: true, value: data as StoredEvent };
    },

    async updateEvent(id, patch) {
      const { data, error } = await client
        .from('event')
        .update(patch)
        .eq('id', id)
        .select(EVENT_COLUMNS);
      if (error) {
        if (error.code === CHECK_VIOLATION_CODE) return { ok: false, error: 'invalid_range' };
        throw new Error(error.message);
      }
      const [row] = (data ?? []) as StoredEvent[];
      if (!row) return { ok: false, error: 'not_found' };
      return { ok: true, value: row };
    },

    async deleteEvent(id) {
      const { data, error } = await client.from('event').delete().eq('id', id).select('id');
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) return { ok: false, error: 'not_found' };
      return { ok: true, value: undefined };
    },

    deleteMirroredEvent: (id) => deleteMirrored('delete_mirrored_event', id),

    listExceptions,

    async upsertException(input) {
      // Matched in code rather than with `.eq('recurrence_id', …)`: the instant is the key, and
      // two spellings of one instant must find the same row.
      const at = Date.parse(input.recurrence_id);
      const existing = (await listExceptions([input.event_id])).find(
        (row) => Date.parse(row.recurrence_id) === at,
      );
      const row: Record<string, unknown> = { ...input, recurrence_id: new Date(at).toISOString() };
      const { data, error } =
        existing === undefined
          ? await client.from('event_exception').insert(row).select(EXCEPTION_COLUMNS).single()
          : await client
              .from('event_exception')
              .update(row)
              .eq('id', existing.id)
              .select(EXCEPTION_COLUMNS)
              .single();
      if (error) {
        if (CALENDAR_REJECTED_CODES.has(error.code)) return { ok: false, error: 'not_found' };
        throw new Error(error.message);
      }
      return { ok: true, value: normaliseException(data as StoredException) };
    },

    async deleteException(id) {
      const { data, error } = await client
        .from('event_exception')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) return { ok: false, error: 'not_found' };
      return { ok: true, value: undefined };
    },

    deleteMirroredException: (id) => deleteMirrored('delete_mirrored_exception', id),

    async listTombstones(calendarId) {
      const { data, error } = await client
        .from('provider_tombstone')
        .select(TOMBSTONE_COLUMNS)
        .eq('calendar_id', calendarId)
        .order('created_at');
      if (error) throw new Error(error.message);
      return ((data ?? []) as ProviderTombstone[]).map((row) => ({
        ...row,
        recurrence_id:
          row.recurrence_id === null ? null : new Date(Date.parse(row.recurrence_id)).toISOString(),
      }));
    },

    async deleteTombstone(id) {
      const { error } = await client.from('provider_tombstone').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },

    async createFeedCalendar({ name, feedUrl, overlay }) {
      const { data, error } = await client
        .from('calendar')
        .insert({
          owner_id: subjectFromToken(accessToken),
          source: 'ics',
          name,
          writable: false,
          overlay,
          feed_url: feedUrl,
        })
        .select(CALENDAR_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return data as SeedCalendar;
    },

    async listFeedCalendars() {
      const { data, error } = await client
        .from('calendar')
        .select(FEED_COLUMNS)
        .eq('source', 'ics');
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as (Omit<FeedCalendar, 'home_tz'> & { owner_id: string })[];
      if (rows.length === 0) return [];
      const { data: owners, error: ownersError } = await client
        .from('app_user')
        .select('id, home_tz')
        .in('id', [...new Set(rows.map((row) => row.owner_id))]);
      if (ownersError) throw new Error(ownersError.message);
      const zones = new Map(
        ((owners ?? []) as { id: string; home_tz: string }[]).map((o) => [o.id, o.home_tz]),
      );
      return rows.map(({ owner_id: ownerId, ...row }) => ({
        ...row,
        home_tz: zones.get(ownerId) ?? 'UTC',
      }));
    },

    listParticipants,

    async setParticipants(eventId, next) {
      const existing = await listParticipants([eventId]);
      const byEmail = new Map(existing.map((p) => [p.email.toLowerCase(), p]));
      const keep = new Set(next.map((p) => p.email.toLowerCase()));
      for (const row of existing.filter((p) => !keep.has(p.email.toLowerCase()))) {
        const { error } = await client.from('participant').delete().eq('id', row.id);
        if (error) throw new Error(error.message);
      }
      for (const input of next) {
        const row = byEmail.get(input.email.toLowerCase());
        // 0003 lets a non-owner (the sweep) change the reply and, since 0012, the proposal only.
        const patch: Record<string, unknown> = {};
        if (row !== undefined && row.rsvp_status !== input.rsvp_status) {
          patch.rsvp_status = input.rsvp_status;
        }
        if (
          row !== undefined &&
          input.proposed_start_utc !== undefined &&
          (!sameInstant(row.proposed_start_utc, input.proposed_start_utc) ||
            !sameInstant(row.proposed_end_utc, input.proposed_end_utc ?? null))
        ) {
          patch.proposed_start_utc = input.proposed_start_utc;
          patch.proposed_end_utc = input.proposed_end_utc ?? null;
        }
        const { error } =
          row === undefined
            ? await client.from('participant').insert({ ...input, event_id: eventId })
            : Object.keys(patch).length === 0
              ? { error: null }
              : await client.from('participant').update(patch).eq('id', row.id);
        if (error) throw new Error(error.message);
      }
    },

    async recordReply(participantId, replyError) {
      const { error } = await client
        .from('participant')
        .update({ reply_error: replyError })
        .eq('id', participantId);
      if (error) throw new Error(error.message);
    },

    async recordFeedRefresh(calendarId, refresh) {
      const patch: Record<string, unknown> = {
        feed_error: refresh.error,
        feed_refreshed_at: refresh.refreshedAt,
      };
      if (refresh.etag !== undefined) patch.feed_etag = refresh.etag;
      if (refresh.lastModified !== undefined) patch.feed_last_modified = refresh.lastModified;
      const { error } = await client.from('calendar').update(patch).eq('id', calendarId);
      if (error) throw new Error(error.message);
    },
  };
}
