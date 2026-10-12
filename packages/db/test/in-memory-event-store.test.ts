import { describe, expect, it } from 'vitest';
import { createInMemoryEventStore } from '../src/in-memory-event-store.js';
import { seedCalendars, seedEvents } from '../src/seed.js';
import type { EventInput } from '../src/event-store.js';

const personal = seedCalendars[0]!.id;

function draft(overrides: Partial<EventInput> = {}): EventInput {
  return {
    calendar_id: personal,
    title: 'New event',
    start_utc: '2026-09-20T09:00:00.000Z',
    end_utc: '2026-09-20T09:30:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: null,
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

describe('createInMemoryEventStore', () => {
  it('serves the seed data unmodified', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    expect(await store.listCalendars()).toEqual(seedCalendars);
    const data = await store.listEvents({
      from: '2026-09-01T00:00:00Z',
      to: '2026-09-30T00:00:00Z',
    });
    expect(data.map((event) => event.id)).toContain(seedEvents[0]!.id);
  });

  it('creates an event and returns it with a fresh id', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const result = await store.createEvent(draft());
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.value.id).toBeTruthy();
    expect(result.value.title).toBe('New event');
  });

  it('rejects a calendar_id that does not exist', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const result = await store.createEvent(draft({ calendar_id: 'not-a-real-calendar' }));
    expect(result).toEqual({ ok: false, error: 'invalid_calendar' });
  });

  it('a created event is immediately visible in the same range it was written into', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const created = await store.createEvent(draft());
    if (!created.ok) throw new Error('unreachable');
    const data = await store.listEvents({
      from: '2026-09-20T00:00:00Z',
      to: '2026-09-21T00:00:00Z',
    });
    expect(data.map((event) => event.id)).toContain(created.value.id);
  });

  it('updates an existing event in place', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const created = await store.createEvent(draft());
    if (!created.ok) throw new Error('unreachable');
    const updated = await store.updateEvent(created.value.id, { title: 'Renamed' });
    if (!updated.ok) throw new Error('unreachable');
    // #220: `updated_at` is stamped fresh on every update, so it and `created.value.updated_at`
    // can legitimately land in the same millisecond or a later one — never compare it for
    // equality against the pre-update value. Assert everything else in place and only that this
    // one field moved forward.
    expect(updated.value).toEqual({
      ...created.value,
      title: 'Renamed',
      updated_at: updated.value.updated_at,
    });
    if (created.value.updated_at === undefined || updated.value.updated_at === undefined) {
      throw new Error('unreachable — createEvent/updateEvent always stamp updated_at');
    }
    expect(Date.parse(updated.value.updated_at)).toBeGreaterThanOrEqual(
      Date.parse(created.value.updated_at),
    );
  });

  it('reports not_found when updating an id that does not exist', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const result = await store.updateEvent('missing-id', { title: 'x' });
    expect(result).toEqual({ ok: false, error: 'not_found' });
  });

  it('rejects a one-sided end_utc patch that would land before the stored start_utc', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const created = await store.createEvent(draft());
    if (!created.ok) throw new Error('unreachable');
    // Only end_utc is patched; start_utc (09:00) is never in this body, so a check that compares
    // only the two patch fields present in the same request never sees this.
    const result = await store.updateEvent(created.value.id, {
      end_utc: '2026-09-20T08:00:00.000Z',
    });
    expect(result).toEqual({ ok: false, error: 'invalid_range' });
    // And the stored row is untouched by the rejected patch.
    const listed = await store.listEvents({
      from: '2026-09-20T00:00:00Z',
      to: '2026-09-21T00:00:00Z',
    });
    expect(listed.find((event) => event.id === created.value.id)).toEqual(created.value);
  });

  it('rejects a one-sided start_utc patch that would land after the stored end_utc', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const created = await store.createEvent(draft());
    if (!created.ok) throw new Error('unreachable');
    const result = await store.updateEvent(created.value.id, {
      start_utc: '2026-09-20T10:00:00.000Z',
    });
    expect(result).toEqual({ ok: false, error: 'invalid_range' });
  });

  it('deletes an event, after which it no longer appears in a listing', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const created = await store.createEvent(draft());
    if (!created.ok) throw new Error('unreachable');
    expect(await store.deleteEvent(created.value.id)).toEqual({ ok: true, value: undefined });
    const data = await store.listEvents({
      from: '2026-09-20T00:00:00Z',
      to: '2026-09-21T00:00:00Z',
    });
    expect(data.map((event) => event.id)).not.toContain(created.value.id);
  });

  it('reports not_found when deleting an id that does not exist', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    expect(await store.deleteEvent('missing-id')).toEqual({ ok: false, error: 'not_found' });
  });
});

