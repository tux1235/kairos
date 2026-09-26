/**
 * #158: CalDAV (RFC 4791) over HTTP, with RFC 6578's `sync-collection` for incremental sync. Built
 * for iCloud, which authenticates with an Apple ID and an app-specific password (Basic auth; no
 * OAuth exists for it), but nothing here is iCloud-only beyond `ICLOUD_CALDAV_URL`.
 *
 * Each calendar object resource is one `.ics` file holding one event — its series master plus any
 * `RECURRENCE-ID` overrides and `EXDATE`s — so `caldav-sync.ts` reads and writes them with the ICS
 * codecs (#223, #159) rather than a second mapping. This file is only the transport: discovery
 * (principal → calendar home → calendars), `sync-collection`, `calendar-multiget`, and a
 * conditional `PUT`. WebDAV answers in XML; `fast-xml-parser` reads it with namespace prefixes
 * removed, since servers spell them differently (`d:`, `D:`, none).
 */
import { XMLParser } from 'fast-xml-parser';
import { PreconditionFailedError } from './google-client.js';

export const ICLOUD_CALDAV_URL = 'https://caldav.icloud.com';

export interface CalDavCredentials {
  username: string;
  /** For iCloud, an app-specific password — never the Apple ID's own. */
  password: string;
}

/** The server refused the credentials (`401`) — only reconnecting fixes it (#257's rule). */
export class CalDavAuthError extends Error {
  override name = 'CalDavAuthError';
}

/** RFC 6578 §3.2: the server no longer honours the sync token — redo a full sync. */
export class CalDavSyncTokenInvalidError extends Error {
  override name = 'CalDavSyncTokenInvalidError';
}

export interface CalDavCalendar {
  /** The collection's absolute URL, trailing slash included — `calendar.provider_calendar_id`. */
  url: string;
  name: string;
  /** `#RRGGBB`, from Apple's `calendar-color` (which appends alpha) when the server has one. */
  colour: string | undefined;
  writable: boolean;
}

export interface CalDavResource {
  /** Absolute URL — `event.provider_event_id`. */
  href: string;
  etag: string;
  calendarData: string;
}

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseTagValue: false,
  // Numeric character references too: some servers send each CR in `calendar-data` as `&#13;`,
  // which would otherwise end every ICS value in a literal `&#13;`.
  htmlEntities: true,
  isArray: (name) => ['response', 'propstat', 'href', 'comp', 'privilege'].includes(name),
});

type XmlNode = Record<string, unknown>;

interface DavResponse {
  href: string;
  /** The response's own status — `sync-collection` reports a deleted member this way. */
  status: string | undefined;
  /** Every property from a `200` propstat. */
  props: XmlNode;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value !== null && typeof value === 'object' && '#text' in value) {
    return String((value as XmlNode)['#text']);
  }
  return '';
}

function parseMultistatus(body: string): { responses: DavResponse[]; syncToken?: string } {
  const multistatus = (parser.parse(body) as XmlNode).multistatus as XmlNode | undefined;
  const responses = ((multistatus?.response as XmlNode[] | undefined) ?? []).map((response) => {
    const props: XmlNode = {};
    for (const propstat of (response.propstat as XmlNode[] | undefined) ?? []) {
      if (!/\s200\s/.test(`${text(propstat.status)} `)) continue;
      Object.assign(props, propstat.prop as XmlNode);
    }
    return {
      href: text((response.href as unknown[])[0]),
      status: response.status === undefined ? undefined : text(response.status),
      props,
    };
  });
  const syncToken = multistatus?.['sync-token'];
  return { responses, syncToken: syncToken === undefined ? undefined : text(syncToken) };
}

function authorization(creds: CalDavCredentials): string {
  return `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString('base64')}`;
}

