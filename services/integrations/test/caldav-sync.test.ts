import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryEventStore, type SeedCalendar } from '@kairos/db';
import { pullCalDavCalendar, pushCalDavCalendar } from '../src/caldav-sync.js';

const creds = { username: 'me@icloud.com', password: 'app-password' };
const TZ = 'Europe/Zagreb';
const WORK = 'https://p42-caldav.icloud.com/123456/calendars/work/';

const calendar = {
  id: 'cal-1',
  account_connection_id: 'conn-1',
  provider_calendar_id: WORK,
  name: 'Work',
  colour: '#FF2968',
  writable: true,
  sync_token: null as string | null,
  pushed_at: null as string | null,
};

const seedCalendars: SeedCalendar[] = [
  {
    id: 'cal-1',
    owner_id: 'user-1',
    source: 'caldav',
    name: 'Work',
    colour: '#FF2968',
    visible: true,
    writable: true,
    overlay: false,
  },
];

const STANDUP = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:standup@icloud',
  'DTSTART;TZID=Europe/Zagreb:20261005T090000',
  'DTEND;TZID=Europe/Zagreb:20261005T091500',
  'SUMMARY:Standup',
  'RRULE:FREQ=WEEKLY',
  'EXDATE;TZID=Europe/Zagreb:20261019T090000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:standup@icloud',
  'RECURRENCE-ID;TZID=Europe/Zagreb:20261012T090000',
  'DTSTART;TZID=Europe/Zagreb:20261012T100000',
  'DTEND;TZID=Europe/Zagreb:20261012T101500',
  'SUMMARY:Standup',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

function lunch(summary = 'Lunch'): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:lunch@icloud',
    'DTSTART:20261006T110000Z',
    'DTEND:20261006T120000Z',
    `SUMMARY:${summary}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function multistatus(inner: string, status = 207): Response {
  return new Response(
    `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${inner}</d:multistatus>`,
    { status },
  );
}

function member(name: string, etag: string): string {
  return `<d:response><d:href>/123456/calendars/work/${name}</d:href><d:propstat><d:prop><d:getetag>${etag}</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
}

function data(name: string, etag: string, ics: string): string {
  return `<d:response><d:href>/123456/calendars/work/${name}</d:href><d:propstat><d:prop><d:getetag>${etag}</d:getetag><c:calendar-data>${escapeXml(ics)}</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
}

async function all(eventStore: ReturnType<typeof createInMemoryEventStore>) {
  return eventStore.listEvents({
    from: '2000-01-01T00:00:00Z',
    to: '2100-01-01T00:00:00Z',
    calendarId: 'cal-1',
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pullCalDavCalendar', () => {
  it('mirrors every resource on a full sync, occurrences included, and keeps the sync token', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          multistatus(
            `${member('standup.ics', '"s1"')}${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`,
          ),
        )
        .mockResolvedValueOnce(
          multistatus(
            `${data('standup.ics', '"s1"', STANDUP)}${data('lunch.ics', '"l1"', lunch())}`,
          ),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onSyncToken = vi.fn();

    const summary = await pullCalDavCalendar(creds, calendar, TZ, eventStore, onSyncToken);
    expect(summary).toMatchObject({ created: 2, exceptions: 2 });
    expect(onSyncToken).toHaveBeenCalledWith('tok-1');

    const events = await all(eventStore);
    const standup = events.find((event) => event.title === 'Standup')!;
    expect(standup).toMatchObject({
      provider_event_id: `${WORK}standup.ics`,
      etag: '"s1"',
      uid: 'standup@icloud',
      rrule: 'FREQ=WEEKLY',
    });
    const exceptions = await eventStore.listExceptions([standup.id]);
    expect(exceptions.map((e) => [e.recurrence_id, e.cancelled])).toEqual([
      ['2026-10-19T07:00:00.000Z', true],
      ['2026-10-12T07:00:00.000Z', false],
    ]);
  });

  it('deletes what the server deleted and does not refetch what it already has', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        multistatus(
          `${member('standup.ics', '"s1"')}${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`,
        ),
      )
      .mockResolvedValueOnce(
        multistatus(`${data('standup.ics', '"s1"', STANDUP)}${data('lunch.ics', '"l1"', lunch())}`),
      )
      .mockResolvedValueOnce(
        multistatus(
          `${member('standup.ics', '"s1"')}<d:response><d:href>/123456/calendars/work/lunch.ics</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response><d:sync-token>tok-2</d:sync-token>`,
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    const second = await pullCalDavCalendar(
      creds,
      { ...calendar, sync_token: 'tok-1', pushed_at: new Date().toISOString() },
      TZ,
      eventStore,
      vi.fn(),
    );
    expect(second).toMatchObject({ deleted: 1, updated: 0 });
    // The unchanged etag meant no calendar-multiget at all.
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((await all(eventStore)).map((event) => event.title)).toEqual(['Standup']);
  });

  it('falls back to a full sync when the token is refused, dropping what the server no longer has', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          multistatus(
            `${member('standup.ics', '"s1"')}${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`,
          ),
        )
        .mockResolvedValueOnce(
          multistatus(
            `${data('standup.ics', '"s1"', STANDUP)}${data('lunch.ics', '"l1"', lunch())}`,
          ),
        )
        .mockResolvedValueOnce(
          new Response('<d:error xmlns:d="DAV:"><d:valid-sync-token/></d:error>', { status: 403 }),
        )
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l1"')}<d:sync-token>tok-9</d:sync-token>`),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());

    const onSyncToken = vi.fn();
    await pullCalDavCalendar(
      creds,
      { ...calendar, sync_token: 'expired', pushed_at: new Date().toISOString() },
      TZ,
      eventStore,
      onSyncToken,
    );
    expect(onSyncToken).toHaveBeenCalledWith('tok-9');
    expect((await all(eventStore)).map((event) => event.title)).toEqual(['Lunch']);
  });

  it('records a provider win when the server changed a resource that was also edited locally', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`),
        )
        .mockResolvedValueOnce(multistatus(data('lunch.ics', '"l1"', lunch())))
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l2"')}<d:sync-token>tok-2</d:sync-token>`),
        )
        .mockResolvedValueOnce(multistatus(data('lunch.ics', '"l2"', lunch('Lunch (iCloud)')))),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    const pushedAt = new Date(Date.now() - 60_000).toISOString();
    const [event] = await all(eventStore);
    await eventStore.updateEvent(event!.id, { title: 'Lunch (Kairos)' });

    const onProviderWon = vi.fn();
    const summary = await pullCalDavCalendar(
      creds,
      { ...calendar, sync_token: 'tok-1', pushed_at: pushedAt },
      TZ,
      eventStore,
      vi.fn(),
      onProviderWon,
    );
    expect(summary.providerWon).toBe(1);
    expect(onProviderWon).toHaveBeenCalledWith(event!.id);
    expect((await all(eventStore))[0]!.title).toBe('Lunch (iCloud)');
  });

  it('writes no sync token when an incremental sync brings nothing new (#798)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(multistatus('<d:sync-token>tok-2</d:sync-token>')),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onSyncToken = vi.fn();

    await pullCalDavCalendar(
      creds,
      { ...calendar, sync_token: 'tok-1' },
      TZ,
      eventStore,
      onSyncToken,
    );
    expect(onSyncToken).not.toHaveBeenCalled();
  });
});

