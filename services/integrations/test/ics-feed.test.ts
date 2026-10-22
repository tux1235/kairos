import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryEventStore, seedCalendars } from '@kairos/db';
import { diffIcsFeed, fetchIcsFeed, refreshIcsFeed } from '../src/ics-feed.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function textResponse(
  status: number,
  body: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(body, { status, headers });
}

describe('fetchIcsFeed', () => {
  it('returns the body, etag and last-modified on a fresh 200', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      textResponse(200, 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', {
        etag: '"v1"',
        'last-modified': 'Wed, 16 Sep 2026 00:00:00 GMT',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchIcsFeed('https://example.com/feed.ics');
    expect(result).toEqual({
      status: 'ok',
      body: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n',
      etag: '"v1"',
      lastModified: 'Wed, 16 Sep 2026 00:00:00 GMT',
    });
  });

  it('sends If-None-Match/If-Modified-Since from the previous refresh', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchIcsFeed('https://example.com/feed.ics', {
      etag: '"v1"',
      lastModified: 'Wed, 16 Sep 2026 00:00:00 GMT',
    });
    expect(result).toEqual({ status: 'not_modified' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['if-none-match']).toBe('"v1"');
    expect(headers['if-modified-since']).toBe('Wed, 16 Sep 2026 00:00:00 GMT');
  });

  it('rewrites webcal:// to https://', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(textResponse(200, 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'));
    vi.stubGlobal('fetch', fetchMock);

    await fetchIcsFeed('webcal://example.com/feed.ics');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://example.com/feed.ics');
  });

  it('reports a non-ok status as an error rather than throwing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })));
    const result = await fetchIcsFeed('https://example.com/feed.ics');
    expect(result.status).toBe('error');
    expect(result.message).toContain('404');
  });

  // #160: the server fetches a URL a user chose, so it must never be a way into the machine or
  // its network (SSRF) — checked on every fetch, not only at subscribe, and on every redirect.
  it.each([
    'http://127.0.0.1/feed.ics',
    'http://localhost/feed.ics',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/feed.ics',
    'http://192.168.1.10/feed.ics',
    'http://[::1]/feed.ics',
  ])('refuses %s without fetching it', async (url) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchIcsFeed(url);
    expect(result).toMatchObject({ status: 'error', message: expect.stringMatching(/public/) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('follows a redirect, but not one into a private address', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 301, headers: { location: 'https://8.8.8.8/moved.ics' } }),
      )
      .mockResolvedValueOnce(textResponse(200, 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'))
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/x.ics' } }),
      );
    vi.stubGlobal('fetch', fetchMock);

    expect((await fetchIcsFeed('https://8.8.4.4/feed.ics')).status).toBe('ok');
    expect(fetchMock.mock.calls[1]![0]).toBe('https://8.8.8.8/moved.ics');

    const refused = await fetchIcsFeed('https://8.8.4.4/other.ics');
    expect(refused).toMatchObject({ status: 'error', message: expect.stringMatching(/public/) });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('reports a network failure as an error rather than throwing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND')));
    const result = await fetchIcsFeed('https://example.com/feed.ics');
    expect(result).toEqual({ status: 'error', message: 'getaddrinfo ENOTFOUND' });
  });
});

const CAL_ID = 'cal-1';
const TZ = 'Europe/Zagreb';

function vevent(uid: string, summary: string): string {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    'DTSTART:20260920T090000Z',
    'DTEND:20260920T093000Z',
    `SUMMARY:${summary}`,
    'END:VEVENT',
  ].join('\r\n');
}

function calendar(...vevents: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...vevents, 'END:VCALENDAR'].join('\r\n');
}

