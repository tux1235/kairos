import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryEventStore, type SeedCalendar } from '@kairos/db';
import {
  UnsupportedRecurrenceError,
  graphRecurrenceToRRule,
  mapGraphEventToInput,
  pullMicrosoftCalendar,
  pushMicrosoftCalendar,
  rruleToGraphRecurrence,
} from '../src/microsoft-sync.js';
import type { GraphEvent } from '../src/microsoft-client.js';

const TZ = 'Europe/Zagreb';
const NOW = new Date('2026-10-01T00:00:00.000Z');

const calendar = {
  id: 'cal-1',
  account_connection_id: 'conn-1',
  provider_calendar_id: 'outlook-cal',
  name: 'Calendar',
  colour: '#3B82F6',
  writable: true,
  sync_token: null as string | null,
  pushed_at: null as string | null,
};

const seedCalendars: SeedCalendar[] = [
  {
    id: 'cal-1',
    owner_id: 'user-1',
    source: 'microsoft',
    name: 'Calendar',
    colour: '#3B82F6',
    visible: true,
    writable: true,
    overlay: false,
  },
];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const utc = (dateTime: string) => ({ dateTime: `${dateTime}.0000000`, timeZone: 'UTC' });

const lunch: GraphEvent = {
  id: 'ms-lunch',
  '@odata.etag': 'W/"l1"',
  iCalUId: 'lunch-uid',
  subject: 'Lunch',
  body: { contentType: 'text', content: 'Bring the plan' },
  start: utc('2026-10-06T11:00:00'),
  end: utc('2026-10-06T12:00:00'),
  isAllDay: false,
  location: { displayName: 'Canteen' },
  showAs: 'busy',
  type: 'singleInstance',
  originalStartTimeZone: 'Central European Standard Time',
};

/** Weekly on Mondays at 09:00 Zagreb (07:00Z), three times: Oct 5, 12, 19. */
const standup: GraphEvent = {
  id: 'ms-standup',
  '@odata.etag': 'W/"s1"',
  iCalUId: 'standup-uid',
  subject: 'Standup',
  start: utc('2026-10-05T07:00:00'),
  end: utc('2026-10-05T07:15:00'),
  isAllDay: false,
  showAs: 'busy',
  type: 'seriesMaster',
  originalStartTimeZone: TZ,
  recurrence: {
    pattern: { type: 'weekly', interval: 1, daysOfWeek: ['monday'], firstDayOfWeek: 'monday' },
    range: { type: 'numbered', startDate: '2026-10-05', numberOfOccurrences: 3 },
  },
};

