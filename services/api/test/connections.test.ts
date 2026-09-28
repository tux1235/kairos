import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const googleOAuth = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  redirectUri: 'http://127.0.0.1:3001/v1/connections/google/callback',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

/** #335: a callback answers before its first sync, which keeps calling whatever `fetch` is stubbed.
 * Waits for that sync's `calls` requests (token, calendarList, one events.list: 3) and a moment of
 * quiet, before a test re-stubs `fetch` or counts its calls. */
async function firstSyncDone(calls = 3): Promise<void> {
  await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(calls));
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe('/v1/connections without Google configured', () => {
  const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
  afterAll(async () => {
    await app.close();
  });

  it('GET lists no connections in dev mode', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual([]);
  });

  it('POST .../google/start answers 502 — Google is not configured', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    expect(response.statusCode).toBe(502);
  });
});

describe('/v1/connections with Google configured (dev store)', () => {
  const app = buildApp({ solverUrl: 'http://127.0.0.1:1', googleOAuth });
  afterAll(async () => {
    await app.close();
  });

  it('POST .../google/start returns a consent URL carrying a state', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    expect(response.statusCode).toBe(200);
    const url = new URL(response.json().data.url as string);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('state')).toBeTruthy();
  });

  it('GET .../google/callback rejects a missing code or state', async () => {
    const missingState = await app.inject({
      method: 'GET',
      url: '/v1/connections/google/callback?code=abc',
    });
    expect(missingState.statusCode).toBe(400);

    const missingCode = await app.inject({
      method: 'GET',
      url: '/v1/connections/google/callback?state=abc',
    });
    expect(missingCode.statusCode).toBe(400);
  });

  it('GET .../google/callback rejects an unknown or already-spent state', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/connections/google/callback?code=abc&state=never-issued',
    });
    expect(response.statusCode).toBe(400);
  });

  it('a full connect flow: start, callback, then the connection and its calendar are visible', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;

    const fetchMock = vi
      .fn()
      // Token exchange
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 3600,
        }),
      )
      // calendarList.list
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [{ id: 'me@gmail.com', summary: 'Work', accessRole: 'owner', primary: true }],
        }),
      )
      // events.list — the initial full sync the callback kicks off
      .mockResolvedValueOnce(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' }))
      // pushCalendar's own sweep — nothing local yet, but it still runs
      .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' }));
    vi.stubGlobal('fetch', fetchMock);

    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(200);
    expect(callback.json().data).toMatchObject({
      provider: 'google',
      status: 'active',
      account_email: 'me@gmail.com',
    });

    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(listed.json().data).toHaveLength(1);
  });

  it('#211: connecting a second Google account creates a second connection, not an overwrite', async () => {
    async function connect(email: string, accessToken: string) {
      const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
      const state = new URL(started.json().data.url as string).searchParams.get('state')!;
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(
            jsonResponse(200, { access_token: accessToken, refresh_token: 'r', expires_in: 3600 }),
          )
          .mockResolvedValueOnce(
            jsonResponse(200, {
              items: [{ id: email, summary: 'Work', accessRole: 'owner', primary: true }],
            }),
          )
          .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' })),
      );
      const callback = await app.inject({
        method: 'GET',
        url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
      });
      await firstSyncDone();
      return callback;
    }

    // Distinct emails from every other connection this describe block's shared app/store
    // accumulates across tests — the assertions below only need these two to both survive as
    // their own rows, not that the store holds nothing else.
    const first = await connect('work-211@gmail.com', 'access-work');
    const second = await connect('personal-211@gmail.com', 'access-personal');
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json().data.id).not.toBe(second.json().data.id);

    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    const byEmail = new Map(
      (listed.json().data as Array<{ id: string; account_email: string }>).map((c) => [
        c.account_email,
        c.id,
      ]),
    );
    expect(byEmail.get('work-211@gmail.com')).toBe(first.json().data.id);
    expect(byEmail.get('personal-211@gmail.com')).toBe(second.json().data.id);
  });

  it('the same state cannot be replayed against a second callback', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expires_in: 3600,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [{ id: 'me@gmail.com', summary: 'Work', accessRole: 'owner', primary: true }],
          }),
        )
        // A fresh Response per call — reusing one instance across multiple fetch()es throws
        // "Body has already been read" on the second read.
        .mockImplementation(() =>
          Promise.resolve(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' })),
        ),
    );

    const first = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(first.statusCode).toBe(200);

    const replay = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(replay.statusCode).toBe(400);
  });

  it('DELETE revokes a connection and answers 404 for an unknown one', async () => {
    const unknown = await app.inject({ method: 'DELETE', url: '/v1/connections/does-not-exist' });
    expect(unknown.statusCode).toBe(404);
  });

  it('#212: POST .../google/start rejects a redirect_to outside the allowlist', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/google/start',
      payload: { redirect_to: 'https://evil.example/steal' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('#212: an allowed redirect_to makes the callback 302 the browser instead of answering JSON', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/v1/connections/google/start',
      payload: { redirect_to: 'kairos://settings/accounts' },
    });
    expect(started.statusCode).toBe(200);
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [
              { id: 'redirect-212@gmail.com', summary: 'Work', accessRole: 'owner', primary: true },
            ],
          }),
        )
        .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' })),
    );

    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe('kairos://settings/accounts?status=connected');
  });

  it('#335: the callback redirects without waiting on the first sync', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/v1/connections/google/start',
      payload: { redirect_to: 'kairos://settings/accounts' },
    });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [
            { id: 'slow-335@gmail.com', summary: 'Work', accessRole: 'owner', primary: true },
          ],
        }),
      )
      // events.list never answers — before #335 the browser loaded for as long as this took.
      .mockReturnValue(new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);

    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe('kairos://settings/accounts?status=connected');
    // The sync still starts, after the answer.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(
      listed
        .json()
        .data.some((c: { account_email: string }) => c.account_email === 'slow-335@gmail.com'),
    ).toBe(true);
  });

  it('#335: a first sync that fails after the redirect is logged, and the connect still succeeds', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/v1/connections/google/start',
      payload: { redirect_to: 'kairos://settings/accounts' },
    });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [
              { id: 'failing-335@gmail.com', summary: 'Work', accessRole: 'owner', primary: true },
            ],
          }),
        )
        .mockRejectedValue(new Error('Google went away')),
    );
    const errorSpy = vi.spyOn(app.log, 'error');

    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(callback.headers.location).toBe('kairos://settings/accounts?status=connected');
    await vi.waitFor(() =>
      expect(errorSpy.mock.calls.map(([message]) => String(message))).toContainEqual(
        expect.stringMatching(/google\/callback: first sync failed: .*Google went away/),
      ),
    );
    errorSpy.mockRestore();
  });

  it('#212: a failed connect still redirects, with status=failed', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/v1/connections/google/start',
      payload: { redirect_to: 'kairos://settings/accounts' },
    });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));

    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe('kairos://settings/accounts?status=failed');
  });

  it('#212: DELETE revokes the token at Google before clearing it locally', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, { access_token: 'access-212', refresh_token: 'r', expires_in: 3600 }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [
              {
                id: 'disconnect-212@gmail.com',
                summary: 'Work',
                accessRole: 'owner',
                primary: true,
              },
            ],
          }),
        )
        .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' })),
    );
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    const connectionId = callback.json().data.id as string;
    await firstSyncDone();

    const revokeMock = vi.fn().mockResolvedValue(new Response('', { status: 200 }));
    vi.stubGlobal('fetch', revokeMock);
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/connections/${connectionId}`,
    });
    expect(deleted.statusCode).toBe(204);
    expect(revokeMock).toHaveBeenCalledTimes(1);
    const [url, init] = revokeMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://oauth2.googleapis.com/revoke');
    expect(new URLSearchParams(init.body as string).get('token')).toBe('access-212');
  });

  it('POST .../sync answers 404 for an unknown connection', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/does-not-exist/sync',
    });
    expect(response.statusCode).toBe(404);
  });

  it('#209: a manual sync that fails with a rejected grant marks the connection reauth_required', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expires_in: 3600,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [{ id: 'me@gmail.com', summary: 'Work', accessRole: 'owner', primary: true }],
          }),
        )
        .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' })),
    );
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    const connectionId = callback.json().data.id as string;
    await firstSyncDone();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 401 })));
    const sync = await app.inject({ method: 'POST', url: `/v1/connections/${connectionId}/sync` });
    expect(sync.statusCode).toBe(502);
    // #257: the client branches on this, not on `detail`.
    expect(sync.json().code).toBe('reauth_required');

    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(listed.json().data[0]).toMatchObject({ id: connectionId, status: 'reauth_required' });
  });

  it('#235: a manual sync rediscovers calendars, mirroring one made in Google after connect', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            access_token: 'access-235',
            refresh_token: 'refresh-235',
            expires_in: 3600,
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [
              { id: 'sync235@gmail.com', summary: 'Work', accessRole: 'owner', primary: true },
            ],
          }),
        )
        .mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-1' })),
    );
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    const connectionId = callback.json().data.id as string;
    await firstSyncDone();

    // Google's own calendarList now carries a second calendar, made after the connect above —
    // #235 says this should appear on the next sync, with no destructive disconnect/reconnect.
    // A fresh Response per call: `pullCalendar` reads two calendars' worth of the catch-all
    // below, and reusing one Response instance across multiple fetch()es throws "Body has
    // already been read" on the second (see the state-replay test above for the same note).
    const syncFetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [
            { id: 'sync235@gmail.com', summary: 'Work', accessRole: 'owner', primary: true },
            { id: 'personal-235', summary: 'Personal', accessRole: 'owner' },
          ],
        }),
      )
      .mockImplementation(() =>
        Promise.resolve(jsonResponse(200, { items: [], nextSyncToken: 'sync-2' })),
      );
    vi.stubGlobal('fetch', syncFetchMock);

    const sync = await app.inject({ method: 'POST', url: `/v1/connections/${connectionId}/sync` });
    expect(sync.statusCode).toBe(200);
    expect(sync.json().data.calendars).toBe(2);
    // calendarList.list (rediscovery) first, then one events.list pull per mirrored calendar —
    // neither has a local event to push, so pushCalendar adds no fetch call of its own.
    expect(syncFetchMock).toHaveBeenCalledTimes(3);
    const [discoveryUrl] = syncFetchMock.mock.calls[0] as [string];
    expect(discoveryUrl).toContain('/users/me/calendarList');

    // #235 criterion 2 (owner, 2026-09-24): a calendar deleted at Google goes, with its events —
    // the provider owns a mirrored calendar, as disconnect (#212) and #239 already treat it.
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [
              { id: 'sync235@gmail.com', summary: 'Work', accessRole: 'owner', primary: true },
            ],
          }),
        )
        .mockImplementation(() =>
          Promise.resolve(jsonResponse(200, { items: [], nextSyncToken: 'sync-3' })),
        ),
    );
    const afterDelete = await app.inject({
      method: 'POST',
      url: `/v1/connections/${connectionId}/sync`,
    });
    expect(afterDelete.statusCode).toBe(200);
    expect(afterDelete.json().data.calendars).toBe(1);
  });
});

describe('the initial sync does not push a just-pulled event back to Google (#215)', () => {
  const app = buildApp({ solverUrl: 'http://127.0.0.1:1', googleOAuth });
  afterAll(async () => {
    await app.close();
  });

  it('connects an account whose calendar already has an event on Google', async () => {
    const started = await app.inject({ method: 'POST', url: '/v1/connections/google/start' });
    const state = new URL(started.json().data.url as string).searchParams.get('state')!;

    const existingGoogleEvent = {
      id: 'g-existing',
      iCalUID: 'g-existing@google.com',
      etag: '"etag-1"',
      status: 'confirmed' as const,
      summary: 'Already on Google',
      start: { dateTime: '2026-09-18T09:00:00+02:00', timeZone: 'Europe/Zagreb' },
      end: { dateTime: '2026-09-18T09:15:00+02:00', timeZone: 'Europe/Zagreb' },
    };

    const fetchMock = vi
      .fn()
      // Token exchange
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 3600,
        }),
      )
      // calendarList.list
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [{ id: 'me@gmail.com', summary: 'Work', accessRole: 'owner', primary: true }],
        }),
      )
      // events.list — the initial full pull, which already has one event on Google's side
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [existingGoogleEvent], nextSyncToken: 'sync-1' }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const callback = await app.inject({
      method: 'GET',
      url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
    });
    expect(callback.statusCode).toBe(200);
    await firstSyncDone();
    // Before #215's fix, the push half of the same sync immediately patched this event straight
    // back to Google (a 4th fetch call) even though nothing in Kairos had touched it yet.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