describe('pushCalDavCalendar', () => {
  it('creates a new local event as a new resource, with If-None-Match, and links it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 201, headers: { etag: '"n1"' } }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const created = await eventStore.createEvent({
      calendar_id: 'cal-1',
      title: 'Dentist',
      start_utc: '2026-10-07T08:00:00.000Z',
      end_utc: '2026-10-07T08:30:00.000Z',
      tz: TZ,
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
    });
    if (!created.ok) throw new Error('seed failed');

    const summary = await pushCalDavCalendar(creds, calendar, eventStore, vi.fn());
    expect(summary.pushed).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url.startsWith(WORK)).toBe(true);
    expect(url.endsWith('.ics')).toBe(true);
    expect((init.headers as Record<string, string>)['if-none-match']).toBe('*');
    expect(init.body).toContain('SUMMARY:Dentist');
    expect(init.body).toContain(`UID:${created.value.id}@kairos.app`);

    const [linked] = await all(eventStore);
    expect(linked).toMatchObject({
      provider_event_id: url,
      etag: '"n1"',
      uid: `${created.value.id}@kairos.app`,
    });
  });

  it('writes a changed linked series back whole, occurrences included, with If-Match', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        multistatus(`${member('standup.ics', '"s1"')}<d:sync-token>tok-1</d:sync-token>`),
      )
      .mockResolvedValueOnce(multistatus(data('standup.ics', '"s1"', STANDUP)))
      .mockResolvedValueOnce(new Response(null, { status: 204, headers: { etag: '"s2"' } }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    const pushedAt = new Date(Date.now() - 60_000).toISOString();
    const [standup] = await all(eventStore);
    await eventStore.updateEvent(standup!.id, { title: 'Daily standup' });

    await pushCalDavCalendar(creds, { ...calendar, pushed_at: pushedAt }, eventStore, vi.fn());
    const [url, init] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(url).toBe(`${WORK}standup.ics`);
    expect((init.headers as Record<string, string>)['if-match']).toBe('"s1"');
    expect(init.body).toContain('SUMMARY:Daily standup');
    expect(init.body).toContain('EXDATE;TZID=Europe/Zagreb:20261019T090000');
    expect(init.body).toContain('RECURRENCE-ID;TZID=Europe/Zagreb:20261012T090000');
    expect((await all(eventStore))[0]!.etag).toBe('"s2"');
  });

  it('on a 412 the server copy wins and the win is recorded', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`),
        )
        .mockResolvedValueOnce(multistatus(data('lunch.ics', '"l1"', lunch())))
        .mockResolvedValueOnce(new Response(null, { status: 412 }))
        .mockResolvedValueOnce(
          new Response(lunch('Lunch (iCloud won)'), { headers: { etag: '"l3"' } }),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    const pushedAt = new Date(Date.now() - 60_000).toISOString();
    const [event] = await all(eventStore);
    await eventStore.updateEvent(event!.id, { title: 'Lunch (Kairos)' });
    const onProviderWon = vi.fn();

    const summary = await pushCalDavCalendar(
      creds,
      { ...calendar, pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      onProviderWon,
    );
    expect(summary.providerWon).toBe(1);
    expect(onProviderWon).toHaveBeenCalledWith(event!.id);
    expect((await all(eventStore))[0]).toMatchObject({ title: 'Lunch (iCloud won)', etag: '"l3"' });
  });

  it('writes nothing to a read-only calendar, or a row the same sync just pulled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        multistatus(`${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`),
      )
      .mockResolvedValueOnce(multistatus(data('lunch.ics', '"l1"', lunch())));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const pulled = await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    const pushedAt = new Date(Date.now() - 60_000).toISOString();

    await pushCalDavCalendar(creds, { ...calendar, writable: false }, eventStore, vi.fn());
    await pushCalDavCalendar(
      creds,
      { ...calendar, pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      pulled.pulledIds,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('leaves pushed_at alone when nothing changed and nothing was pulled (#798)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onPushed = vi.fn();

    await pushCalDavCalendar(
      creds,
      { ...calendar, pushed_at: new Date(Date.now() - 60_000).toISOString() },
      eventStore,
      onPushed,
    );
    expect(onPushed).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// #284 / ADR-010 decision 4: RFC 7986 COLOR and CATEGORIES, through the ICS codecs.
describe('colour and tags over CalDAV (#284)', () => {
  function styled(extra: string[]): string {
    return lunch().replace('END:VEVENT', [...extra, 'END:VEVENT'].join('\r\n'));
  }

  async function pullTwice(
    first: string,
    second: string,
    local: { colour: string; tags: string[] },
  ) {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`),
        )
        .mockResolvedValueOnce(multistatus(data('lunch.ics', '"l1"', first)))
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l2"')}<d:sync-token>tok-2</d:sync-token>`),
        )
        .mockResolvedValueOnce(multistatus(data('lunch.ics', '"l2"', second))),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    const [event] = await all(eventStore);
    await eventStore.updateEvent(event!.id, local);
    await pullCalDavCalendar(
      creds,
      { ...calendar, sync_token: 'tok-1', pushed_at: new Date(Date.now() + 60_000).toISOString() },
      TZ,
      eventStore,
      vi.fn(),
    );
    return (await all(eventStore))[0]!;
  }

  it('reads a new resource with its colour and tags', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          multistatus(`${member('lunch.ics', '"l1"')}<d:sync-token>tok-1</d:sync-token>`),
        )
        .mockResolvedValueOnce(
          multistatus(data('lunch.ics', '"l1"', styled(['COLOR:teal', 'CATEGORIES:Food']))),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalDavCalendar(creds, calendar, TZ, eventStore, vi.fn());
    expect((await all(eventStore))[0]).toMatchObject({ colour: '#0D9488', tags: ['Food'] });
  });

  it("keeps the user's colour and tags when the server's copy carries neither", async () => {
    // Apple Calendar mostly drops COLOR when it rewrites an event.
    const event = await pullTwice(lunch(), lunch('Lunch (moved)'), {
      colour: '#DB2777',
      tags: ['Mine'],
    });
    expect(event).toMatchObject({ title: 'Lunch (moved)', colour: '#DB2777', tags: ['Mine'] });
  });

  it('takes a different colour and tags from the server', async () => {
    const event = await pullTwice(lunch(), styled(['COLOR:crimson', 'CATEGORIES:Food']), {
      colour: '#DB2777',
      tags: ['Mine'],
    });
    expect(event).toMatchObject({ colour: '#DC2626', tags: ['Food'] });
  });

  it('writes the colour and tags into the resource it puts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await eventStore.createEvent({
      calendar_id: 'cal-1',
      title: 'Tagged',
      start_utc: '2026-10-06T11:00:00.000Z',
      end_utc: '2026-10-06T12:00:00.000Z',
      tz: TZ,
      all_day: false,
      rrule: null,
      location: null,
      notes: null,
      url: null,
      busy_status: 'busy',
      alerts: [],
      alarm: false,
      colour: '#15803D',
      tags: ['Work'],
    });

    await pushCalDavCalendar(creds, calendar, eventStore, vi.fn());
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toContain('COLOR:forestgreen');
    expect(init.body).toContain('CATEGORIES:Work');
  });
});