async function dav(
  creds: CalDavCredentials,
  method: string,
  url: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<Response> {
  const response = await fetch(url, {
    method,
    headers: {
      authorization: authorization(creds),
      ...(body === undefined ? {} : { 'content-type': 'application/xml; charset=utf-8' }),
      ...headers,
    },
    body,
  });
  if (response.status === 401) throw new CalDavAuthError(`CalDAV ${method}: 401 Unauthorized`);
  return response;
}

async function propfind(
  creds: CalDavCredentials,
  url: string,
  depth: '0' | '1',
  props: string,
): Promise<DavResponse[]> {
  const response = await dav(
    creds,
    'PROPFIND',
    url,
    { depth },
    `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`,
  );
  if (response.status !== 207) throw new Error(`CalDAV PROPFIND ${url}: ${response.status}`);
  return parseMultistatus(await response.text()).responses;
}

function hrefOf(value: unknown, base: string): string {
  const href = text(((value as XmlNode | undefined)?.href as unknown[] | undefined)?.[0]);
  if (!href) throw new Error('CalDAV: an expected href was missing');
  return new URL(href, base).toString();
}

/** RFC 4791 §6.2.1 / RFC 5397: the calendars a user can see that hold events. */
export async function discoverCalDavCalendars(
  creds: CalDavCredentials,
  serverUrl: string,
): Promise<CalDavCalendar[]> {
  const root = new URL('/', serverUrl).toString();
  const [principal] = await propfind(creds, root, '0', '<d:current-user-principal/>');
  const principalUrl = hrefOf(principal?.props['current-user-principal'], root);
  const [home] = await propfind(creds, principalUrl, '0', '<c:calendar-home-set/>');
  const homeUrl = hrefOf(home?.props['calendar-home-set'], principalUrl);

  const members = await propfind(
    creds,
    homeUrl,
    '1',
    '<d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/>',
  );
  const calendars: CalDavCalendar[] = [];
  for (const member of members) {
    const resourcetype = member.props.resourcetype as XmlNode | undefined;
    if (resourcetype === undefined || !('calendar' in resourcetype)) continue;
    const comps = ((member.props['supported-calendar-component-set'] as XmlNode | undefined)
      ?.comp ?? []) as XmlNode[];
    // A server that doesn't say supports everything (RFC 4791 §5.2.3); iCloud's Reminders
    // lists say VTODO only and are not calendars of events.
    if (comps.length > 0 && !comps.some((comp) => comp.name === 'VEVENT')) continue;
    // No privilege set at all means the server didn't restrict it; a real refusal is a 403 on PUT.
    const privilegeSet = member.props['current-user-privilege-set'] as XmlNode | undefined;
    const privileges = (privilegeSet?.privilege ?? []) as XmlNode[];
    const colour = text(member.props['calendar-color']).slice(0, 7);
    calendars.push({
      url: new URL(member.href, homeUrl).toString(),
      name: text(member.props.displayname) || 'Calendar',
      colour: /^#[0-9a-fA-F]{6}$/.test(colour) ? colour : undefined,
      writable:
        privilegeSet === undefined ||
        privileges.some((p) => 'write' in p || 'write-content' in p || 'all' in p),
    });
  }
  return calendars;
}

/** RFC 6578: what changed in a calendar since `syncToken` (`null`: everything, a full sync). */
export async function syncCalDavCollection(
  creds: CalDavCredentials,
  calendarUrl: string,
  syncToken: string | null,
): Promise<{ changed: { href: string; etag: string }[]; deleted: string[]; syncToken: string }> {
  const response = await dav(
    creds,
    'REPORT',
    calendarUrl,
    { depth: '1' },
    `<?xml version="1.0" encoding="utf-8"?>
<d:sync-collection xmlns:d="DAV:"><d:sync-token>${syncToken ?? ''}</d:sync-token><d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>`,
  );
  const body = await response.text();
  if ((response.status === 403 || response.status === 409) && /valid-sync-token/.test(body)) {
    throw new CalDavSyncTokenInvalidError('CalDAV sync token is no longer valid');
  }
  if (response.status !== 207) throw new Error(`CalDAV sync-collection: ${response.status}`);

  const { responses, syncToken: next } = parseMultistatus(body);
  if (next === undefined) throw new Error('CalDAV sync-collection returned no sync-token');
  const self = new URL(calendarUrl).pathname;
  const changed: { href: string; etag: string }[] = [];
  const deleted: string[] = [];
  for (const response of responses) {
    const href = new URL(response.href, calendarUrl).toString();
    if (new URL(href).pathname === self) continue;
    if (response.status !== undefined && /\s404\s/.test(`${response.status} `)) {
      deleted.push(href);
    } else if (response.props.getetag !== undefined) {
      changed.push({ href, etag: text(response.props.getetag) });
    }
  }
  return { changed, deleted, syncToken: next };
}

/** RFC 4791 §7.9: several resources in one request. */
export async function multigetCalDav(
  creds: CalDavCredentials,
  calendarUrl: string,
  hrefs: string[],
): Promise<CalDavResource[]> {
  const resources: CalDavResource[] = [];
  for (let start = 0; start < hrefs.length; start += 50) {
    const batch = hrefs
      .slice(start, start + 50)
      .map((href) => `<d:href>${new URL(href).pathname}</d:href>`)
      .join('');
    const response = await dav(
      creds,
      'REPORT',
      calendarUrl,
      { depth: '1' },
      `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop>${batch}</c:calendar-multiget>`,
    );
    if (response.status !== 207) throw new Error(`CalDAV calendar-multiget: ${response.status}`);
    for (const item of parseMultistatus(await response.text()).responses) {
      const calendarData = text(item.props['calendar-data']);
      if (!calendarData) continue;
      resources.push({
        href: new URL(item.href, calendarUrl).toString(),
        etag: text(item.props.getetag),
        calendarData,
      });
    }
  }
  return resources;
}

/** One resource, fresh — what a `412` re-reads. `null` if it is gone. */
export async function getCalDavResource(
  creds: CalDavCredentials,
  href: string,
): Promise<CalDavResource | null> {
  const response = await dav(creds, 'GET', href);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`CalDAV GET: ${response.status}`);
  return { href, etag: response.headers.get('etag') ?? '', calendarData: await response.text() };
}

