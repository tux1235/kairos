/**
 * A thin `fetch`-based Google Calendar API v3 client (#157) — plain HTTP, matching the codebase's
 * existing style (`services/api/src/app.ts`'s solver proxy) rather than adding the `googleapis`
 * SDK as a new dependency. This file only shapes requests/responses; the ADR-008 mapping to/from
 * `EventInput`/`StoredEvent` lives in `google-sync.ts`.
 *
 * **Unverified against a live Google account as of this writing** (#157, 2026-09-18) — shaped
 * from the documented Calendar API v3 (OAuth 2.0 token endpoint, `events.list`/`insert`/`patch`/
 * `delete`, `calendarList`), the same honesty this codebase already applies to anything an
 * assistant session cannot click through itself (see `PROJECT.md`'s device-pass notes). The
 * user's own live connect-and-sync run is what actually proves the request shapes.
 */

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken: string;
  /** UTC instant the access token expires. */
  expiresAt: string;
}

/** `events.list` answered `410 Gone` — the stored `sync_token` is no longer valid and the caller
 * must redo a full sync (Google Calendar API's own documented behaviour for an expired or
 * invalidated sync token). */
export class SyncTokenExpiredError extends Error {}

/** A write carried `If-Match` against a stale `etag` — the provider's copy has moved since we
 * last read it, and per SSD §6.6 the provider wins. */
export class PreconditionFailedError extends Error {}

/** The access token was rejected outright (expired mid-request, revoked, scope changed). The
 * caller should refresh once and retry; a repeat failure means `reauth_required`. */
export class GoogleAuthError extends Error {}

function authHeader(accessToken: string): Record<string, string> {
  return { authorization: `Bearer ${accessToken}` };
}

async function throwForStatus(response: Response, action: string): Promise<never> {
  const body = await response.text().catch(() => '');
  if (response.status === 401) throw new GoogleAuthError(`${action}: 401 ${body}`);
  throw new Error(`${action}: ${response.status} ${body}`);
}

export function getGoogleAuthUrl(config: GoogleOAuthConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    // 'offline' + 'consent' is what makes Google return a refresh_token even for a user who has
    // already granted this app access before — without 'consent' a repeat connect can silently
    // come back with no refresh_token at all.
    access_type: 'offline',
    prompt: 'consent',
    scope: CALENDAR_SCOPE,
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

function expiresAtFrom(expiresInSeconds: number, now: () => Date): string {
  return new Date(now().getTime() + expiresInSeconds * 1000).toISOString();
}

export async function exchangeGoogleCode(
  config: GoogleOAuthConfig,
  code: string,
  now: () => Date = () => new Date(),
): Promise<GoogleTokens> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      code,
      grant_type: 'authorization_code',
    }),
  });
  if (!response.ok) return throwForStatus(response, 'Google token exchange');
  const body = (await response.json()) as TokenResponse;
  if (!body.refresh_token) {
    throw new Error(
      'Google token exchange returned no refresh_token — reconnect the account (access_type=offline&prompt=consent should prevent this)',
    );
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: expiresAtFrom(body.expires_in, now),
  };
}

export async function refreshGoogleAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
  now: () => Date = () => new Date(),
): Promise<Pick<GoogleTokens, 'accessToken' | 'expiresAt'>> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (response.status === 400 || response.status === 401) {
    throw new GoogleAuthError(`Google token refresh rejected: ${response.status}`);
  }
  if (!response.ok) return throwForStatus(response, 'Google token refresh');
  const body = (await response.json()) as TokenResponse;
  return { accessToken: body.access_token, expiresAt: expiresAtFrom(body.expires_in, now) };
}

export interface GoogleCalendarListEntry {
  id: string;
  summary: string;
  primary?: boolean;
  /** 'owner' | 'writer' | 'reader' | 'freeBusyReader' — only the first two can accept writes. */
  accessRole: string;
}

// Every page, not the first: #235 deletes a mirrored calendar missing from this list, so a
// truncated list would delete real calendars.
export async function listGoogleCalendars(accessToken: string): Promise<GoogleCalendarListEntry[]> {
  const items: GoogleCalendarListEntry[] = [];
  let pageToken: string | undefined;
  do {
    const url = new URL(`${CALENDAR_API_BASE}/users/me/calendarList`);
    if (pageToken !== undefined) url.searchParams.set('pageToken', pageToken);
    const response = await fetch(url.toString(), { headers: authHeader(accessToken) });
    if (!response.ok) return throwForStatus(response, 'Google calendarList.list');
    const body = (await response.json()) as {
      items?: GoogleCalendarListEntry[];
      nextPageToken?: string;
    };
    items.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken !== undefined);
  return items;
}