describe('diffIcsFeed', () => {
  it('treats every uid as new against an empty previous set', () => {
    const diff = diffIcsFeed(new Set(), calendar(vevent('a@feed', 'A')), CAL_ID, TZ);
    expect(diff.toCreate).toHaveLength(1);
    expect(diff.toCreate[0]!.title).toBe('A');
    expect(diff.toUpdate).toEqual([]);
    expect(diff.toDelete).toEqual([]);
  });

  it('treats an already-seen uid as an update, not a duplicate create', () => {
    const diff = diffIcsFeed(
      new Set(['a@feed']),
      calendar(vevent('a@feed', 'A (renamed)')),
      CAL_ID,
      TZ,
    );
    expect(diff.toCreate).toEqual([]);
    expect(diff.toUpdate).toHaveLength(1);
    expect(diff.toUpdate[0]).toMatchObject({ uid: 'a@feed', input: { title: 'A (renamed)' } });
  });

  it('deletes a previously-seen uid missing from the fresh feed', () => {
    const diff = diffIcsFeed(
      new Set(['a@feed', 'b@feed']),
      calendar(vevent('a@feed', 'A')),
      CAL_ID,
      TZ,
    );
    expect(diff.toDelete).toEqual(['b@feed']);
  });

  it('treats a VEVENT with no UID as always new', () => {
    const noUid = [
      'BEGIN:VEVENT',
      'DTSTART:20260920T090000Z',
      'DTEND:20260920T093000Z',
      'SUMMARY:No uid',
      'END:VEVENT',
    ].join('\r\n');
    const diff = diffIcsFeed(new Set(['a@feed']), calendar(noUid), CAL_ID, TZ);
    expect(diff.toCreate).toHaveLength(1);
    expect(diff.toDelete).toEqual(['a@feed']);
  });

  it('passes through a skipped VEVENT rather than failing the whole feed', () => {
    const bad = ['BEGIN:VEVENT', 'UID:bad@feed', 'SUMMARY:No dates', 'END:VEVENT'].join('\r\n');
    const diff = diffIcsFeed(new Set(), calendar(vevent('a@feed', 'A'), bad), CAL_ID, TZ);
    expect(diff.toCreate).toHaveLength(1);
    expect(diff.skipped).toEqual([{ uid: 'bad@feed', reason: expect.any(String) }]);
  });
});

