import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryEventStore, type EventInput, type SeedCalendar } from '@kairos/db';
import { drainGoogleTombstones, pullCalendar } from '../src/google-sync.js';
import { drainMicrosoftTombstones, pullMicrosoftCalendar } from '../src/microsoft-sync.js';
import { drainCalDavTombstones } from '../src/caldav-sync.js';
import { GoogleAuthError } from '../src/google-client.js';

// #285: a mirrored event deleted in Kairos (or one occurrence put back to its series) leaves a
// tombstone (0012); the sync tells the provider before its next pull, so the provider doesn't
// hand the event straight back.

const TZ = 'Europe/Zagreb';

function json(status: number, body: unknown = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function setUp(source: SeedCalendar['source'], writable = true) {
  const seed: SeedCalendar = {
    id: 'cal-1',
    owner_id: 'user-1',
    source,
    name: 'Work',
    colour: '#3B82F6',
    visible: true,
    writable,
    overlay: false,
  };
  const calendar = {
    id: 'cal-1',
    account_connection_id: 'conn-1',
    provider_calendar_id:
      source === 'caldav' ? 'https://caldav.example.com/cal/work/' : 'provider-cal',
    name: 'Work',
    colour: '#3B82F6',
    writable,
    sync_token: null as string | null,
    pushed_at: null as string | null,
  };
  return { store: createInMemoryEventStore([seed], []), calendar };
}

function weekly(overrides: Partial<EventInput> = {}): EventInput {
  return {
    calendar_id: 'cal-1',
    title: 'Standup',
    start_utc: '2026-10-05T07:00:00.000Z',
    end_utc: '2026-10-05T07:15:00.000Z',
    tz: TZ,
    all_day: false,
    rrule: 'FREQ=WEEKLY',
    location: null,
    notes: null,
    url: null,
    busy_status: 'busy',
    alerts: [],
    alarm: false,
    colour: null,
    tags: [],
    ...overrides,
  };
}

async function linked(
  store: ReturnType<typeof createInMemoryEventStore>,
  providerEventId: string,
  etag = '"e1"',
) {
  const created = await store.createEvent(
    weekly({ provider_event_id: providerEventId, etag, uid: `${providerEventId}@uid` }),
  );
  if (!created.ok) throw new Error('seed failed');
  return created.value;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Google (#285)', () => {
  it('deletes a locally deleted event at Google, then forgets it', async () => {
    const { store, calendar } = setUp('google');
    const event = await linked(store, 'g-1');
    await store.deleteEvent(event.id);
    const fetchMock = vi.fn().mockResolvedValue(json(204));
    vi.stubGlobal('fetch', fetchMock);

    const summary = await drainGoogleTombstones('token', calendar, store);
    expect(summary).toEqual({ told: 1, dropped: 0, pending: 0 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(url).toContain('/calendars/provider-cal/events/g-1');
    expect(await store.listTombstones('cal-1')).toEqual([]);
  });

  it('makes no call at all when nothing was deleted', async () => {
    const { store, calendar } = setUp('google');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await drainGoogleTombstones('token', calendar, store)).toEqual({
      told: 0,
      dropped: 0,
      pending: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps a tombstone Google could not take for now, and drops one it refuses', async () => {
    const { store, calendar } = setUp('google');
    await store.deleteEvent((await linked(store, 'g-down')).id);
    await store.deleteEvent((await linked(store, 'g-refused')).id);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(url.includes('g-down') ? json(503, {}) : json(403, {})),
      ),
    );

    const summary = await drainGoogleTombstones('token', calendar, store);
    expect(summary).toEqual({ told: 0, dropped: 1, pending: 1 });
    expect((await store.listTombstones('cal-1')).map((t) => t.provider_event_id)).toEqual([
      'g-down',
    ]);
  });

  it('rethrows a rejected grant, so the connection is marked for reconnecting', async () => {
    const { store, calendar } = setUp('google');
    await store.deleteEvent((await linked(store, 'g-1')).id);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, {})));
    await expect(drainGoogleTombstones('token', calendar, store)).rejects.toBeInstanceOf(
      GoogleAuthError,
    );
    expect(await store.listTombstones('cal-1')).toHaveLength(1);
  });

  it('puts an un-moved occurrence back to the series at Google, uncancelling it', async () => {
    const { store, calendar } = setUp('google');
    const series = await linked(store, 'g-1');
    const moved = await store.upsertException({
      event_id: series.id,
      recurrence_id: '2026-10-12T07:00:00.000Z',
      cancelled: true,
      override_payload: null,
      provider_event_id: 'g-1_20261012',
    });
    if (!moved.ok) throw new Error('seed failed');
    await store.deleteException(moved.value.id);
    const fetchMock = vi.fn().mockResolvedValue(json(200, { id: 'g-1_20261012', etag: '"i2"' }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await drainGoogleTombstones('token', calendar, store)).toMatchObject({ told: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/events/g-1_20261012');
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body as string);
    expect(body.status).toBe('confirmed');
    expect(body.start).toEqual({ dateTime: '2026-10-12T07:00:00.000Z', timeZone: TZ });
    expect(body.end).toEqual({ dateTime: '2026-10-12T07:15:00.000Z', timeZone: TZ });
  });

  it('drops every tombstone of a calendar it cannot write to, without calling Google', async () => {
    const { store, calendar } = setUp('google');
    await store.deleteEvent((await linked(store, 'g-1')).id);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const summary = await drainGoogleTombstones('token', { ...calendar, writable: false }, store);
    expect(summary).toEqual({ told: 0, dropped: 1, pending: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves no tombstone when a pull deletes an event Google cancelled', async () => {
    const { store, calendar } = setUp('google');
    await linked(store, 'g-1');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(200, {
          items: [
            {
              id: 'g-1',
              iCalUID: 'g-1@uid',
              etag: '"e2"',
              status: 'cancelled',
              start: { dateTime: '2026-10-05T09:00:00+02:00' },
              end: { dateTime: '2026-10-05T09:15:00+02:00' },
            },
          ],
          nextSyncToken: 's-1',
        }),
      ),
    );
    const pulled = await pullCalendar('token', calendar, TZ, store, vi.fn());
    expect(pulled.deleted).toBe(1);
    expect(await store.listTombstones('cal-1')).toEqual([]);
  });
});

describe('Outlook (#285, #161)', () => {
  it('deletes a locally deleted event in Outlook', async () => {
    const { store, calendar } = setUp('microsoft');
    await store.deleteEvent((await linked(store, 'ms-1')).id);
    const fetchMock = vi.fn().mockResolvedValue(json(204));
    vi.stubGlobal('fetch', fetchMock);

    expect(await drainMicrosoftTombstones('token', calendar, store)).toMatchObject({ told: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.microsoft.com/v1.0/me/events/ms-1');
    expect(init.method).toBe('DELETE');
  });

  it('cannot bring back an occurrence Outlook deleted, and says so rather than retrying', async () => {
    const { store, calendar } = setUp('microsoft');
    const series = await linked(store, 'ms-1');
    const cancelled = await store.upsertException({
      event_id: series.id,
      recurrence_id: '2026-10-12T07:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    if (!cancelled.ok) throw new Error('seed failed');
    await store.deleteException(cancelled.value.id);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [] })));

    expect(await drainMicrosoftTombstones('token', calendar, store)).toEqual({
      told: 0,
      dropped: 1,
      pending: 0,
    });
    expect(String(error.mock.calls[0]![0])).toContain('2026-10-12T07:00:00.000Z');
  });

  it('leaves no tombstone when a pull deletes an event Outlook no longer lists', async () => {
    const { store, calendar } = setUp('microsoft');
    await linked(store, 'ms-1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [] })));
    const pulled = await pullMicrosoftCalendar('token', calendar, TZ, store);
    expect(pulled.deleted).toBe(1);
    expect(await store.listTombstones('cal-1')).toEqual([]);
  });

  it("stores an attendee's proposed new time (COUNTER) on their participant row", async () => {
    const { store, calendar } = setUp('microsoft');
    const utc = (dateTime: string) => ({ dateTime: `${dateTime}.0000000`, timeZone: 'UTC' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(200, {
          value: [
            {
              id: 'ms-lunch',
              '@odata.etag': 'W/"l1"',
              iCalUId: 'lunch-uid',
              subject: 'Lunch',
              start: utc('2026-10-06T11:00:00'),
              end: utc('2026-10-06T12:00:00'),
              isAllDay: false,
              showAs: 'busy',
              type: 'singleInstance',
              attendees: [
                {
                  emailAddress: { address: 'ana@example.com' },
                  type: 'required',
                  status: { response: 'tentativelyAccepted' },
                  proposedNewTime: {
                    start: utc('2026-10-07T11:00:00'),
                    end: utc('2026-10-07T12:00:00'),
                  },
                },
                {
                  emailAddress: { address: 'ivo@example.com' },
                  type: 'required',
                  status: { response: 'accepted' },
                },
              ],
            },
          ],
        }),
      ),
    );
    await pullMicrosoftCalendar('token', calendar, TZ, store);
    const [event] = await store.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    const participants = await store.listParticipants([event!.id]);
    expect(participants.find((p) => p.email === 'ana@example.com')).toMatchObject({
      rsvp_status: 'tentative',
      proposed_start_utc: '2026-10-07T11:00:00.000Z',
      proposed_end_utc: '2026-10-07T12:00:00.000Z',
    });
    expect(participants.find((p) => p.email === 'ivo@example.com')).toMatchObject({
      proposed_start_utc: null,
      proposed_end_utc: null,
    });
  });
});

describe('iCloud / CalDAV (#285)', () => {
  const creds = { username: 'me@icloud.com', password: 'app-password' };
  const href = 'https://caldav.example.com/cal/work/standup.ics';

  it('deletes the resource with If-Match, so a copy changed since is left alone', async () => {
    const { store, calendar } = setUp('caldav');
    await store.deleteEvent((await linked(store, href, '"r1"')).id);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await drainCalDavTombstones(creds, calendar, store)).toMatchObject({ told: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(href);
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>)['if-match']).toBe('"r1"');
  });

  it("drops the tombstone when the server's copy moved on (412): the server wins", async () => {
    const { store, calendar } = setUp('caldav');
    await store.deleteEvent((await linked(store, href, '"r1"')).id);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 412 })));
    expect(await drainCalDavTombstones(creds, calendar, store)).toEqual({
      told: 0,
      dropped: 1,
      pending: 0,
    });
  });

  it('writes the series back whole when one of its occurrences is put back', async () => {
    const { store, calendar } = setUp('caldav');
    const series = await linked(store, href, '"r1"');
    const moved = await store.upsertException({
      event_id: series.id,
      recurrence_id: '2026-10-12T07:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    if (!moved.ok) throw new Error('seed failed');
    await store.deleteException(moved.value.id);
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204, headers: { etag: '"r2"' } }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await drainCalDavTombstones(creds, calendar, store)).toMatchObject({ told: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(href);
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>)['if-match']).toBe('"r1"');
    expect(init.body).not.toContain('EXDATE');
    const [stored] = await store.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(stored!.etag).toBe('"r2"');
  });
});
