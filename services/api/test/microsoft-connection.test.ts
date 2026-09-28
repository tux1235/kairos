import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';

// #158: connecting an Outlook / Microsoft 365 account — the same state-keyed OAuth round trip as
// Google's, against a fake Microsoft identity platform and Graph.
const microsoftOAuth = {
  clientId: 'ms-client',
  clientSecret: 'ms-secret',
  redirectUri: 'http://127.0.0.1:3001/v1/connections/microsoft/callback',
};
const app = buildApp({ solverUrl: 'http://127.0.0.1:1', microsoftOAuth });
const unconfigured = buildApp({ solverUrl: 'http://127.0.0.1:1' });

afterAll(async () => {
  await app.close();
  await unconfigured.close();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Microsoft answering by URL: tokens, the account, one calendar, no events. */
function microsoft() {
  return vi.fn((url: string) => {
    if (url.endsWith('/oauth2/v2.0/token')) {
      return Promise.resolve(
        json({ access_token: 'ms-a1', refresh_token: 'ms-r1', expires_in: 3600 }),
      );
    }
    if (url.includes('/me?')) return Promise.resolve(json({ mail: 'me@outlook.com' }));
    if (url.includes('/me/calendars?')) {
      return Promise.resolve(
        json({ value: [{ id: 'outlook-cal', name: 'Calendar', canEdit: true }] }),
      );
    }
    if (url.includes('/me/calendars/outlook-cal/events'))
      return Promise.resolve(json({ value: [] }));
    return Promise.resolve(new Response('unexpected', { status: 500 }));
  });
}

describe('Microsoft connect (#158)', () => {
  it('answers 502 when no Microsoft OAuth client is configured', async () => {
    const response = await unconfigured.inject({
      method: 'POST',
      url: '/v1/connections/microsoft/start',
    });
    expect(response.statusCode).toBe(502);
  });

  it('starts at Microsoft, and the callback stores a microsoft connection keyed by its address', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/microsoft/start' });
    expect(started.statusCode).toBe(200);
    const authUrl = new URL(started.json().data.url as string);
    expect(authUrl.host).toBe('login.microsoftonline.com');
    const state = authUrl.searchParams.get('state')!;

    const fetchMock = microsoft();
    vi.stubGlobal('fetch', fetchMock);
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/microsoft/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(200);
    expect(callback.json().data).toMatchObject({
      provider: 'microsoft',
      status: 'active',
      account_email: 'me@outlook.com',
    });
    // The first sync, after the answer (#335), listed the discovered calendar's events.
    await vi.waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => url.includes('/me/calendars/outlook-cal/events')),
      ).toBe(true),
    );

    // A replayed state is refused, as for Google.
    const replay = await app.inject({
      method: 'GET',
      url: `/v1/connections/microsoft/callback?code=auth-code&state=${state}`,
    });
    expect(replay.statusCode).toBe(400);
  });

  it('#335: the callback answers without waiting on the first sync', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/v1/connections/microsoft/start',
      payload: { redirect_to: 'kairos://settings/accounts' },
    });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;

    const answer = microsoft();
    // The calendar's events never answer: the browser must still be sent back to the app.
    const fetchMock = vi.fn((url: string) =>
      url.includes('/events') ? new Promise<Response>(() => {}) : answer(url),
    );
    vi.stubGlobal('fetch', fetchMock);
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/microsoft/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe('kairos://settings/accounts?status=connected');
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url.includes('/events'))).toBe(true),
    );
  });
});
