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