// #160: one refresh of a subscribed feed, end to end against the store.
describe('refreshIcsFeed', () => {
  function feedBody(vevents: string[]): string {
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...vevents, 'END:VCALENDAR'].join('\r\n');
  }
  /** An all-day VEVENT on `day` (`YYYYMMDD`), ending the next day. */
  function vevent(uid: string | null, summary: string, day: string, extra: string[] = []): string {
    const next = new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return [
      'BEGIN:VEVENT',
      ...(uid === null ? [] : [`UID:${uid}`]),
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replaceAll('-', '')}`,
      `SUMMARY:${summary}`,
      ...extra,
      'END:VEVENT',
    ].join('\r\n');
  }

  async function subscribed() {
    const store = createInMemoryEventStore(seedCalendars, []);
    const calendar = await store.createFeedCalendar({
      name: 'Holidays',
      feedUrl: 'https://example.com/holidays.ics',
      overlay: true,
    });
    const feed = async () => (await store.listFeedCalendars())[0]!;
    const titles = async () =>
      (
        await store.listEvents({
          from: '2000-01-01T00:00:00Z',
          to: '2100-01-01T00:00:00Z',
          calendarId: calendar.id,
        })
      )
        .map((event) => event.title)
        .sort();
    return { store, calendar, feed, titles };
  }

  const NOW = new Date('2026-09-24T08:00:00.000Z');

  it('mirrors the feed on the first refresh and records its validators', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          textResponse(
            200,
            feedBody([
              vevent('a@feed', 'Autumn break', '20261102'),
              vevent('w@feed', 'Weekly assembly', '20261005', [
                'RRULE:FREQ=WEEKLY',
                'EXDATE;VALUE=DATE:20261012',
              ]),
            ]),
            { etag: '"v1"' },
          ),
        ),
    );
    const { store, feed, titles } = await subscribed();

    const summary = await refreshIcsFeed(await feed(), store, NOW);
    expect(summary).toMatchObject({ status: 'ok', created: 2, exceptions: 1 });
    expect(await titles()).toEqual(['Autumn break', 'Weekly assembly']);
    expect(await feed()).toMatchObject({
      feed_etag: '"v1"',
      feed_error: null,
      feed_refreshed_at: NOW.toISOString(),
    });
  });

  it('updates, deletes and never duplicates across refreshes — a UID-less event included', async () => {
    const first = feedBody([
      vevent('a@feed', 'Autumn break', '20261102'),
      vevent('b@feed', 'Sports day', '20261010'),
      vevent(null, 'No UID', '20261020'),
    ]);
    const second = feedBody([
      vevent('a@feed', 'Autumn break (moved)', '20261103'),
      vevent(null, 'No UID', '20261020'),
    ]);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(textResponse(200, first))
        .mockResolvedValueOnce(textResponse(200, second)),
    );
    const { store, feed, titles } = await subscribed();

    await refreshIcsFeed(await feed(), store, NOW);
    const summary = await refreshIcsFeed(await feed(), store, NOW);
    // b@feed goes; the UID-less row is replaced (deleted and created), never kept twice.
    expect(summary).toMatchObject({ status: 'ok', updated: 1, deleted: 2, created: 1 });
    expect(await titles()).toEqual(['Autumn break (moved)', 'No UID']);
  });

  it('#779: rewrites no event the feed did not change, and only the one it did', async () => {
    const events = (sports: string) => [
      vevent('a@feed', 'Autumn break', '20261102', ['CATEGORIES:School', 'LOCATION:Zagreb']),
      vevent('b@feed', sports, '20261010'),
      vevent('w@feed', 'Weekly assembly', '20261005', ['RRULE:FREQ=WEEKLY']),
    ];
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(textResponse(200, feedBody(events('Sports day'))))
        .mockResolvedValueOnce(textResponse(200, feedBody(events('Sports day'))))
        .mockResolvedValueOnce(textResponse(200, feedBody(events('Sports day (indoors)')))),
    );
    const { store, feed, titles } = await subscribed();
    // Postgres hands instants back as `+00:00`, not ISO's `Z`.
    const listEvents = store.listEvents.bind(store);
    store.listEvents = async (query) =>
      (await listEvents(query)).map((event) => ({
        ...event,
        start_utc: event.start_utc.replace('.000Z', '+00:00'),
        end_utc: event.end_utc.replace('.000Z', '+00:00'),
      }));
    const updateEvent = vi.spyOn(store, 'updateEvent');

    await refreshIcsFeed(await feed(), store, NOW);
    const unchanged = await refreshIcsFeed(await feed(), store, NOW);
    expect(unchanged).toMatchObject({ status: 'ok', created: 0, updated: 0, deleted: 0 });
    expect(updateEvent).not.toHaveBeenCalled();

    const changed = await refreshIcsFeed(await feed(), store, NOW);
    expect(changed).toMatchObject({ status: 'ok', created: 0, updated: 1, deleted: 0 });
    expect(updateEvent).toHaveBeenCalledTimes(1);
    expect(await titles()).toEqual(['Autumn break', 'Sports day (indoors)', 'Weekly assembly']);
  });

  it('changes nothing on a 304 and sends the stored validators', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        textResponse(200, feedBody([vevent('a@feed', 'Autumn break', '20261102')]), {
          etag: '"v1"',
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    vi.stubGlobal('fetch', fetchMock);
    const { store, feed, titles } = await subscribed();

    await refreshIcsFeed(await feed(), store, NOW);
    const summary = await refreshIcsFeed(await feed(), store, NOW);
    expect(summary.status).toBe('not_modified');
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['if-none-match']).toBe('"v1"');
    expect(await titles()).toEqual(['Autumn break']);
  });

  it('keeps the last good events and records the failure when the feed breaks', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          textResponse(200, feedBody([vevent('a@feed', 'Autumn break', '20261102')]), {
            etag: '"v1"',
          }),
        )
        .mockResolvedValueOnce(textResponse(404, 'gone'))
        .mockResolvedValueOnce(textResponse(200, '<html>Not a calendar</html>')),
    );
    const { store, feed, titles } = await subscribed();
    await refreshIcsFeed(await feed(), store, NOW);

    expect((await refreshIcsFeed(await feed(), store, NOW)).status).toBe('error');
    expect(await feed()).toMatchObject({
      feed_error: expect.stringMatching(/404/),
      feed_etag: '"v1"',
    });

    expect((await refreshIcsFeed(await feed(), store, NOW)).status).toBe('error');
    expect((await feed()).feed_error).toMatch(/not an iCalendar/);
    expect(await titles()).toEqual(['Autumn break']);
  });

  // #294: a new feed is filled after `POST /v1/calendars/subscriptions` answers, and the sweep
  // finds it due (never refreshed) while that fill may still be running. Two refreshes of one
  // feed at once each saw no events and created every one.
  it('shares one refresh between callers that overlap on the same feed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        textResponse(200, feedBody([vevent('a@feed', 'Autumn break', '20261102')])),
      );
    vi.stubGlobal('fetch', fetchMock);
    const { store, feed, titles } = await subscribed();

    const [first, second] = await Promise.all([
      refreshIcsFeed(await feed(), store, NOW),
      refreshIcsFeed(await feed(), store, NOW),
    ]);

    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await titles()).toEqual(['Autumn break']);

    // Once it has finished, the next refresh is a refresh of its own.
    await refreshIcsFeed(await feed(), store, NOW);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
