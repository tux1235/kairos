import { afterAll, describe, expect, it } from 'vitest';
import { seedCalendars } from '@kairos/db';
import { buildApp } from '../src/app.js';

const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });

afterAll(async () => {
  await app.close();
});

const personal = seedCalendars[0]!.id;
const work = seedCalendars[1]!.id;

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

function vcalendar(vevents: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...vevents, 'END:VCALENDAR'].join(
    '\r\n',
  );
}

describe('GET /v1/calendars/:id/ics', () => {
  it("exports an event created through the API back out as a VEVENT with the calendar's name", async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ title: 'Export me' }),
    });
    const { id } = created.json().data;

    const response = await app.inject({ method: 'GET', url: `/v1/calendars/${personal}/ics` });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/calendar');
    expect(response.body).toContain('BEGIN:VCALENDAR');
    expect(response.body).toContain(`UID:${id}@kairos.app`);
    expect(response.body).toContain('SUMMARY:Export me');
    expect(response.body).toContain(`X-WR-CALNAME:${seedCalendars[0]!.name}`);
  });

  it("does not include another calendar's events", async () => {
    await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ calendar_id: work, title: 'Only on work' }),
    });
    const response = await app.inject({ method: 'GET', url: `/v1/calendars/${personal}/ics` });
    expect(response.body).not.toContain('SUMMARY:Only on work');
  });

  it('returns 404 for a calendar that does not exist', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/calendars/no-such-cal/ics' });
    expect(response.statusCode).toBe(404);
  });
});

describe('POST /v1/calendars/:id/import', () => {
  it('imports events from an ICS file and returns them', async () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:import-1@example.com',
        'DTSTART;TZID=Europe/Zagreb:20260910T150000',
        'DTEND;TZID=Europe/Zagreb:20260910T154500',
        'SUMMARY:Imported meeting',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.skipped).toEqual([]);
    expect(body.data.imported).toHaveLength(1);
    expect(body.data.imported[0]).toMatchObject({
      calendar_id: personal,
      title: 'Imported meeting',
      start_utc: '2026-09-10T13:00:00.000Z',
    });

    const listed = await app.inject({
      method: 'GET',
      url: '/v1/events?from=2026-09-10T00:00:00Z&to=2026-09-11T00:00:00Z',
    });
    expect(listed.json().data.map((e: { title: string }) => e.title)).toContain('Imported meeting');
  });

  it('imports the rest of the calendar and reports one unparseable VEVENT in `skipped`', async () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:bad@example.com',
        'DTSTART:20260910T130000Z',
        'SUMMARY:No end',
        'END:VEVENT',
      ].join('\r\n'),
      [
        'BEGIN:VEVENT',
        'UID:good@example.com',
        'DTSTART:20260911T130000Z',
        'DTEND:20260911T134500Z',
        'SUMMARY:Good event',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics },
    });
    const body = response.json();
    expect(body.data.imported).toHaveLength(1);
    expect(body.data.imported[0].title).toBe('Good event');
    expect(body.data.skipped).toEqual([{ uid: 'bad@example.com', reason: expect.any(String) }]);
  });

  it("resolves a floating local time against the caller's home_tz (the seed user's, Europe/Zagreb)", async () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:floating@example.com',
        'DTSTART:20260910T150000',
        'DTEND:20260910T154500',
        'SUMMARY:Floating',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const response = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics },
    });
    expect(response.json().data.imported[0]).toMatchObject({
      start_utc: '2026-09-10T13:00:00.000Z',
      tz: 'Europe/Zagreb',
    });
  });

  it('rejects a body without an `ics` field', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('returns 404 for a calendar that does not exist', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/no-such-cal/import',
      payload: { ics: vcalendar([]) },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('export/import round-trip', () => {
  it('re-imports an exported calendar into another calendar with the same events', async () => {
    const source = await app.inject({
      method: 'POST',
      url: '/v1/events',
      payload: draft({ title: 'Round trip', calendar_id: work }),
    });
    expect(source.statusCode).toBe(201);

    const exported = await app.inject({ method: 'GET', url: `/v1/calendars/${work}/ics` });
    const imported = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics: exported.body },
    });
    const body = imported.json();
    expect(body.data.imported.some((e: { title: string }) => e.title === 'Round trip')).toBe(true);
    expect(
      body.data.imported.every((e: { calendar_id: string }) => e.calendar_id === personal),
    ).toBe(true);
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

  it('rejects GET /v1/calendars/:id/ics without a bearer token', async () => {
    const response = await authApp.inject({ method: 'GET', url: `/v1/calendars/${personal}/ics` });
    expect(response.statusCode).toBe(401);
  });

  it('rejects POST /v1/calendars/:id/import without a bearer token', async () => {
    const response = await authApp.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics: vcalendar([]) },
    });
    expect(response.statusCode).toBe(401);
  });
});
