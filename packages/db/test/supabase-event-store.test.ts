import { afterEach, describe, expect, it } from 'vitest';
import { createSupabaseEventStore } from '../src/supabase-event-store.js';
import { startFakePostgrest, makeTestToken, type FakePostgrest } from './helpers/fake-postgrest.js';

const userA = 'user-a';
const userB = 'user-b';

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

async function setUp() {
  fake = await startFakePostgrest(
    [
      {
        id: 'cal-a',
        owner_id: userA,
        source: 'local',
        name: 'A',
        colour: '#111111',
        visible: true,
        writable: true,
      },
      {
        id: 'cal-b',
        owner_id: userB,
        source: 'local',
        name: 'B',
        colour: '#222222',
        visible: true,
        writable: true,
      },
    ],
    [
      {
        id: 'ev-a',
        calendar_id: 'cal-a',
        title: "A's event",
        start_utc: '2026-09-10T10:00:00.000Z',
        end_utc: '2026-09-10T10:30:00.000Z',
        tz: 'Europe/Zagreb',
        all_day: false,
        rrule: null,
        location: null,
        notes: null,
        url: null,
        busy_status: 'busy',
      },
      {
        id: 'ev-b',
        calendar_id: 'cal-b',
        title: "B's event",
        start_utc: '2026-09-10T11:00:00.000Z',
        end_utc: '2026-09-10T11:30:00.000Z',
        tz: 'Europe/Zagreb',
        all_day: false,
        rrule: null,
        location: null,
        notes: null,
        url: null,
        busy_status: 'busy',
      },
    ],
  );
  return fake;
}

function draft(calendarId: string) {
  return {
    calendar_id: calendarId,
    title: 'New event',
    start_utc: '2026-09-20T09:00:00.000Z',
    end_utc: '2026-09-20T09:30:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: null,
    location: null,
    notes: null,
    url: null,
    busy_status: 'busy' as const,
    alerts: [],
    alarm: false,
    colour: null,
    tags: [],
  };
}

describe('createSupabaseEventStore', () => {
  it("only lists the caller's own calendars — RLS scoping, not a client-side filter", async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    const calendars = await store.listCalendars();
    expect(calendars.map((c) => c.id)).toEqual(['cal-a']);
  });

  it('only lists events under calendars the caller owns', async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    const events = await store.listEvents({
      from: '2026-09-01T00:00:00Z',
      to: '2026-09-30T00:00:00Z',
    });
    expect(events.map((e) => e.id)).toEqual(['ev-a']);
  });

  it('creates an event into a calendar the caller owns', async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    const result = await store.createEvent(draft('cal-a'));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.value.title).toBe('New event');
  });

  it("rejects creating an event in another user's calendar (RLS with-check)", async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    const result = await store.createEvent(draft('cal-b'));
    expect(result).toEqual({ ok: false, error: 'invalid_calendar' });
  });

  it('updates an event the caller owns', async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    const result = await store.updateEvent('ev-a', { title: 'Renamed' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.value.title).toBe('Renamed');
  });

  it('rejects a one-sided end_utc patch that would land before the stored start_utc — the DB check constraint, mapped', async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    // ev-a starts 10:00; only end_utc is patched, so this can only be caught once merged
    // against the stored row, which is Postgres's job here, not this store's.
    const result = await store.updateEvent('ev-a', { end_utc: '2026-09-10T09:00:00.000Z' });
    expect(result).toEqual({ ok: false, error: 'invalid_range' });
  });

  it("reports not_found when updating another user's event — RLS hides it, never a 403", async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    const result = await store.updateEvent('ev-b', { title: 'Hijacked' });
    expect(result).toEqual({ ok: false, error: 'not_found' });
  });

  it('deletes an event the caller owns', async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    expect(await store.deleteEvent('ev-a')).toEqual({ ok: true, value: undefined });
  });

  it("reports not_found when deleting another user's event", async () => {
    const server = await setUp();
    const store = createSupabaseEventStore(server.url, 'anon-key', makeTestToken(userA));
    expect(await store.deleteEvent('ev-b')).toEqual({ ok: false, error: 'not_found' });
  });
});

