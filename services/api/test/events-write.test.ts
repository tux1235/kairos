import { afterAll, describe, expect, it } from 'vitest';
import { seedCalendars } from '@kairos/db';
import { buildApp } from '../src/app.js';

const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });

afterAll(async () => {
  await app.close();
});

const personal = seedCalendars[0]!.id;

function draft(overrides: Record<string, unknown> = {}) {
  return {
    calendar_id: personal,
    title: 'Dentist',
    start_utc: '2026-09-21T08:00:00.000Z',
    end_utc: '2026-09-21T08:30:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    ...overrides,
  };
}

describe('POST /v1/events (dev store, Supabase unconfigured)', () => {
  it('creates an event and returns 201 with the saved row', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.data.title).toBe('Dentist');
    expect(body.data.id).toBeTruthy();
  });

  it('a created event is returned by a subsequent GET /v1/events', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const listed = await app.inject({
      method: 'GET',
      url: '/v1/events?from=2026-09-21T00:00:00Z&to=2026-09-22T00:00:00Z',
    });
    expect(listed.json().data.map((event: { id: string }) => event.id)).toContain(id);
  });

  it('rejects a missing required field', async () => {
    const missingTitle: Record<string, unknown> = draft();
    delete missingTitle.title;
    const response = await app.inject({ method: 'POST', url: '/v1/events', payload: missingTitle });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('rejects an end before start', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({
        start_utc: '2026-09-21T09:00:00.000Z',
        end_utc: '2026-09-21T08:00:00.000Z',
      }),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it("rejects a calendar_id that does not exist — a different code from a malformed body, Dev A's #17 review finding 3", async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ calendar_id: 'no-such-calendar' }),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid_calendar');
  });

  it('defaults alerts to [] and alarm to false when neither is sent (ADR-008)', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    expect(response.json().data).toMatchObject({ alerts: [], alarm: false });
  });

  it('creates an event carrying alerts and the alarm flag', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ alerts: [30, 10, 0], alarm: true }),
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({ alerts: [30, 10, 0], alarm: true });
  });

  it('rejects alerts that is not an array of numbers', () => {
    return Promise.all(
      [{ alerts: 'soon' }, { alerts: [15, null] }, { alerts: [15, 'x'] }].map(async (bad) => {
        const response = await app.inject({
          method: 'POST',
          url: '/v1/events',
          payload: draft(bad),
        });
        expect(response.statusCode).toBe(400);
        expect(response.json().code).toBe('validation_error');
      }),
    );
  });

  it('rejects an alarm that is not a boolean', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ alarm: 'yes' }),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('defaults colour to null and tags to [] when neither is sent (ADR-010)', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    expect(response.json().data).toMatchObject({ colour: null, tags: [] });
  });

  it('creates an event carrying its own colour and tags', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ colour: '#10B981', tags: ['work', 'urgent'] }),
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({ colour: '#10B981', tags: ['work', 'urgent'] });
  });

  it('rejects a colour that is not a 6-digit hex string', () => {
    return Promise.all(
      [{ colour: 'red' }, { colour: '#fff' }, { colour: 123 }].map(async (bad) => {
        const response = await app.inject({
          method: 'POST',
          url: '/v1/events',
          payload: draft(bad),
        });
        expect(response.statusCode).toBe(400);
        expect(response.json().code).toBe('validation_error');
      }),
    );
  });

  it('rejects tags that is not an array of non-empty strings (ADR-010: "refuses only a null or empty tag")', () => {
    return Promise.all(
      [{ tags: 'work' }, { tags: [null] }, { tags: [''] }].map(async (bad) => {
        const response = await app.inject({
          method: 'POST',
          url: '/v1/events',
          payload: draft(bad),
        });
        expect(response.statusCode).toBe(400);
        expect(response.json().code).toBe('validation_error');
      }),
    );
  });
});

