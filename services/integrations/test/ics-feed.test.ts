import { afterEach, describe, expect, it, vi } from 'vitest';
import { diffIcsFeed, fetchIcsFeed } from '../src/ics-feed.js';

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