describe('createSupabaseEventStore exceptions (#205)', () => {
  it("upserts, lists and deletes exceptions, and never sees another user's", async () => {
    await setUp();
    fake!.exceptions.push({
      id: 'ex-b',
      event_id: 'ev-b',
      recurrence_id: '2026-09-17T11:00:00+00:00',
      cancelled: true,
      override_payload: null,
    });
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    const created = await store.upsertException({
      event_id: 'ev-a',
      recurrence_id: '2026-09-17T10:00:00.000Z',
      cancelled: false,
      override_payload: { title: 'Moved' },
    });
    expect(created.ok).toBe(true);
    // Postgres hands a timestamptz back as `+00:00`; the same occurrence must update in place.
    fake!.exceptions[1]!.recurrence_id = '2026-09-17T10:00:00+00:00';
    const replaced = await store.upsertException({
      event_id: 'ev-a',
      recurrence_id: '2026-09-17T10:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    expect(replaced.ok && created.ok && replaced.value.id === created.value.id).toBe(true);

    const listed = await store.listExceptions(['ev-a', 'ev-b']);
    expect(listed.map((row) => row.event_id)).toEqual(['ev-a']);
    expect(listed[0]!.recurrence_id).toBe('2026-09-17T10:00:00.000Z');
    expect(listed[0]!.cancelled).toBe(true);

    expect((await store.deleteException(listed[0]!.id)).ok).toBe(true);
    expect((await store.deleteException('ex-b')).ok).toBe(false);
    expect(fake!.exceptions.map((row) => row.id)).toEqual(['ex-b']);
  });
});

describe('createSupabaseEventStore reads by a long list of event ids (#795)', () => {
  // PostgREST echoes the query in `Content-Location`, and Node refuses a response whose headers
  // pass 16 KB: ~390 ids in one `in.(…)`. The fake is a Node server, so it has the same limit.
  async function setUpMany(count: number) {
    await setUp();
    const ids = Array.from({ length: count }, (_, i) => `${crypto.randomUUID()}-${i}`);
    for (const id of ids) {
      fake!.events.push({ ...fake!.events[0]!, id });
      fake!.exceptions.push({
        id: `ex-${id}`,
        event_id: id,
        recurrence_id: '2026-09-17T10:00:00+00:00',
        cancelled: true,
        override_payload: null,
      });
      fake!.participants.push({ id: `p-${id}`, event_id: id, email: 'ana@example.com' });
    }
    return ids;
  }

  it('lists the exceptions of 500 events', async () => {
    const ids = await setUpMany(500);
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    expect(await store.listExceptions(ids)).toHaveLength(500);
  });

  it('lists the participants of 500 events', async () => {
    const ids = await setUpMany(500);
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    expect(await store.listParticipants(ids)).toHaveLength(500);
  });
});

describe('createSupabaseEventStore feed calendars (#160)', () => {
  it('inserts an ics calendar owned by the caller and reads feeds back with the owner zone', async () => {
    await setUp();
    fake!.users.push({ id: userA, home_tz: 'Europe/Zagreb' });
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    const calendar = await store.createFeedCalendar({
      name: 'Holidays',
      feedUrl: 'https://example.com/holidays.ics',
      overlay: true,
    });
    expect(fake!.calendars.at(-1)).toMatchObject({
      owner_id: userA,
      source: 'ics',
      writable: false,
      overlay: true,
      feed_url: 'https://example.com/holidays.ics',
    });

    await store.recordFeedRefresh(calendar.id, {
      etag: '"v1"',
      error: null,
      refreshedAt: '2026-09-24T08:00:00.000Z',
    });
    const [feed] = await store.listFeedCalendars();
    expect(feed).toMatchObject({
      id: calendar.id,
      feed_etag: '"v1"',
      feed_error: null,
      feed_refreshed_at: '2026-09-24T08:00:00.000Z',
      home_tz: 'Europe/Zagreb',
    });
  });
});

describe('createSupabaseEventStore participants (#161)', () => {
  it('inserts new, deletes missing, and updates only rsvp_status on an existing participant', async () => {
    await setUp();
    fake!.participants.push(
      {
        id: 'p-ana',
        event_id: 'ev-a',
        email: 'ana@example.com',
        role: 'required',
        rsvp_status: 'needs_action',
      },
      {
        id: 'p-gone',
        event_id: 'ev-a',
        email: 'gone@example.com',
        role: 'required',
        rsvp_status: 'needs_action',
      },
    );
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    await store.setParticipants('ev-a', [
      // 0003's trigger lets a non-owner change only rsvp_status, so a role change is not sent.
      { email: 'ana@example.com', role: 'optional', rsvp_status: 'accepted' },
      { email: 'new@example.com', role: 'required', rsvp_status: 'needs_action' },
    ]);

    expect(fake!.participants.map((p) => [p.email, p.role, p.rsvp_status])).toEqual([
      ['ana@example.com', 'required', 'accepted'],
      ['new@example.com', 'required', 'needs_action'],
    ]);
    expect((await store.listParticipants(['ev-a'])).map((p) => p.email)).toEqual([
      'ana@example.com',
      'new@example.com',
    ]);
  });
});

describe('createSupabaseEventStore tombstones (#285)', () => {
  it("deletes through 0012's functions, never another user's row", async () => {
    await setUp();
    fake!.exceptions.push(
      {
        id: 'ex-a',
        event_id: 'ev-a',
        recurrence_id: '2026-09-17T10:00:00+00:00',
        cancelled: true,
        override_payload: null,
      },
      {
        id: 'ex-b',
        event_id: 'ev-b',
        recurrence_id: '2026-09-17T11:00:00+00:00',
        cancelled: true,
        override_payload: null,
      },
    );
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    expect((await store.deleteMirroredException('ex-a')).ok).toBe(true);
    expect((await store.deleteMirroredException('ex-b')).ok).toBe(false);
    expect((await store.deleteMirroredEvent('ev-a')).ok).toBe(true);
    expect((await store.deleteMirroredEvent('ev-b')).ok).toBe(false);
    expect(fake!.events.map((row) => row.id)).toEqual(['ev-b']);
    expect(fake!.exceptions.map((row) => row.id)).toEqual(['ex-b']);
  });

  it("lists and deletes the caller's own calendar's tombstones, normalising the instant", async () => {
    await setUp();
    fake!.tombstones.push(
      {
        id: 't-a',
        calendar_id: 'cal-a',
        provider_event_id: 'g-1',
        etag: null,
        event_id: 'ev-a',
        recurrence_id: '2026-09-17T10:00:00+00:00',
        instance_id: null,
        created_at: '2026-09-26T10:00:00+00:00',
      },
      {
        id: 't-b',
        calendar_id: 'cal-b',
        provider_event_id: 'g-2',
        etag: null,
        event_id: null,
        recurrence_id: null,
        instance_id: null,
        created_at: '2026-09-26T10:00:00+00:00',
      },
    );
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    expect(await store.listTombstones('cal-b')).toEqual([]);
    const [tombstone] = await store.listTombstones('cal-a');
    expect(tombstone).toMatchObject({
      id: 't-a',
      provider_event_id: 'g-1',
      recurrence_id: '2026-09-17T10:00:00.000Z',
    });

    await store.deleteTombstone('t-a');
    await store.deleteTombstone('t-b');
    expect(fake!.tombstones.map((row) => row.id)).toEqual(['t-b']);
  });
});

describe('createSupabaseEventStore proposed times (#161)', () => {
  it("writes an attendee's proposed time alongside the reply, and clears it", async () => {
    await setUp();
    fake!.participants.push({
      id: 'p-ana',
      event_id: 'ev-a',
      email: 'ana@example.com',
      role: 'required',
      rsvp_status: 'needs_action',
      proposed_start_utc: null,
      proposed_end_utc: null,
    });
    const store = createSupabaseEventStore(fake!.url, 'anon-key', makeTestToken(userA));

    await store.setParticipants('ev-a', [
      {
        email: 'ana@example.com',
        role: 'required',
        rsvp_status: 'tentative',
        proposed_start_utc: '2026-09-11T08:00:00.000Z',
        proposed_end_utc: '2026-09-11T09:00:00.000Z',
      },
    ]);
    expect(fake!.participants[0]).toMatchObject({
      rsvp_status: 'tentative',
      proposed_start_utc: '2026-09-11T08:00:00.000Z',
      proposed_end_utc: '2026-09-11T09:00:00.000Z',
    });

    // A write that says nothing about a proposal leaves it; `null` clears it.
    await store.setParticipants('ev-a', [
      { email: 'ana@example.com', role: 'required', rsvp_status: 'tentative' },
    ]);
    expect(fake!.participants[0]!.proposed_start_utc).toBe('2026-09-11T08:00:00.000Z');
    await store.setParticipants('ev-a', [
      {
        email: 'ana@example.com',
        role: 'required',
        rsvp_status: 'tentative',
        proposed_start_utc: null,
        proposed_end_utc: null,
      },
    ]);
    expect(fake!.participants[0]!.proposed_start_utc).toBeNull();
  });
});