/** Oct 5 as scheduled, Oct 12 moved to 10:00 Zagreb, Oct 19 absent — cancelled. */
const standupInstances: GraphEvent[] = [
  {
    ...standup,
    id: 'ms-standup-1',
    type: 'occurrence',
    recurrence: null,
    originalStart: '2026-10-05T07:00:00Z',
  },
  {
    ...standup,
    id: 'ms-standup-2',
    '@odata.etag': 'W/"x2"',
    type: 'exception',
    recurrence: null,
    subject: 'Standup (later)',
    start: utc('2026-10-12T08:00:00'),
    end: utc('2026-10-12T08:15:00'),
    originalStart: '2026-10-12T07:00:00Z',
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

async function all(eventStore: ReturnType<typeof createInMemoryEventStore>) {
  return eventStore.listEvents({
    from: '2000-01-01T00:00:00Z',
    to: '2100-01-01T00:00:00Z',
    calendarId: 'cal-1',
  });
}

describe('recurrence between Graph and RRULE', () => {
  it('reads each Graph pattern as an RRULE', () => {
    expect(graphRecurrenceToRRule(standup.recurrence!)).toBe('FREQ=WEEKLY;BYDAY=MO;COUNT=3');
    expect(
      graphRecurrenceToRRule({
        pattern: { type: 'relativeMonthly', interval: 2, daysOfWeek: ['tuesday'], index: 'last' },
        range: { type: 'endDate', startDate: '2026-10-27', endDate: '2027-06-30' },
      }),
    ).toBe('FREQ=MONTHLY;BYDAY=-1TU;INTERVAL=2;UNTIL=20270630');
    expect(
      graphRecurrenceToRRule({
        pattern: { type: 'absoluteYearly', interval: 1, month: 3, dayOfMonth: 14 },
        range: { type: 'noEnd', startDate: '2027-03-14' },
      }),
    ).toBe('FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=14');
  });

  it('writes an RRULE as the Graph pattern, in the series zone, and back again', () => {
    const graph = rruleToGraphRecurrence(
      'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231',
      '2026-10-05T07:00:00.000Z',
      TZ,
    );
    expect(graph).toEqual({
      pattern: {
        type: 'weekly',
        interval: 1,
        daysOfWeek: ['monday', 'wednesday'],
        firstDayOfWeek: 'monday',
      },
      range: {
        type: 'endDate',
        startDate: '2026-10-05',
        endDate: '2026-12-31',
        recurrenceTimeZone: TZ,
      },
    });
    expect(graphRecurrenceToRRule(graph)).toBe('FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231');
    expect(
      rruleToGraphRecurrence('FREQ=MONTHLY;BYDAY=2TU;COUNT=5', '2026-10-13T07:00:00.000Z', TZ)
        .pattern,
    ).toEqual({ type: 'relativeMonthly', interval: 1, daysOfWeek: ['tuesday'], index: 'second' });
  });

  it('refuses an RRULE Outlook cannot express rather than writing another one', () => {
    expect(() =>
      rruleToGraphRecurrence('FREQ=MONTHLY;BYDAY=1MO,3WE', '2026-10-05T07:00:00.000Z', TZ),
    ).toThrow(UnsupportedRecurrenceError);
  });
});

describe('mapGraphEventToInput', () => {
  it('reads the instant from UTC and the zone from a Windows zone name', () => {
    expect(mapGraphEventToInput(lunch, 'cal-1', TZ)).toMatchObject({
      title: 'Lunch',
      start_utc: '2026-10-06T11:00:00.000Z',
      end_utc: '2026-10-06T12:00:00.000Z',
      tz: 'Europe/Warsaw',
      notes: 'Bring the plan',
      location: 'Canteen',
      busy_status: 'busy',
      rrule: null,
      uid: 'lunch-uid',
    });
  });

  it('reads an all-day event as midnight in the calendar zone (ADR-008), tentative as tentative', () => {
    const input = mapGraphEventToInput(
      {
        ...lunch,
        isAllDay: true,
        showAs: 'tentative',
        start: utc('2026-11-02T00:00:00'),
        end: utc('2026-11-03T00:00:00'),
      },
      'cal-1',
      TZ,
    );
    expect(input).toMatchObject({
      all_day: true,
      tz: TZ,
      start_utc: '2026-11-01T23:00:00.000Z',
      end_utc: '2026-11-02T23:00:00.000Z',
      busy_status: 'tentative',
    });
  });
});

describe('pullMicrosoftCalendar', () => {
  it('mirrors single events and series, with moved and cancelled occurrences', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('/instances')
            ? json(200, { value: standupInstances })
            : json(200, { value: [lunch, standup] }),
        ),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    const summary = await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    expect(summary).toMatchObject({ created: 2, exceptions: 2 });
    const events = await all(eventStore);
    const series = events.find((event) => event.title === 'Standup')!;
    expect(series).toMatchObject({
      rrule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=3',
      provider_event_id: 'ms-standup',
      etag: 'W/"s1"',
    });
    const rows = await eventStore.listExceptions([series.id]);
    expect(rows.map((row) => [row.recurrence_id, row.cancelled, row.override_payload])).toEqual(
      expect.arrayContaining([
        [
          '2026-10-12T07:00:00.000Z',
          false,
          {
            title: 'Standup (later)',
            start_utc: '2026-10-12T08:00:00.000Z',
            end_utc: '2026-10-12T08:15:00.000Z',
          },
        ],
        ['2026-10-19T07:00:00.000Z', true, null],
      ]),
    );
  });

  it('leaves an unchanged etag alone and deletes what Outlook no longer lists', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(200, { value: [lunch] }))
      .mockResolvedValueOnce(json(200, { value: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [lunch] })));
    const unchanged = await pullMicrosoftCalendar(
      'a1',
      { ...calendar, pushed_at: new Date().toISOString() },
      TZ,
      eventStore,
      undefined,
      NOW,
    );
    expect(unchanged).toMatchObject({ created: 0, updated: 0, deleted: 0 });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [] })));
    const gone = await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    expect(gone.deleted).toBe(1);
    expect(await all(eventStore)).toEqual([]);
  });

  it('creates an item Graph lists twice in one pull only once (#420)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [lunch, lunch] })));
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    const summary = await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    expect(summary).toMatchObject({ created: 1, updated: 0 });
    expect((await all(eventStore)).map((event) => event.provider_event_id)).toEqual(['ms-lunch']);
  });

  it('records a provider win when Outlook changed an event also edited locally', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [lunch] })));
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    const pushedAt = new Date(Date.now() - 60_000).toISOString();
    const [event] = await all(eventStore);
    await eventStore.updateEvent(event!.id, { title: 'Lunch (Kairos)' });

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          json(200, { value: [{ ...lunch, '@odata.etag': 'W/"l2"', subject: 'Lunch (Outlook)' }] }),
        ),
    );
    const onProviderWon = vi.fn();
    const summary = await pullMicrosoftCalendar(
      'a1',
      { ...calendar, pushed_at: pushedAt },
      TZ,
      eventStore,
      onProviderWon,
      NOW,
    );
    expect(summary.providerWon).toBe(1);
    expect(onProviderWon).toHaveBeenCalledWith(event!.id);
    expect((await all(eventStore))[0]!.title).toBe('Lunch (Outlook)');
  });

  it('pulls attendees as participants and their replies (#161)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(200, {
          value: [
            {
              ...lunch,
              attendees: [
                { emailAddress: { address: 'me@outlook.com' }, status: { response: 'organizer' } },
                {
                  emailAddress: { address: 'ana@example.com' },
                  type: 'required',
                  status: { response: 'tentativelyAccepted' },
                },
                { emailAddress: { address: 'room@example.com' }, type: 'resource' },
              ],
            },
          ],
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    const [event] = await all(eventStore);
    expect(
      (await eventStore.listParticipants([event!.id])).map((p) => [p.email, p.role, p.rsvp_status]),
    ).toEqual([
      ['me@outlook.com', 'organiser', 'accepted'],
      ['ana@example.com', 'required', 'tentative'],
    ]);
  });
});

