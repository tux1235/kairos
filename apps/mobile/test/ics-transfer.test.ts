import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredEvent } from '../src/calendar-store';
import { exportCalendar, exportLosses, importCalendar, importLosses } from '../src/ics-transfer';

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
  it('posts the file’s text and counts what came in and what was skipped', async () => {
    const skipped = [{ uid: 'u2', reason: 'missing DTEND' }];
    const fetchMock = stubApi(
      200,
      JSON.stringify({ data: { imported: [{ id: 'e1' }, { id: 'e2' }], skipped } }),
    );
    expect(await importCalendar(TOKEN, 'c1', ICS)).toEqual({ ok: true, imported: 2, skipped });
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

function event(id: string, calendarId: string, extra: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id,
    calendarId,
    title: id,
    startMs: 0,
    endMs: 3_600_000,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: 'FREQ=WEEKLY',
    ...extra,
  } as StoredEvent;
}

describe('exportLosses', () => {
  it('counts the calendar’s cancelled and moved occurrences, which the export leaves out', () => {
    const events = [
      event('a', 'c1', { exdates: [1, 2] }),
      event('b', 'c1', { overrides: [{ at: 3, patch: { title: 'Moved' } }] }),
      event('c', 'c1'),
      event('d', 'c2', { exdates: [4], overrides: [{ at: 5, patch: {} }] }),
    ];
    expect(exportLosses(events, 'c1')).toEqual({ cancelled: 2, moved: 1 });
  });

  it('is nothing for a calendar with no single-occurrence changes', () => {
    expect(exportLosses([event('a', 'c1'), event('b', 'c1', { exdates: [] })], 'c1')).toEqual({
      cancelled: 0,
      moved: 0,
    });
  });
});

describe('importLosses', () => {
  it('counts cancelled dates and moved occurrences, which the import gets wrong (#223)', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:series',
      'RRULE:FREQ=WEEKLY',
      'EXDATE;TZID=Europe/Zagreb:20260901T090000,20260908T090000',
      'EXDATE;TZID=Europe/Zagreb:20260915T090000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:series',
      'RECURRENCE-ID;TZID=Europe/Zagreb:20260922T090000',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    expect(importLosses(ics)).toEqual({ cancelled: 3, moved: 1 });
  });

  it('reads a folded EXDATE whole and ignores a property that merely contains the name', () => {
    const ics = [
      'BEGIN:VEVENT',
      'EXDATE:20260901T090000Z,',
      ' 20260908T090000Z',
      'DESCRIPTION:no RECURRENCE-ID here',
      'X-EXDATE-NOTE:not one either',
      'END:VEVENT',
    ].join('\n');
    expect(importLosses(ics)).toEqual({ cancelled: 2, moved: 0 });
  });

  it('is nothing for a file without either', () => {
    expect(importLosses(ICS)).toEqual({ cancelled: 0, moved: 0 });
  });
});