export interface GoogleEventDateTime {
  /** Set for an all-day event (`VALUE=DATE`'s Google equivalent): `YYYY-MM-DD`. */
  date?: string;
  /** Set for a timed event: RFC 3339. */
  dateTime?: string;
  timeZone?: string;
}

export interface GoogleEvent {
  id: string;
  iCalUID: string;
  etag: string;
  status: 'confirmed' | 'tentative' | 'cancelled';
  summary?: string;
  location?: string;
  description?: string;
  start: GoogleEventDateTime;
  end: GoogleEventDateTime;
  /** Present on a recurring series master; absent on a single event. `singleEvents: false`
   * (this client's own choice) means recurrence stays expanded client-side, per ADR-008/SSD §6.4
   * — matching how Kairos already stores its own recurring events. */
  recurrence?: string[];
  transparency?: 'opaque' | 'transparent';
  /** Set on a single-occurrence exception (a detached override or cancellation) instead of
   * `recurrence` — the series' own `id`. #205 maps these onto `event_exception`. */
  recurringEventId?: string;
  /** On an exception: where the series would have put this occurrence (its RECURRENCE-ID). */
  originalStartTime?: GoogleEventDateTime;
  /** #161: invitees, the organiser among them (`organizer: true`). */
  attendees?: GoogleAttendee[];
  /** 'default' | 'outOfOffice' | 'focusTime' | 'workingLocation' | 'fromGmail' | 'birthday'.
   * Google only allows a handful of fields (colour, reminders) to be patched on `fromGmail` and
   * `birthday` events — `google-sync.ts`'s `isReadOnlyForApps` reads this to skip them (#215). */
  eventType?: string;
  /** #284: one of Google's 11 event colours; absent means the calendar's colour. */
  colorId?: string;
  /** #284: Kairos keeps an event's tags in `private` (ADR-010 decision 4). */
  extendedProperties?: { private?: Record<string, string>; shared?: Record<string, string> };
}

export interface GoogleAttendee {
  email: string;
  responseStatus?: 'needsAction' | 'declined' | 'tentative' | 'accepted';
  optional?: boolean;
  organizer?: boolean;
  self?: boolean;
}

export interface ListGoogleEventsResult {
  events: GoogleEvent[];
  nextSyncToken: string;
}

/**
 * Full sync (`options.syncToken` unset) or incremental (`options.syncToken` set — throws
 * `SyncTokenExpiredError` on a `410`, which the caller must treat as "redo a full sync").
 * `showDeleted: true` is what makes a deletion visible as a `status: 'cancelled'` item in an
 * incremental page; on a full sync it's simply never seen (nothing local to delete yet).
 */
