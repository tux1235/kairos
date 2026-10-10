/**
 * #158: Microsoft Graph (Outlook / Microsoft 365 calendars) over HTTP — OAuth 2.0 (v2 endpoint,
 * the `common` tenant, so work and personal accounts both work) and the calendar/event calls
 * `microsoft-sync.ts` needs. Same shape and error classes as `google-client.ts`: a `401` or a
 * refused grant is `MicrosoftAuthError` (reconnect), a `412` on a conditional write is
 * `PreconditionFailedError` (the provider wins).
 *
 * Every event read asks for `Prefer: outlook.timezone="UTC"`, so `start`/`end` come back as UTC
 * wall-clock and never need a Windows zone table to become an instant; the event's own zone is
 * read from `originalStartTimeZone` for `event.tz` only (`microsoft-sync.ts`).
 *
 * **Unverified against the live service**: no Azure app registration exists yet (PROJECT.md).
 * The shapes follow Graph v1.0's documentation and are pinned by mocked-`fetch` tests, the same
 * footing #157's Google client started on.
 */
import { PreconditionFailedError } from './google-client.js';

export const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
// `MailboxSettings.Read` is only for the category colours (#284). A connection made before it was
// asked for does without them, since `listMicrosoftCategoryColours` falls back to none.
const SCOPES = 'offline_access openid email User.Read Calendars.ReadWrite MailboxSettings.Read';
const PREFER_UTC = { prefer: 'outlook.timezone="UTC"' };

export interface MicrosoftOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** The grant is gone (a `401`, or a refresh Microsoft refused) — only reconnecting fixes it. */
export class MicrosoftAuthError extends Error {
  override name = 'MicrosoftAuthError';
}

export interface MicrosoftTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

export interface MicrosoftCalendar {
  id: string;
  name: string;
  canEdit?: boolean;
  /** `#rrggbb`, or empty when the calendar uses its automatic colour. */
  hexColor?: string;
}

export interface GraphDateTime {
  /** Wall-clock, no offset (`2026-10-05T07:00:00.0000000`) — in `timeZone`. */
  dateTime: string;
  timeZone: string;
}

export interface GraphRecurrence {
  pattern: {
    type:
      | 'daily'
      | 'weekly'
      | 'absoluteMonthly'
      | 'relativeMonthly'
      | 'absoluteYearly'
      | 'relativeYearly';
    interval: number;
    daysOfWeek?: string[];
    dayOfMonth?: number;
    month?: number;
    index?: 'first' | 'second' | 'third' | 'fourth' | 'last';
    firstDayOfWeek?: string;
  };
  range: {
    type: 'endDate' | 'noEnd' | 'numbered';
    startDate: string;
    endDate?: string;
    numberOfOccurrences?: number;
    recurrenceTimeZone?: string;
  };
}

export interface GraphAttendee {
  emailAddress: { address: string; name?: string };
  type?: 'required' | 'optional' | 'resource';
  status?: {
    response?:
      'none' | 'organizer' | 'tentativelyAccepted' | 'accepted' | 'declined' | 'notResponded';
  };
  /** #161: the new time this attendee proposed (iTIP COUNTER), seen on the organiser's copy. */
  proposedNewTime?: { start: GraphDateTime; end: GraphDateTime };
}

export interface GraphEvent {
  id: string;
  '@odata.etag'?: string;
  iCalUId?: string;
  subject?: string;
  body?: { contentType: 'text' | 'html'; content: string };
  bodyPreview?: string;
  start: GraphDateTime;
  end: GraphDateTime;
  isAllDay?: boolean;
  location?: { displayName?: string };
  showAs?: 'free' | 'tentative' | 'busy' | 'oof' | 'workingElsewhere' | 'unknown';
  type?: 'singleInstance' | 'occurrence' | 'exception' | 'seriesMaster';
  seriesMasterId?: string;
  /** On an occurrence or exception: where the series would have put it (an ISO instant). */
  originalStart?: string;
  originalStartTimeZone?: string;
  recurrence?: GraphRecurrence | null;
  attendees?: GraphAttendee[];
  /** #284: the event's categories, which are Kairos's tags. */
  categories?: string[];
}