describe('createInMemoryEventStore exceptions (#205)', () => {
  async function series() {
    const store = createInMemoryEventStore(seedCalendars, []);
    const created = await store.createEvent(draft({ rrule: 'FREQ=WEEKLY' }));
    if (!created.ok) throw new Error('seed failed');
    return { store, eventId: created.value.id };
  }

  it('upserts one row per (event_id, recurrence_id) and lists it back', async () => {
    const { store, eventId } = await series();
    const first = await store.upsertException({
      event_id: eventId,
      recurrence_id: '2026-09-27T09:00:00.000Z',
      cancelled: false,
      override_payload: { title: 'Moved' },
    });
    // Same occurrence, spelled the way Postgres returns a timestamptz: still the same row.
    const second = await store.upsertException({
      event_id: eventId,
      recurrence_id: '2026-09-27T09:00:00+00:00',
      cancelled: true,
      override_payload: null,
      provider_event_id: 'g-1_20260927T090000Z',
    });
    expect(first.ok && second.ok && first.value.id === second.value.id).toBe(true);

    const listed = await store.listExceptions([eventId]);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      cancelled: true,
      override_payload: null,
      provider_event_id: 'g-1_20260927T090000Z',
    });
  });

  it('refuses a row that is cancelled and carries an override, or neither (0005)', async () => {
    const { store, eventId } = await series();
    await expect(
      store.upsertException({
        event_id: eventId,
        recurrence_id: '2026-09-27T09:00:00.000Z',
        cancelled: false,
        override_payload: {},
      }),
    ).rejects.toThrow(/cancelled xor override/);
  });

  it('deletes an exception, and a deleted series takes its exceptions with it', async () => {
    const { store, eventId } = await series();
    const saved = await store.upsertException({
      event_id: eventId,
      recurrence_id: '2026-09-27T09:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    await store.upsertException({
      event_id: eventId,
      recurrence_id: '2026-10-04T09:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    expect(saved.ok && (await store.deleteException(saved.value.id)).ok).toBe(true);
    expect(await store.listExceptions([eventId])).toHaveLength(1);

    await store.deleteEvent(eventId);
    expect(await store.listExceptions([eventId])).toEqual([]);
  });
});

describe('createInMemoryEventStore feed calendars (#160)', () => {
  it('creates a read-only ics calendar that events can be written to, and records refreshes', async () => {
    const store = createInMemoryEventStore(seedCalendars, []);
    const calendar = await store.createFeedCalendar({
      name: 'Holidays',
      feedUrl: 'webcal://example.com/holidays.ics',
      overlay: true,
    });
    expect(calendar).toMatchObject({ name: 'Holidays', source: 'ics', writable: false });
    expect((await store.listCalendars()).map((c) => c.id)).toContain(calendar.id);
    expect((await store.createEvent(draft({ calendar_id: calendar.id }))).ok).toBe(true);

    await store.recordFeedRefresh(calendar.id, {
      etag: '"v1"',
      lastModified: 'Wed, 23 Sep 2026 10:00:00 GMT',
      error: null,
      refreshedAt: '2026-09-24T08:00:00.000Z',
    });
    await store.recordFeedRefresh(calendar.id, {
      error: '503 Service Unavailable',
      refreshedAt: '2026-09-24T08:15:00.000Z',
    });
    expect(await store.listFeedCalendars()).toEqual([
      {
        id: calendar.id,
        name: 'Holidays',
        feed_url: 'webcal://example.com/holidays.ics',
        // A failed refresh keeps the last good validators; only the error and the time change.
        feed_etag: '"v1"',
        feed_last_modified: 'Wed, 23 Sep 2026 10:00:00 GMT',
        feed_refreshed_at: '2026-09-24T08:15:00.000Z',
        feed_error: '503 Service Unavailable',
        home_tz: 'UTC',
      },
    ]);
  });

  it('does not leak a feed calendar into another store built from the same seed', async () => {
    const first = createInMemoryEventStore(seedCalendars, []);
    await first.createFeedCalendar({
      name: 'Feed',
      feedUrl: 'https://example.com/a.ics',
      overlay: true,
    });
    const second = createInMemoryEventStore(seedCalendars, []);
    expect(await second.listCalendars()).toHaveLength(seedCalendars.length);
  });
});

describe('createInMemoryEventStore participants (#161)', () => {
  it('replaces the set, keeping an existing row and its created_at, and lists it back', async () => {
    const store = createInMemoryEventStore(seedCalendars, []);
    const created = await store.createEvent(draft());
    if (!created.ok) throw new Error('seed failed');
    const eventId = created.value.id;

    await store.setParticipants(eventId, [
      { email: 'ana@example.com', role: 'required', rsvp_status: 'needs_action' },
      { email: 'ivo@example.com', role: 'optional', rsvp_status: 'needs_action' },
    ]);
    const [ana] = await store.listParticipants([eventId]);

    await store.setParticipants(eventId, [
      { email: 'ana@example.com', role: 'required', rsvp_status: 'accepted' },
    ]);
    const listed = await store.listParticipants([eventId]);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id: ana!.id,
      email: 'ana@example.com',
      rsvp_status: 'accepted',
      created_at: ana!.created_at,
    });
  });
});

