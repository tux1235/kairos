import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GoogleAuthError,
  PreconditionFailedError,
  SyncTokenExpiredError,
  deleteGoogleEvent,
  exchangeGoogleCode,
  getGoogleAuthUrl,
  getGoogleEvent,
  insertGoogleEvent,
  listGoogleCalendars,
  listGoogleEvents,
  patchGoogleEvent,
  refreshGoogleAccessToken,
  revokeGoogleToken,
  type GoogleEvent,
} from '../src/google-client.js';

const config = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  redirectUri: 'http://127.0.0.1:3001/v1/connections/google/callback',
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getGoogleAuthUrl', () => {
  it('carries the scope, offline access, forced consent and the caller-supplied state', () => {
    const url = new URL(getGoogleAuthUrl(config, 'state-123'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('client-id');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/calendar');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('state-123');
  });
});

describe('exchangeGoogleCode', () => {
  it('exchanges a code for tokens and computes an absolute expiry', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(200, {
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        expires_in: 3600,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const tokens = await exchangeGoogleCode(
      config,
      'auth-code',
      () => new Date('2026-09-18T00:00:00Z'),
    );
    expect(tokens).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: '2026-09-18T01:00:00.000Z',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(String(init.body)).toContain('grant_type=authorization_code');
  });

  it('throws when Google omits refresh_token (a repeat consent without prompt=consent)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(200, { access_token: 'access-1', expires_in: 3600 })),
    );
    await expect(exchangeGoogleCode(config, 'auth-code')).rejects.toThrow(/refresh_token/);
  });
});

describe('refreshGoogleAccessToken', () => {
  it('refreshes an access token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(200, { access_token: 'access-2', expires_in: 3600 })),
    );
    const tokens = await refreshGoogleAccessToken(
      config,
      'refresh-1',
      () => new Date('2026-09-18T00:00:00Z'),
    );
    expect(tokens).toEqual({ accessToken: 'access-2', expiresAt: '2026-09-18T01:00:00.000Z' });
  });

  it('throws GoogleAuthError when the refresh token is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(400, { error: 'invalid_grant' })),
    );
    await expect(refreshGoogleAccessToken(config, 'stale')).rejects.toThrow(GoogleAuthError);
  });
});

describe('listGoogleCalendars', () => {
  it('returns the items array', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { items: [{ id: 'primary', summary: 'Work', accessRole: 'owner' }] }),
        ),
    );
    expect(await listGoogleCalendars('access-1')).toEqual([
      { id: 'primary', summary: 'Work', accessRole: 'owner' },
    ]);
  });

  // #235: a calendar missing from this list is now deleted locally, so reading only the first
  // page would delete real calendars for anyone with more than one page of them.
  it('follows nextPageToken until the last page', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [{ id: 'primary', summary: 'Work', accessRole: 'owner' }],
          nextPageToken: 'page-2',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [{ id: 'second', summary: 'Home', accessRole: 'owner' }] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    expect((await listGoogleCalendars('access-1')).map((c) => c.id)).toEqual(['primary', 'second']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![0]).toContain('pageToken=page-2');
  });
});

const googleEvent: GoogleEvent = {
  id: 'evt-1',
  iCalUID: 'evt-1@google.com',
  etag: '"etag-1"',
  status: 'confirmed',
  summary: 'Standup',
  start: { dateTime: '2026-09-18T09:00:00Z' },
  end: { dateTime: '2026-09-18T09:15:00Z' },
};

describe('listGoogleEvents', () => {
  it('does a full sync (no syncToken) and returns the nextSyncToken', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { items: [googleEvent], nextSyncToken: 'sync-1' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await listGoogleEvents('access-1', 'primary');
    expect(result).toEqual({ events: [googleEvent], nextSyncToken: 'sync-1' });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).not.toContain('syncToken=');
    expect(url).toContain('showDeleted=true');
  });

  it('passes the stored syncToken for an incremental sync', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-2' }));
    vi.stubGlobal('fetch', fetchMock);

    await listGoogleEvents('access-1', 'primary', { syncToken: 'sync-1' });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('syncToken=sync-1');
  });

  it('follows nextPageToken across pages', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { items: [googleEvent], nextPageToken: 'page-2' }))
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [{ ...googleEvent, id: 'evt-2' }], nextSyncToken: 'sync-1' }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await listGoogleEvents('access-1', 'primary');
    expect(result.events.map((e) => e.id)).toEqual(['evt-1', 'evt-2']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws SyncTokenExpiredError on a 410, so the caller can fall back to a full sync', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 410 })));
    await expect(
      listGoogleEvents('access-1', 'primary', { syncToken: 'stale' }),
    ).rejects.toBeInstanceOf(SyncTokenExpiredError);
  });
});

describe('getGoogleEvent', () => {
  it('fetches one event by id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, googleEvent)));
    expect(await getGoogleEvent('access-1', 'primary', 'evt-1')).toEqual(googleEvent);
  });
});

describe('insertGoogleEvent', () => {
  it('posts the event and returns what Google assigned', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, googleEvent));
    vi.stubGlobal('fetch', fetchMock);
    const created = await insertGoogleEvent('access-1', 'primary', {
      summary: 'Standup',
      start: { dateTime: '2026-09-18T09:00:00Z' },
      end: { dateTime: '2026-09-18T09:15:00Z' },
    });
    expect(created).toEqual(googleEvent);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
  });
});

describe('patchGoogleEvent', () => {
  it('sends the etag as If-Match', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, googleEvent));
    vi.stubGlobal('fetch', fetchMock);
    await patchGoogleEvent('access-1', 'primary', 'evt-1', '"etag-1"', { summary: 'Renamed' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['if-match']).toBe('"etag-1"');
  });

  it('throws PreconditionFailedError on a 412 — the provider moved since we last read it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 412 })));
    await expect(
      patchGoogleEvent('access-1', 'primary', 'evt-1', '"stale"', { summary: 'x' }),
    ).rejects.toBeInstanceOf(PreconditionFailedError);
  });
});

describe('deleteGoogleEvent', () => {
  it('treats 404/410 as success — already gone is the outcome we wanted', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 410 })));
    await expect(deleteGoogleEvent('access-1', 'primary', 'evt-1')).resolves.toBeUndefined();
  });

  it('throws on an unexpected status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    await expect(deleteGoogleEvent('access-1', 'primary', 'evt-1')).rejects.toThrow();
  });
});

describe('revokeGoogleToken (#212)', () => {
  it('posts the token to the revoke endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(revokeGoogleToken('access-1')).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://oauth2.googleapis.com/revoke');
    expect(new URLSearchParams(init.body as string).get('token')).toBe('access-1');
  });

  it('treats 400 as success — a token Google already considers invalid is the outcome wanted', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 400 })));
    await expect(revokeGoogleToken('access-1')).resolves.toBeUndefined();
  });

  it('throws on an unexpected status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    await expect(revokeGoogleToken('access-1')).rejects.toThrow();
  });
});
