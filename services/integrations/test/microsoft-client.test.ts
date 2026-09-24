import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MicrosoftAuthError,
  deleteMicrosoftEvent,
  exchangeMicrosoftCode,
  getMicrosoftAccount,
  getMicrosoftAuthUrl,
  listMicrosoftEvents,
  refreshMicrosoftAccessToken,
  updateMicrosoftEvent,
} from '../src/microsoft-client.js';
import { PreconditionFailedError } from '../src/google-client.js';

const config = {
  clientId: 'ms-client',
  clientSecret: 'ms-secret',
  redirectUri: 'http://127.0.0.1:3001/v1/connections/microsoft/callback',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Microsoft OAuth', () => {
  it('builds the v2 authorize URL with offline access and the calendar scope', () => {
    const url = new URL(getMicrosoftAuthUrl(config, 'state-1'));
    expect(url.origin + url.pathname).toBe(
      'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    );
    expect(url.searchParams.get('client_id')).toBe('ms-client');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('scope')).toContain('offline_access');
    expect(url.searchParams.get('scope')).toContain('Calendars.ReadWrite');
  });

  it('exchanges a code for tokens', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json(200, { access_token: 'a1', refresh_token: 'r1', expires_in: 3600 }));
    vi.stubGlobal('fetch', fetchMock);
    const tokens = await exchangeMicrosoftCode(config, 'code-1');
    expect(tokens).toMatchObject({ accessToken: 'a1', refreshToken: 'r1' });
    const body = new URLSearchParams((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('code-1');
  });

  it('keeps the rotated refresh token, and a refused refresh is MicrosoftAuthError', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json(200, { access_token: 'a2', refresh_token: 'r2' }))
        .mockResolvedValueOnce(json(400, { error: 'invalid_grant' })),
    );
    expect((await refreshMicrosoftAccessToken(config, 'r1')).refreshToken).toBe('r2');
    await expect(refreshMicrosoftAccessToken(config, 'r2')).rejects.toThrow(MicrosoftAuthError);
  });
});

describe('Microsoft Graph calls', () => {
  it('names the account by mail, else userPrincipalName', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json(200, { mail: null, userPrincipalName: 'me@outlook.com' })),
    );
    expect(await getMicrosoftAccount('a1')).toBe('me@outlook.com');
  });

  it('lists every page of events, asking for UTC times', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json(200, { value: [{ id: 'e1' }], '@odata.nextLink': 'https://graph.microsoft.com/next' }),
      )
      .mockResolvedValueOnce(json(200, { value: [{ id: 'e2' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const events = await listMicrosoftEvents('a1', 'cal-1');
    expect(events.map((event) => event.id)).toEqual(['e1', 'e2']);
    expect(fetchMock.mock.calls[1]![0]).toBe('https://graph.microsoft.com/next');
    const headers = (fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(headers.prefer).toBe('outlook.timezone="UTC"');
    expect(headers.authorization).toBe('Bearer a1');
  });

  it('a 401 is MicrosoftAuthError; a 412 on update is PreconditionFailedError', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('', { status: 401 }))
        .mockResolvedValueOnce(new Response('', { status: 412 })),
    );
    await expect(listMicrosoftEvents('a1', 'cal-1')).rejects.toThrow(MicrosoftAuthError);
    await expect(updateMicrosoftEvent('a1', 'e1', 'W/"1"', {})).rejects.toThrow(
      PreconditionFailedError,
    );
  });

  it('treats deleting an already-deleted event as done', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
    await expect(deleteMicrosoftEvent('a1', 'gone')).resolves.toBeUndefined();
  });
});