/**
 * Writes one resource. `etag: null` creates it (`If-None-Match: *`, so an existing resource is
 * never overwritten); otherwise `If-Match` makes a moved server copy a `412` →
 * `PreconditionFailedError`, and the provider wins (SSD §6.6). Returns the new etag, or `null` when
 * the server doesn't send one (allowed; the next sync reads it).
 */
export async function putCalDavResource(
  creds: CalDavCredentials,
  href: string,
  ics: string,
  etag: string | null,
): Promise<string | null> {
  const response = await dav(
    creds,
    'PUT',
    href,
    {
      'content-type': 'text/calendar; charset=utf-8',
      ...(etag === null ? { 'if-none-match': '*' } : { 'if-match': etag }),
    },
    ics,
  );
  if (response.status === 412) throw new PreconditionFailedError('CalDAV resource etag mismatch');
  if (!response.ok) throw new Error(`CalDAV PUT: ${response.status}`);
  return response.headers.get('etag');
}

/** #285: deletes one resource, `If-Match` its etag so a copy changed since is left alone (`412` →
 * `PreconditionFailedError`; the server wins). Already gone (`404`) is success. */
export async function deleteCalDavResource(
  creds: CalDavCredentials,
  href: string,
  etag: string | null,
): Promise<void> {
  const response = await dav(creds, 'DELETE', href, etag === null ? {} : { 'if-match': etag });
  if (response.status === 404) return;
  if (response.status === 412) throw new PreconditionFailedError('CalDAV resource etag mismatch');
  if (!response.ok) throw new Error(`CalDAV DELETE: ${response.status}`);
}