export async function listGoogleEvents(
  accessToken: string,
  calendarId: string,
  options: { syncToken?: string } = {},
): Promise<ListGoogleEventsResult> {
  const events: GoogleEvent[] = [];
  let pageToken: string | undefined;
  let nextSyncToken: string | undefined;

  do {
    const params = new URLSearchParams({ showDeleted: 'true', singleEvents: 'false' });
    if (options.syncToken !== undefined) params.set('syncToken', options.syncToken);
    else params.set('maxResults', '250');
    if (pageToken !== undefined) params.set('pageToken', pageToken);

    const response = await fetch(
      `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
      { headers: authHeader(accessToken) },
    );
    if (response.status === 410) throw new SyncTokenExpiredError('Google sync token expired');
    if (!response.ok) return throwForStatus(response, 'Google events.list');

    const body = (await response.json()) as {
      items?: GoogleEvent[];
      nextPageToken?: string;
      nextSyncToken?: string;
    };
    events.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
    if (body.nextSyncToken !== undefined) nextSyncToken = body.nextSyncToken;
  } while (pageToken !== undefined);

  if (nextSyncToken === undefined) {
    throw new Error('Google events.list did not return a nextSyncToken on its last page');
  }
  return { events, nextSyncToken };
}

/** A single event, by the provider's own id — used after a `412` to fetch the provider's winning
 * copy without re-listing the whole calendar (SSD §6.6: the provider wins on conflict). */
export async function getGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<GoogleEvent> {
  const response = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { headers: authHeader(accessToken) },
  );
  if (!response.ok) return throwForStatus(response, 'Google events.get');
  return (await response.json()) as GoogleEvent;
}

export interface GoogleEventWrite {
  summary: string;
  location?: string | null;
  description?: string | null;
  start: GoogleEventDateTime;
  end: GoogleEventDateTime;
  recurrence?: string[];
  transparency?: 'opaque' | 'transparent';
  /** `'cancelled'` cancels one occurrence of a series (#205); `'confirmed'` puts one back (#285). */
  status?: 'cancelled' | 'confirmed';
  /** #161: the full invitee list; Google keeps each known address's reply. #486: an invitee's
   * own `responseStatus` on their copy is their reply to the organiser. */
  attendees?: {
    email: string;
    optional?: boolean;
    responseStatus?: NonNullable<GoogleAttendee['responseStatus']>;
  }[];
  /** #284: `null` clears an event back to its calendar's colour. */
  colorId?: string | null;
  extendedProperties?: { private: Record<string, string> };
}

/** #161: `sendUpdates=all` has Google email the invitees (the iTIP REQUEST, with SEQUENCE bumped on
 * an update) — asked for only when the write carries invitees. */
function writeUrl(base: string, write: Partial<GoogleEventWrite>): string {
  return write.attendees === undefined ? base : `${base}?sendUpdates=all`;
}

/** #205: the one instance of a series that the series itself would start at `originalStart` — a
 * bare date for an all-day series, an RFC 3339 instant otherwise. How a locally made exception
 * learns the instance `id` and `etag` it must patch. `showDeleted` so an already-cancelled
 * occurrence is still found. */
export async function getGoogleInstance(
  accessToken: string,
  calendarId: string,
  seriesId: string,
  originalStart: string,
): Promise<GoogleEvent> {
  const params = new URLSearchParams({ originalStart, showDeleted: 'true' });
  const response = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(seriesId)}/instances?${params.toString()}`,
    { headers: authHeader(accessToken) },
  );
  if (!response.ok) return throwForStatus(response, 'Google events.instances');
  const body = (await response.json()) as { items?: GoogleEvent[] };
  const instance = body.items?.[0];
  if (instance === undefined) {
    throw new Error(`Google events.instances: no occurrence of ${seriesId} at ${originalStart}`);
  }
  return instance;
}

export async function insertGoogleEvent(
  accessToken: string,
  calendarId: string,
  event: GoogleEventWrite,
): Promise<GoogleEvent> {
  const response = await fetch(
    writeUrl(`${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`, event),
    {
      method: 'POST',
      headers: { ...authHeader(accessToken), 'content-type': 'application/json' },
      body: JSON.stringify(event),
    },
  );
  if (!response.ok) return throwForStatus(response, 'Google events.insert');
  return (await response.json()) as GoogleEvent;
}

/** `etag` goes on as `If-Match` — a `412` means the provider's copy moved since we last read it
 * and becomes a `PreconditionFailedError` for the caller (`google-sync.ts`'s `pushEvent`) to
 * resolve by re-pulling rather than overwriting (SSD §6.6: the provider wins). */
export async function patchGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  etag: string,
  patch: Partial<GoogleEventWrite>,
): Promise<GoogleEvent> {
  const response = await fetch(
    writeUrl(
      `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      patch,
    ),
    {
      method: 'PATCH',
      headers: {
        ...authHeader(accessToken),
        'content-type': 'application/json',
        'if-match': etag,
      },
      body: JSON.stringify(patch),
    },
  );
  if (response.status === 412) throw new PreconditionFailedError('Google event etag mismatch');
  if (!response.ok) return throwForStatus(response, 'Google events.patch');
  return (await response.json()) as GoogleEvent;
}

export async function deleteGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  const response = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE', headers: authHeader(accessToken) },
  );
  // 404/410: already gone on Google's side, which is the outcome we wanted anyway.
  if (response.status === 404 || response.status === 410 || response.status === 204) return;
  if (!response.ok) return throwForStatus(response, 'Google events.delete');
}

/** #212: revokes the standing of a token at Google — the counterpart to `exchangeGoogleCode`
 * that disconnecting an account needs (previously, only `status` was flipped locally; the tokens
 * kept working at Google until they happened to expire). Either token works — Google's own
 * revoke endpoint needs no client id/secret, unlike every other call in this file. A token
 * Google already considers invalid answers `400`, which is the outcome the caller wanted anyway. */
export async function revokeGoogleToken(token: string): Promise<void> {
  const response = await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  });
  if (response.status === 400 || response.ok) return;
  return throwForStatus(response, 'Google token revoke');
}
