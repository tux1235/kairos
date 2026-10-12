import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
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

  // #293: a read-only provider calendar is refused by the provider on the next push, and a feed
  // (`source = 'ics'`, also `writable = false`) is rewritten by its next refresh.
  it('refuses a read-only calendar with 400 invalid_calendar and writes nothing', async () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:read-only-293@example.com',
        'DTSTART:20261001T080000Z',
        'DTEND:20261001T090000Z',
        'SUMMARY:Not into a read-only calendar',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const response = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${work}/import`,
      payload: { ics },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid_calendar');

    const exported = (await app.inject({ method: 'GET', url: `/v1/calendars/${work}/ics` })).body;
    expect(exported).not.toContain('read-only-293@example.com');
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

// #223: a real Google/Outlook export with a moved and a cancelled meeting, imported twice.
describe('single occurrences and re-import (#223, #159)', () => {
  const ics = vcalendar([
    [
      'BEGIN:VEVENT',
      'UID:series-223@example.com',
      'DTSTART;TZID=Europe/Zagreb:20261105T090000',
      'DTEND;TZID=Europe/Zagreb:20261105T093000',
      'SUMMARY:Weekly 223',
      'RRULE:FREQ=WEEKLY',
      'EXDATE;TZID=Europe/Zagreb:20261119T090000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:series-223@example.com',
      'RECURRENCE-ID;TZID=Europe/Zagreb:20261112T090000',
      'DTSTART;TZID=Europe/Zagreb:20261112T140000',
      'DTEND;TZID=Europe/Zagreb:20261112T143000',
      'SUMMARY:Weekly 223',
      'END:VEVENT',
    ].join('\r\n'),
  ]);

  async function importIt() {
    return app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics },
    });
  }

  it('imports the series once, with its cancelled and moved occurrences, and exports them back', async () => {
    const first = await importIt();
    expect(first.statusCode).toBe(200);
    expect(first.json().data.skipped).toEqual([]);
    // The moved occurrence is not a second event.
    expect(first.json().data.imported).toHaveLength(1);

    const exported = (await app.inject({ method: 'GET', url: `/v1/calendars/${personal}/ics` }))
      .body;
    expect(exported).toContain('EXDATE;TZID=Europe/Zagreb:20261119T090000');
    expect(exported).toContain('RECURRENCE-ID;TZID=Europe/Zagreb:20261112T090000');
    expect(exported).toContain('DTSTART;TZID=Europe/Zagreb:20261112T140000');
  });

  it('updates rather than duplicates on a second import of the same file (ADR-009 decision 2)', async () => {
    const second = await importIt();
    expect(second.statusCode).toBe(200);

    const listed = await app.inject({
      method: 'GET',
      url: `/v1/events?from=2026-11-01T00:00:00Z&to=2026-12-01T00:00:00Z&calendar_id=${personal}`,
    });
    const series = listed
      .json()
      .data.filter((event: { title: string }) => event.title === 'Weekly 223');
    expect(series).toHaveLength(1);

    const exported = (await app.inject({ method: 'GET', url: `/v1/calendars/${personal}/ics` }))
      .body;
    expect(exported.match(/RECURRENCE-ID/g)).toHaveLength(1);
    expect(exported.match(/EXDATE/g)).toHaveLength(1);
  });
});

// #656 (ADR-032): a timetable that writes each week's lecture as its own VEVENT.
describe('obvious repeats on import (#656)', () => {
  const ics = vcalendar(
    [7, 14, 21, 28].map((day) =>
      [
        'BEGIN:VEVENT',
        `UID:lecture-${day}@faculty.example`,
        `DTSTART;TZID=Europe/Zagreb:202612${String(day).padStart(2, '0')}T081500`,
        `DTEND;TZID=Europe/Zagreb:202612${String(day).padStart(2, '0')}T100000`,
        'SUMMARY:Weekly 656',
        'LOCATION:Hall B4',
        'END:VEVENT',
      ].join('\r\n'),
    ),
  );

  async function importIt() {
    return app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics },
    });
  }

  async function lectures() {
    const listed = await app.inject({
      method: 'GET',
      url: `/v1/events?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z&calendar_id=${personal}`,
    });
    return listed.json().data.filter((event: { title: string }) => event.title === 'Weekly 656');
  }

  it('makes four weekly lectures one series', async () => {
    const first = await importIt();
    expect(first.statusCode).toBe(200);
    expect(first.json().data.imported).toHaveLength(1);
    expect(first.json().data.imported[0]).toMatchObject({
      rrule: 'FREQ=WEEKLY;COUNT=4',
      start_utc: '2026-12-07T07:15:00.000Z',
    });
  });

  it('updates that series on a second import of the same file, rather than making another', async () => {
    expect((await importIt()).statusCode).toBe(200);
    expect(await lectures()).toHaveLength(1);
  });
});

// #284: RFC 7986 COLOR and CATEGORIES on import, by the same rule a provider pull follows.
describe('colour and tags on import (#284)', () => {
  function file(extra: string[]): string {
    return vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:styled-284@example.com',
        'DTSTART:20261201T080000Z',
        'DTEND:20261201T090000Z',
        'SUMMARY:Styled 284',
        ...extra,
        'END:VEVENT',
      ].join('\r\n'),
    ]);
  }
  async function importIt(ics: string) {
    return app.inject({
      method: 'POST',
      url: `/v1/calendars/${personal}/import`,
      payload: { ics },
    });
  }
  async function styled() {
    const listed = await app.inject({
      method: 'GET',
      url: `/v1/events?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&calendar_id=${personal}`,
    });
    return listed.json().data.find((event: { title: string }) => event.title === 'Styled 284');
  }

  it("imports a new event's colour and tags, and a re-import changes only what the file says", async () => {
    expect((await importIt(file(['COLOR:teal', 'CATEGORIES:Work']))).statusCode).toBe(200);
    expect(await styled()).toMatchObject({ colour: '#0D9488', tags: ['Work'] });

    await importIt(file(['CATEGORIES:Home']));
    expect(await styled()).toMatchObject({ colour: '#0D9488', tags: ['Home'] });
  });
});

// #160: subscribing to a remote feed.
describe('POST /v1/calendars/subscriptions (#160)', () => {
  const feed = vcalendar([
    'X-WR-CALNAME:School holidays',
    [
      'BEGIN:VEVENT',
      'UID:autumn@school.example',
      'DTSTART;VALUE=DATE:20261102',
      'DTEND;VALUE=DATE:20261107',
      'SUMMARY:Autumn break',
      'END:VEVENT',
    ].join('\r\n'),
  ]);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a read-only ics calendar named from the feed, holding the feed's events", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(feed, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'webcal://school.example/holidays.ics' },
    });
    expect(response.statusCode).toBe(201);
    const calendar = response.json().data;
    expect(calendar).toMatchObject({
      name: 'School holidays',
      source: 'ics',
      writable: false,
      // #655: a feed is an overlay unless the request says otherwise.
      overlay: true,
    });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://school.example/holidays.ics');

    // #294: the events are written after the answer.
    await vi.waitFor(async () => {
      const events = await app.inject({
        method: 'GET',
        url: `/v1/events?from=2026-11-01T00:00:00Z&to=2026-12-01T00:00:00Z&calendar_id=${calendar.id}`,
      });
      expect(events.json().data.map((e: { title: string }) => e.title)).toEqual(['Autumn break']);
    });

    // #293: its next refresh would rewrite whatever an import put there.
    const imported = await app.inject({
      method: 'POST',
      url: `/v1/calendars/${calendar.id}/import`,
      payload: { ics: feed },
    });
    expect(imported.statusCode).toBe(400);
    expect(imported.json().code).toBe('invalid_calendar');
  });

  it('makes an ordinary read-only calendar when asked for no overlay (#655)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(feed, { status: 200 })));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'https://school.example/plain.ics', overlay: false },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({ source: 'ics', overlay: false });
  });

  it('refuses an overlay that is not a boolean (#655)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'https://school.example/plain.ics', overlay: 'yes' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('refuses a URL that is not webcal or http(s)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'file:///etc/passwd' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('answers 502 and creates nothing when the feed does not answer with a calendar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })));
    const before = (await app.inject({ method: 'GET', url: '/v1/calendars' })).json().data.length;

    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'https://school.example/missing.ics', name: 'Missing' },
    });
    expect(response.statusCode).toBe(502);
    expect(response.json().detail).toContain('404');
    const after = (await app.inject({ method: 'GET', url: '/v1/calendars' })).json().data.length;
    expect(after).toBe(before);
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