// #285 (0012): the delete triggers, simulated. A user's delete of a mirrored event leaves a
// tombstone for the sweep; the sync's own deletes and a local calendar's leave none.
describe('createInMemoryEventStore tombstones (#285)', () => {
  const mirrored = seedCalendars[1]!.id; // `Work (mirrored)`, source google

  async function linked(store: ReturnType<typeof createInMemoryEventStore>, calendarId: string) {
    const created = await store.createEvent(
      draft({
        calendar_id: calendarId,
        rrule: 'FREQ=WEEKLY',
        provider_event_id: 'g-1',
        etag: '"e1"',
      }),
    );
    if (!created.ok) throw new Error('seed failed');
    return created.value;
  }

  it("leaves a tombstone, with the row's etag, when a mirrored event is deleted", async () => {
    const store = createInMemoryEventStore(seedCalendars, []);
    const event = await linked(store, mirrored);
    await store.deleteEvent(event.id);
    expect(await store.listTombstones(mirrored)).toEqual([
      expect.objectContaining({
        calendar_id: mirrored,
        provider_event_id: 'g-1',
        etag: '"e1"',
        event_id: null,
        recurrence_id: null,
      }),
    ]);
  });

  it("leaves none for the sync's own delete, a local calendar's event or one never pushed", async () => {
    const store = createInMemoryEventStore(seedCalendars, []);
    const synced = await linked(store, mirrored);
    expect((await store.deleteMirroredEvent(synced.id)).ok).toBe(true);
    const local = await linked(store, personal);
    await store.deleteEvent(local.id);
    const unpushed = await store.createEvent(draft({ calendar_id: mirrored }));
    if (unpushed.ok) await store.deleteEvent(unpushed.value.id);
    expect(await store.listTombstones(mirrored)).toEqual([]);
    expect(await store.listTombstones(personal)).toEqual([]);
    expect((await store.deleteMirroredEvent('no-such-id')).ok).toBe(false);
  });

  it('leaves an occurrence tombstone when a mirrored series loses an exception', async () => {
    const store = createInMemoryEventStore(seedCalendars, []);
    const series = await linked(store, mirrored);
    const moved = await store.upsertException({
      event_id: series.id,
      recurrence_id: '2026-09-27T09:00:00.000Z',
      cancelled: false,
      override_payload: { title: 'Moved' },
      provider_event_id: 'g-1_20260927',
    });
    const synced = await store.upsertException({
      event_id: series.id,
      recurrence_id: '2026-10-04T09:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    if (!moved.ok || !synced.ok) throw new Error('seed failed');

    await store.deleteException(moved.value.id);
    await store.deleteMirroredException(synced.value.id);
    expect(await store.listTombstones(mirrored)).toEqual([
      expect.objectContaining({
        provider_event_id: 'g-1',
        event_id: series.id,
        recurrence_id: '2026-09-27T09:00:00.000Z',
        instance_id: 'g-1_20260927',
      }),
    ]);
  });

  it("leaves only the series' tombstone when a series goes with its exceptions", async () => {
    const store = createInMemoryEventStore(seedCalendars, []);
    const series = await linked(store, mirrored);
    await store.upsertException({
      event_id: series.id,
      recurrence_id: '2026-09-27T09:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });
    await store.deleteEvent(series.id);
    const tombstones = await store.listTombstones(mirrored);
    expect(tombstones.map((t) => t.recurrence_id)).toEqual([null]);

    await store.deleteTombstone(tombstones[0]!.id);
    expect(await store.listTombstones(mirrored)).toEqual([]);
  });
});

// #161 (0012): an attendee's proposed new time.
describe('createInMemoryEventStore proposed times (#161)', () => {
  it('stores a proposal, keeps it when a write says nothing, and clears it on null', async () => {
    const store = createInMemoryEventStore(seedCalendars, seedEvents);
    const eventId = seedEvents[0]!.id;
    const proposal = {
      proposed_start_utc: '2026-09-11T08:00:00.000Z',
      proposed_end_utc: '2026-09-11T09:00:00.000Z',
    };
    await store.setParticipants(eventId, [
      { email: 'ana@example.com', role: 'required', rsvp_status: 'tentative', ...proposal },
    ]);
    expect((await store.listParticipants([eventId]))[0]).toMatchObject(proposal);

    await store.setParticipants(eventId, [
      { email: 'ana@example.com', role: 'required', rsvp_status: 'tentative' },
    ]);
    expect((await store.listParticipants([eventId]))[0]).toMatchObject(proposal);

    await store.setParticipants(eventId, [
      {
        email: 'ana@example.com',
        role: 'required',
        rsvp_status: 'accepted',
        proposed_start_utc: null,
        proposed_end_utc: null,
      },
    ]);
    expect((await store.listParticipants([eventId]))[0]).toMatchObject({
      rsvp_status: 'accepted',
      proposed_start_utc: null,
      proposed_end_utc: null,
    });
  });
});