describe('pushMicrosoftCalendar', () => {
  async function linkedLunch() {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [lunch] })));
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    const pushedAt = new Date(Date.now() - 60_000).toISOString();
    const [event] = await all(eventStore);
    await eventStore.updateEvent(event!.id, { title: 'Lunch (moved)' });
    return { eventStore, pushedAt, eventId: event!.id };
  }

  it('creates a new local series in Outlook with its recurrence, and links it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        json(201, { ...standup, id: 'ms-new', '@odata.etag': 'W/"n1"', iCalUId: 'new-uid' }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const created = await eventStore.createEvent({
      calendar_id: 'cal-1',
      title: 'Standup',
      start_utc: '2026-10-05T07:00:00.000Z',
      end_utc: '2026-10-05T07:15:00.000Z',
      tz: TZ,
      all_day: false,
      rrule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=3',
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

    const summary = await pushMicrosoftCalendar('a1', calendar, eventStore, vi.fn());
    expect(summary.pushed).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.microsoft.com/v1.0/me/calendars/outlook-cal/events');
    const body = JSON.parse(init.body as string);
    expect(body.start).toEqual({ dateTime: '2026-10-05T09:00:00', timeZone: TZ });
    expect(body.recurrence.pattern).toMatchObject({ type: 'weekly', daysOfWeek: ['monday'] });
    expect(body.recurrence.range).toMatchObject({ type: 'numbered', numberOfOccurrences: 3 });
    expect((await all(eventStore))[0]).toMatchObject({
      provider_event_id: 'ms-new',
      etag: 'W/"n1"',
      uid: 'new-uid',
    });
  });

  it('patches a changed linked event with If-Match, storing the new etag', async () => {
    const { eventStore, pushedAt } = await linkedLunch();
    const fetchMock = vi.fn().mockResolvedValue(json(200, { ...lunch, '@odata.etag': 'W/"l2"' }));
    vi.stubGlobal('fetch', fetchMock);

    await pushMicrosoftCalendar('a1', { ...calendar, pushed_at: pushedAt }, eventStore, vi.fn());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.microsoft.com/v1.0/me/events/ms-lunch');
    expect(init.method).toBe('PATCH');
    expect((init.headers as Record<string, string>)['if-match']).toBe('W/"l1"');
    expect(JSON.parse(init.body as string).subject).toBe('Lunch (moved)');
    expect((await all(eventStore))[0]!.etag).toBe('W/"l2"');
  });

  it("on a 412 Outlook's copy wins and the win is recorded", async () => {
    const { eventStore, pushedAt, eventId } = await linkedLunch();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('', { status: 412 }))
        .mockResolvedValueOnce(
          json(200, { ...lunch, '@odata.etag': 'W/"l3"', subject: 'Lunch (Outlook won)' }),
        ),
    );
    const onProviderWon = vi.fn();
    const summary = await pushMicrosoftCalendar(
      'a1',
      { ...calendar, pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      onProviderWon,
    );
    expect(summary.providerWon).toBe(1);
    expect(onProviderWon).toHaveBeenCalledWith(eventId);
    expect((await all(eventStore))[0]).toMatchObject({
      title: 'Lunch (Outlook won)',
      etag: 'W/"l3"',
    });
  });

  it('cancels an occurrence by deleting its instance', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('/instances')
            ? json(200, { value: standupInstances })
            : json(200, { value: [standup] }),
        ),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const pulled = await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    const pushedAt = new Date(Date.now() - 60_000).toISOString();
    const [series] = await all(eventStore);
    await eventStore.upsertException({
      event_id: series!.id,
      recurrence_id: '2026-10-05T07:00:00.000Z',
      cancelled: true,
      override_payload: null,
    });

    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : json(200, { value: standupInstances }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const summary = await pushMicrosoftCalendar(
      'a1',
      { ...calendar, pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      pulled.pulledIds,
    );
    expect(summary).toMatchObject({ pushed: 1, failed: 0 });
    const deleted = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE');
    expect(deleted![0]).toBe('https://graph.microsoft.com/v1.0/me/events/ms-standup-1');
  });

  it('leaves pushed_at alone when nothing changed and nothing was pulled (#798)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onPushed = vi.fn();

    await pushMicrosoftCalendar(
      'a1',
      { ...calendar, pushed_at: new Date(Date.now() - 60_000).toISOString() },
      eventStore,
      onPushed,
    );
    expect(onPushed).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// #284 / ADR-010 decision 4: tags are Outlook's categories; an event with no Kairos colour takes
// its first category's colour when read.
describe('colour and tags on Outlook (#284)', () => {
  const tagged: GraphEvent = { ...lunch, categories: ['Work', 'Lunches'] };

  function graph(categories: Response) {
    return vi.fn((url: string) =>
      Promise.resolve(
        url.includes('/outlook/masterCategories') ? categories : json(200, { value: [tagged] }),
      ),
    );
  }

  it("reads categories as tags, and the first category's colour as the event's", async () => {
    vi.stubGlobal(
      'fetch',
      graph(
        json(200, {
          value: [
            { displayName: 'Lunches', color: 'preset0' },
            { displayName: 'Work', color: 'preset7' },
          ],
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    expect((await all(eventStore))[0]).toMatchObject({
      tags: ['Work', 'Lunches'],
      colour: '#3B82F6',
    });
  });

  it('still pulls, with the tags and no colour, when the category colours cannot be read', async () => {
    vi.stubGlobal('fetch', graph(json(403, { error: { code: 'ErrorAccessDenied' } })));
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    expect((await all(eventStore))[0]).toMatchObject({ tags: ['Work', 'Lunches'], colour: null });
  });

  it("never replaces the user's own colour with a category's", async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [lunch] })));
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    const [event] = await all(eventStore);
    await eventStore.updateEvent(event!.id, { colour: '#B7791F' });

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('/outlook/masterCategories')
            ? json(200, { value: [{ displayName: 'Work', color: 'preset7' }] })
            : json(200, { value: [{ ...tagged, '@odata.etag': 'W/"l2"' }] }),
        ),
      ),
    );
    await pullMicrosoftCalendar(
      'a1',
      { ...calendar, pushed_at: new Date(Date.now() + 60_000).toISOString() },
      TZ,
      eventStore,
      undefined,
      NOW,
    );
    expect((await all(eventStore))[0]).toMatchObject({
      tags: ['Work', 'Lunches'],
      colour: '#B7791F',
    });
  });

  it('writes tags as categories', async () => {
    const { eventStore, pushedAt, eventId } = await linkedLunchForTags();
    await eventStore.updateEvent(eventId, { tags: ['Work'] });
    const fetchMock = vi.fn().mockResolvedValue(json(200, { ...lunch, '@odata.etag': 'W/"l2"' }));
    vi.stubGlobal('fetch', fetchMock);

    await pushMicrosoftCalendar('a1', { ...calendar, pushed_at: pushedAt }, eventStore, vi.fn());
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).categories).toEqual(['Work']);
  });

  async function linkedLunchForTags() {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { value: [lunch] })));
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullMicrosoftCalendar('a1', calendar, TZ, eventStore, undefined, NOW);
    const [event] = await all(eventStore);
    return {
      eventStore,
      pushedAt: new Date(Date.now() - 60_000).toISOString(),
      eventId: event!.id,
    };
  }
});
