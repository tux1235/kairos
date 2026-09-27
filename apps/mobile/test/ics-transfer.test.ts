import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportCalendar, importCalendar } from '../src/ics-transfer';

const API_URL = 'http://api.test';
const TOKEN = 'token-1';

function stubApi(status: number, body?: string, type = 'application/json') {
  const fetchMock = vi.fn(
    async () => new Response(body ?? null, { status, headers: { 'content-type': type } }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastRequest(fetchMock: ReturnType<typeof stubApi>) {
  const [url, init] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  return { url, init };
}

function unreachable() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Network request failed');
    }),
  );
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';

describe('exportCalendar', () => {
  it('reads the calendar’s .ics with the caller’s token', async () => {
    const fetchMock = stubApi(200, ICS, 'text/calendar; charset=utf-8');
    expect(await exportCalendar(TOKEN, 'cal 1')).toEqual({ ok: true, ics: ICS });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/calendars/cal%201/ics`);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('asks nothing when no API is configured', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    const fetchMock = stubApi(200, ICS);
    expect(await exportCalendar(TOKEN, 'c1')).toEqual({ ok: false, reason: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unavailable when the API fails or cannot be reached', async () => {
    stubApi(502, '{}');
    expect(await exportCalendar(TOKEN, 'c1')).toEqual({ ok: false, reason: 'unavailable' });
    unreachable();
    expect(await exportCalendar(TOKEN, 'c1')).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('importCalendar', () => {
  it('posts the file’s text and returns the ids that came in and what was skipped', async () => {
    const skipped = [{ uid: 'u2', reason: 'missing DTEND' }];
    const fetchMock = stubApi(
      200,
      JSON.stringify({ data: { imported: [{ id: 'e1' }, { id: 'e2' }], skipped } }),
    );
    expect(await importCalendar(TOKEN, 'c1', ICS)).toEqual({
      ok: true,
      imported: ['e1', 'e2'],
      skipped,
    });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/calendars/c1/import`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body as string)).toEqual({ ics: ICS });
  });

  it('asks nothing when no API is configured', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    const fetchMock = stubApi(200, '{}');
    expect(await importCalendar(TOKEN, 'c1', ICS)).toEqual({ ok: false, reason: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unavailable when the API fails or cannot be reached', async () => {
    stubApi(502, '{}');
    expect(await importCalendar(TOKEN, 'c1', ICS)).toEqual({ ok: false, reason: 'unavailable' });
    unreachable();
    expect(await importCalendar(TOKEN, 'c1', ICS)).toEqual({ ok: false, reason: 'unavailable' });
  });
});
