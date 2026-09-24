import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CalDavAuthError,
  CalDavSyncTokenInvalidError,
  discoverCalDavCalendars,
  getCalDavResource,
  multigetCalDav,
  putCalDavResource,
  syncCalDavCollection,
} from '../src/caldav-client.js';
import { PreconditionFailedError } from '../src/google-client.js';

const creds = { username: 'me@icloud.com', password: 'abcd-efgh-ijkl-mnop' };
const SERVER = 'https://caldav.icloud.com';
const HOME = 'https://p42-caldav.icloud.com/123456/calendars/';
const WORK = `${HOME}work/`;

function xml(status: number, body: string): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/xml' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('discoverCalDavCalendars', () => {
  it('follows principal → calendar home → event calendars, with name, colour and writability', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        xml(
          207,
          `<?xml version="1.0"?>
<multistatus xmlns="DAV:"><response><href>/</href><propstat><prop>
<current-user-principal><href>/123456/principal/</href></current-user-principal>
</prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>`,
        ),
      )
      .mockResolvedValueOnce(
        xml(
          207,
          `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response>
<d:href>/123456/principal/</d:href><d:propstat><d:prop>
<c:calendar-home-set><d:href>${HOME}</d:href></c:calendar-home-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`,
        ),
      )
      .mockResolvedValueOnce(
        xml(
          207,
          `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">
<d:response><d:href>/123456/calendars/</d:href><d:propstat><d:prop>
<d:resourcetype><d:collection/></d:resourcetype></d:prop>
<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
<d:response><d:href>/123456/calendars/work/</d:href><d:propstat><d:prop>
<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
<d:displayname>Work</d:displayname>
<a:calendar-color>#FF2968FF</a:calendar-color>
<c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>
<d:current-user-privilege-set><d:privilege><d:read/></d:privilege><d:privilege><d:write/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
<d:response><d:href>/123456/calendars/holidays/</d:href><d:propstat><d:prop>
<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
<d:displayname>Holidays</d:displayname>
<c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>
<d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
<d:response><d:href>/123456/calendars/reminders/</d:href><d:propstat><d:prop>
<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
<d:displayname>Reminders</d:displayname>
<c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`,
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const calendars = await discoverCalDavCalendars(creds, SERVER);
    expect(calendars).toEqual([
      { url: WORK, name: 'Work', colour: '#FF2968', writable: true },
      { url: `${HOME}holidays/`, name: 'Holidays', colour: undefined, writable: false },
    ]);
    const [firstUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(firstUrl).toBe(`${SERVER}/`);
    expect(init.method).toBe('PROPFIND');
    const headers = init.headers as Record<string, string>;
    expect(headers.depth).toBe('0');
    expect(headers.authorization).toBe(
      `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString('base64')}`,
    );
    expect((fetchMock.mock.calls[2]![1] as RequestInit).headers).toMatchObject({ depth: '1' });
  });

  it('turns a 401 into CalDavAuthError — only reconnecting fixes it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 401 })));
    await expect(discoverCalDavCalendars(creds, SERVER)).rejects.toThrow(CalDavAuthError);
  });
});

describe('syncCalDavCollection', () => {
  it('reports changed and deleted members and the new sync token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      xml(
        207,
        `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:">
<d:response><d:href>/123456/calendars/work/a.ics</d:href><d:propstat><d:prop>
<d:getetag>"etag-a"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
<d:response><d:href>/123456/calendars/work/gone.ics</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>
<d:sync-token>https://caldav.icloud.com/sync/2</d:sync-token>
</d:multistatus>`,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncCalDavCollection(creds, WORK, 'https://caldav.icloud.com/sync/1');
    expect(result).toEqual({
      changed: [{ href: `${WORK}a.ics`, etag: '"etag-a"' }],
      deleted: [`${WORK}gone.ics`],
      syncToken: 'https://caldav.icloud.com/sync/2',
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('REPORT');
    expect(init.body).toContain('<d:sync-token>https://caldav.icloud.com/sync/1</d:sync-token>');
  });

  it('throws CalDavSyncTokenInvalidError when the server no longer honours the token', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(xml(403, '<d:error xmlns:d="DAV:"><d:valid-sync-token/></d:error>')),
    );
    await expect(syncCalDavCollection(creds, WORK, 'stale')).rejects.toThrow(
      CalDavSyncTokenInvalidError,
    );
  });
});

describe('multigetCalDav', () => {
  it('returns each resource with its etag and calendar data, entities decoded', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      xml(
        207,
        `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
<d:response><d:href>/123456/calendars/work/a.ics</d:href><d:propstat><d:prop>
<d:getetag>"etag-a"</d:getetag>
<c:calendar-data>BEGIN:VCALENDAR&#13;
SUMMARY:Tom &amp; Jerry&#13;
END:VCALENDAR&#13;
</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const [resource] = await multigetCalDav(creds, WORK, [`${WORK}a.ics`]);
    expect(resource).toMatchObject({ href: `${WORK}a.ics`, etag: '"etag-a"' });
    expect(resource!.calendarData).toContain('SUMMARY:Tom & Jerry');
    expect(resource!.calendarData).not.toContain('&#13;');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toContain('<d:href>/123456/calendars/work/a.ics</d:href>');
  });
});

describe('getCalDavResource / putCalDavResource', () => {
  it('reads one resource back with its etag', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', { headers: { etag: '"e1"' } }),
        ),
    );
    expect(await getCalDavResource(creds, `${WORK}a.ics`)).toEqual({
      href: `${WORK}a.ics`,
      etag: '"e1"',
      calendarData: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n',
    });
  });

  it('creates with If-None-Match and updates with If-Match, returning the new etag', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 201, headers: { etag: '"e1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 204, headers: { etag: '"e2"' } }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await putCalDavResource(creds, `${WORK}new.ics`, 'ICS', null)).toBe('"e1"');
    expect(await putCalDavResource(creds, `${WORK}new.ics`, 'ICS', '"e1"')).toBe('"e2"');
    const created = (fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    const updated = (fetchMock.mock.calls[1]![1] as RequestInit).headers as Record<string, string>;
    expect(created['if-none-match']).toBe('*');
    expect(updated['if-match']).toBe('"e1"');
    expect(created['content-type']).toBe('text/calendar; charset=utf-8');
  });

  it('turns a 412 into PreconditionFailedError — the server copy moved', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 412 })));
    await expect(putCalDavResource(creds, `${WORK}a.ics`, 'ICS', '"stale"')).rejects.toThrow(
      PreconditionFailedError,
    );
  });
});