/** What Kairos writes — `recurrence: null` clears a series back to one event. */
export interface GraphEventWrite {
  subject: string;
  body: { contentType: 'text'; content: string };
  start: GraphDateTime;
  end: GraphDateTime;
  isAllDay: boolean;
  location: { displayName: string };
  showAs: 'free' | 'tentative' | 'busy';
  recurrence?: GraphRecurrence | null;
  attendees?: GraphAttendee[];
  categories: string[];
}

function bearer(accessToken: string): Record<string, string> {
  return { authorization: `Bearer ${accessToken}` };
}

async function fail(response: Response, what: string): Promise<never> {
  const detail = await response.text().catch(() => '');
  if (response.status === 401) throw new MicrosoftAuthError(`${what}: 401 ${detail}`);
  throw new Error(`${what}: ${response.status} ${detail}`);
}

export function getMicrosoftAuthUrl(config: MicrosoftOAuthConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: config.redirectUri,
    response_mode: 'query',
    scope: SCOPES,
    state,
    prompt: 'select_account',
  });
  return `${AUTHORITY}/authorize?${params.toString()}`;
}

async function tokenRequest(
  config: MicrosoftOAuthConfig,
  grant: Record<string, string>,
): Promise<MicrosoftTokens> {
  const response = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      scope: SCOPES,
      ...grant,
    }).toString(),
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!response.ok || !body.access_token) {
    // `invalid_grant`: the refresh token was revoked or expired — reconnecting is the way out.
    if (response.status === 400 || response.status === 401) {
      throw new MicrosoftAuthError(`Microsoft token: ${body.error ?? response.status}`);
    }
    throw new Error(`Microsoft token: ${response.status} ${body.error ?? ''}`);
  }
  if (!body.refresh_token) throw new MicrosoftAuthError('Microsoft returned no refresh_token');
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: new Date(Date.now() + (body.expires_in ?? 3600) * 1000).toISOString(),
  };
}

export function exchangeMicrosoftCode(
  config: MicrosoftOAuthConfig,
  code: string,
): Promise<MicrosoftTokens> {
  return tokenRequest(config, { grant_type: 'authorization_code', code });
}

/** Microsoft rotates the refresh token on every refresh; the new one must be stored. */
export function refreshMicrosoftAccessToken(
  config: MicrosoftOAuthConfig,
  refreshToken: string,
): Promise<MicrosoftTokens> {
  return tokenRequest(config, { grant_type: 'refresh_token', refresh_token: refreshToken });
}

async function get<T>(accessToken: string, url: string, what: string): Promise<T> {
  const response = await fetch(url, { headers: { ...bearer(accessToken), ...PREFER_UTC } });
  if (!response.ok) return fail(response, what);
  return (await response.json()) as T;
}

async function getAll<T>(accessToken: string, url: string, what: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | undefined = url;
  while (next !== undefined) {
    const page: { value?: T[]; '@odata.nextLink'?: string } = await get(accessToken, next, what);
    items.push(...(page.value ?? []));
    next = page['@odata.nextLink'];
  }
  return items;
}

/** The account's address — what keys its connection (#211's rule, for Microsoft). */
export async function getMicrosoftAccount(accessToken: string): Promise<string> {
  const me = await get<{ mail?: string | null; userPrincipalName?: string }>(
    accessToken,
    `${GRAPH_BASE}/me?$select=mail,userPrincipalName`,
    'Microsoft me',
  );
  const address = me.mail ?? me.userPrincipalName;
  if (!address) throw new Error('Microsoft me: no mail or userPrincipalName');
  return address;
}

export function listMicrosoftCalendars(accessToken: string): Promise<MicrosoftCalendar[]> {
  return getAll(
    accessToken,
    `${GRAPH_BASE}/me/calendars?$select=id,name,canEdit,hexColor`,
    'Microsoft calendars',
  );
}

/** #284: each of the mailbox's categories by name, as its `preset` colour. Empty when they cannot
 * be read (a connection made before `MailboxSettings.Read` was asked for), never an error: a
 * category's colour only fills in an event that has none. */
export async function listMicrosoftCategoryColours(
  accessToken: string,
): Promise<Map<string, string>> {
  try {
    const categories = await getAll<{ displayName: string; color: string }>(
      accessToken,
      `${GRAPH_BASE}/me/outlook/masterCategories`,
      'Microsoft categories',
    );
    return new Map(categories.map((category) => [category.displayName, category.color]));
  } catch {
    return new Map();
  }
}