describe('PATCH /v1/events/:id', () => {
  it('updates an existing event', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { title: 'Dentist (rescheduled)' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.title).toBe('Dentist (rescheduled)');
  });

  it('returns 404 for an id that does not exist', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/v1/events/no-such-id',
      payload: { title: 'x' },
    });
    expect(response.statusCode).toBe(404);
  });

  it('rejects a patch with an invalid field type', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { all_day: 'not-a-boolean' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('rejects a one-sided end_utc patch that would land before the stored start_utc', async () => {
    // draft() runs 08:00-08:30; only end_utc is in the body, so the body-shape check that
    // compares start_utc/end_utc when both are present in the same patch never sees this.
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { end_utc: '2026-09-21T07:00:00.000Z' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid_range');

    // And the event still exists on the day it was on — it did not silently fall out of range.
    const listed = await app.inject({
      method: 'GET',
      url: '/v1/events?from=2026-09-21T00:00:00Z&to=2026-09-22T00:00:00Z',
    });
    expect(listed.json().data.map((event: { id: string }) => event.id)).toContain(id);
  });

  it('rejects a one-sided start_utc patch that would land after the stored end_utc', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { start_utc: '2026-09-21T09:00:00.000Z' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid_range');
  });

  it('patches alerts and the alarm flag', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { alerts: [60], alarm: true },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ alerts: [60], alarm: true });
  });

  it('rejects a patch with a null element inside alerts', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { alerts: [15, null] },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('patches colour and tags', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { colour: '#EF4444', tags: ['personal'] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ colour: '#EF4444', tags: ['personal'] });
  });

  it('patches colour back to null — an event drawn in its calendar colour again (ADR-010)', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ colour: '#EF4444' }),
    });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { colour: null },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.colour).toBeNull();
  });

  it('rejects a patch with a malformed colour', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { colour: 'blue' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('rejects a patch with a null element inside tags', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const response = await app.inject({
      method: 'PATCH',
      url: `/v1/events/${id}`,
      payload: { tags: ['work', null] },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });
});

describe('DELETE /v1/events/:id', () => {
  it('deletes an event, after which a GET no longer includes it', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    const { id } = created.json().data;

    const deleted = await app.inject({ method: 'DELETE', url: `/v1/events/${id}` });
    expect(deleted.statusCode).toBe(204);

    const listed = await app.inject({
      method: 'GET',
      url: '/v1/events?from=2026-09-21T00:00:00Z&to=2026-09-22T00:00:00Z',
    });
    expect(listed.json().data.map((event: { id: string }) => event.id)).not.toContain(id);
  });

  it('returns 404 for an id that does not exist', async () => {
    const response = await app.inject({ method: 'DELETE', url: '/v1/events/no-such-id' });
    expect(response.statusCode).toBe(404);
  });
});

describe('auth requirement once Supabase is configured', () => {
  // Port 1 is never listening; these requests fail on the missing bearer token before any
  // network call happens, so an unreachable Supabase project doesn't affect the result.
  const authApp = buildApp({
    solverUrl: 'http://127.0.0.1:1',
    supabaseUrl: 'http://127.0.0.1:1',
    supabaseAnonKey: 'test-anon-key',
  });

  afterAll(async () => {
    await authApp.close();
  });

  it('rejects GET /v1/calendars without a bearer token', async () => {
    const response = await authApp.inject({ method: 'GET', url: '/v1/calendars' });
    expect(response.statusCode).toBe(401);
  });

  it('rejects GET /v1/events without a bearer token', async () => {
    const response = await authApp.inject({
      method: 'GET',
      url: '/v1/events?from=2026-09-01T00:00:00Z&to=2026-09-30T00:00:00Z',
    });
    expect(response.statusCode).toBe(401);
  });

  it('rejects POST /v1/events without a bearer token', async () => {
    const response = await authApp.inject({ method: 'POST', url: '/v1/events', payload: draft() });
    expect(response.statusCode).toBe(401);
  });
});
