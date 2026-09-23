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