const EVENT_FIELDS =
  'id,iCalUId,subject,body,bodyPreview,start,end,isAllDay,location,showAs,type,seriesMasterId,originalStart,originalStartTimeZone,recurrence,attendees,categories';

/** A calendar's single events and series masters — never expanded occurrences. */
export function listMicrosoftEvents(
  accessToken: string,
  calendarId: string,
): Promise<GraphEvent[]> {
  return getAll(
    accessToken,
    `${GRAPH_BASE}/me/calendars/${encodeURIComponent(calendarId)}/events?$top=100&$select=${EVENT_FIELDS}`,
    'Microsoft events',
  );
}

/** A series' occurrences and exceptions between two instants (cancelled ones are absent). */
export function listMicrosoftInstances(
  accessToken: string,
  seriesId: string,
  from: string,
  to: string,
): Promise<GraphEvent[]> {
  const params = new URLSearchParams({ startDateTime: from, endDateTime: to });
  return getAll(
    accessToken,
    `${GRAPH_BASE}/me/events/${encodeURIComponent(seriesId)}/instances?${params.toString()}&$top=100&$select=${EVENT_FIELDS}`,
    'Microsoft instances',
  );
}

export function getMicrosoftEvent(accessToken: string, eventId: string): Promise<GraphEvent> {
  return get(
    accessToken,
    `${GRAPH_BASE}/me/events/${encodeURIComponent(eventId)}?$select=${EVENT_FIELDS}`,
    'Microsoft event',
  );
}

export async function createMicrosoftEvent(
  accessToken: string,
  calendarId: string,
  write: GraphEventWrite,
): Promise<GraphEvent> {
  const response = await fetch(
    `${GRAPH_BASE}/me/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      headers: { ...bearer(accessToken), ...PREFER_UTC, 'content-type': 'application/json' },
      body: JSON.stringify(write),
    },
  );
  if (!response.ok) return fail(response, 'Microsoft create event');
  return (await response.json()) as GraphEvent;
}

/** `If-Match` the stored etag; a `412` means Outlook's copy moved (the provider wins). */
export async function updateMicrosoftEvent(
  accessToken: string,
  eventId: string,
  etag: string,
  patch: Partial<GraphEventWrite>,
): Promise<GraphEvent> {
  const response = await fetch(`${GRAPH_BASE}/me/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    headers: {
      ...bearer(accessToken),
      ...PREFER_UTC,
      'content-type': 'application/json',
      'if-match': etag,
    },
    body: JSON.stringify(patch),
  });
  if (response.status === 412) throw new PreconditionFailedError('Microsoft event etag mismatch');
  if (!response.ok) return fail(response, 'Microsoft update event');
  return (await response.json()) as GraphEvent;
}

/** #486: an invitee's reply to the organiser, sent by Outlook as the iTIP REPLY. A new time
 * (iTIP COUNTER) goes only with `tentativelyAccept` or `decline`, as Graph allows. */
export async function respondToMicrosoftEvent(
  accessToken: string,
  eventId: string,
  response: 'accept' | 'tentativelyAccept' | 'decline',
  proposedNewTime?: { start: string; end: string },
): Promise<void> {
  const utc = (instant: string) => ({
    dateTime: new Date(instant).toISOString().replace(/Z$/, ''),
    timeZone: 'UTC',
  });
  const reply = await fetch(`${GRAPH_BASE}/me/events/${encodeURIComponent(eventId)}/${response}`, {
    method: 'POST',
    headers: { ...bearer(accessToken), 'content-type': 'application/json' },
    body: JSON.stringify({
      sendResponse: true,
      ...(proposedNewTime === undefined
        ? {}
        : {
            proposedNewTime: {
              start: utc(proposedNewTime.start),
              end: utc(proposedNewTime.end),
            },
          }),
    }),
  });
  if (!reply.ok) return fail(reply, `Microsoft ${response}`);
}

/** Deletes one event or one occurrence; already gone is the outcome wanted. */
export async function deleteMicrosoftEvent(accessToken: string, eventId: string): Promise<void> {
  const response = await fetch(`${GRAPH_BASE}/me/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: bearer(accessToken),
  });
  if (response.ok || response.status === 404) return;
  return fail(response, 'Microsoft delete event');
}
