import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  disconnectConnection,
  listConnections,
  shownConnections,
  connectCalDav,
  startConnection,
  syncConnection,
  type AccountConnection,
} from '../src/connections';

const API_URL = 'http://api.test';
const TOKEN = 'token-1';

const GOOGLE: AccountConnection = {
  id: 'c1',
  provider: 'google',
  status: 'active',
  account_email: 'maya@gmail.com',
  created_at: '2026-09-18T10:00:00Z',
};

/** Answers every request with one status and body, standing in for `services/api`. */
function stubApi(status: number, body?: unknown) {
  const fetchMock = vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastRequest(fetchMock: ReturnType<typeof stubApi>) {
  const [url, init] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  return { url, init };
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

describe('listConnections', () => {
  it('reads the caller’s connections with their token', async () => {
    const fetchMock = stubApi(200, { data: [GOOGLE] });
    expect(await listConnections(TOKEN)).toEqual({ ok: true, connections: [GOOGLE] });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections`);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('asks nothing when no API is configured', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    const fetchMock = stubApi(200, { data: [] });
    expect(await listConnections(TOKEN)).toEqual({ ok: false, reason: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unavailable when the API fails or cannot be reached', async () => {
    stubApi(502, { title: 'Database unavailable' });
    expect(await listConnections(TOKEN)).toEqual({ ok: false, reason: 'unavailable' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Network request failed');
      }),
    );
    expect(await listConnections(TOKEN)).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('startConnection', () => {
  const RETURN_TO = 'kairos://settings/accounts';

  it('returns the consent URL to open, and tells the server where to send the browser back', async () => {
    const fetchMock = stubApi(200, { data: { url: 'https://accounts.google.com/o/oauth2/x' } });
    expect(await startConnection(TOKEN, 'google', RETURN_TO)).toEqual({
      ok: true,
      url: 'https://accounts.google.com/o/oauth2/x',
    });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/google/start`);
    expect(init.method).toBe('POST');
    // #212: without this the callback answers raw JSON and the in-app browser never closes.
    expect(JSON.parse(init.body as string)).toEqual({ redirect_to: RETURN_TO });
  });

  // #158: a server with no Microsoft app registered is the state Outlook is in until one exists.
  // No retry fixes it, so it must not read as Outlook being unreachable.
  it('tells a server with no client for the provider apart from one that is down', async () => {
    stubApi(502, { title: 'Microsoft is not configured', status: 502 });
    expect(await startConnection(TOKEN, 'microsoft', RETURN_TO)).toEqual({
      ok: false,
      reason: 'not-configured',
    });

    stubApi(502, { title: 'Bad gateway' });
    expect(await startConnection(TOKEN, 'google', RETURN_TO)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('starts Outlook at its own endpoint (#158)', async () => {
    const fetchMock = stubApi(200, { data: { url: 'https://login.microsoftonline.com/x' } });
    expect(await startConnection(TOKEN, 'microsoft', RETURN_TO)).toEqual({
      ok: true,
      url: 'https://login.microsoftonline.com/x',
    });
    expect(lastRequest(fetchMock).url).toBe(`${API_URL}/v1/connections/microsoft/start`);
  });

  it('tells a refused redirect apart from an outage, so it is not read as one', async () => {
    stubApi(400, { title: 'Invalid redirect', code: 'validation_error' });
    expect(await startConnection(TOKEN, 'google', 'https://evil.test/')).toEqual({
      ok: false,
      reason: 'rejected',
    });
  });
});

describe('connectCalDav', () => {
  it('sends the Apple ID and the app-specific password once, and reports the connection', async () => {
    const fetchMock = stubApi(201, { data: { ...GOOGLE, provider: 'caldav' } });
    expect(await connectCalDav(TOKEN, 'maya@icloud.com', 'abcd-efgh-ijkl-mnop')).toEqual({
      ok: true,
    });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/caldav`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      username: 'maya@icloud.com',
      password: 'abcd-efgh-ijkl-mnop',
    });
  });

  it('names a password iCloud refused, which only a different password fixes', async () => {
    stubApi(400, { title: 'iCloud refused', status: 400, code: 'reauth_required' });
    expect(await connectCalDav(TOKEN, 'maya@icloud.com', 'wrong')).toEqual({
      ok: false,
      cause: 'reauth',
      detail: null,
    });
  });

  it('is unreachable when nothing answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Network request failed');
      }),
    );
    expect(await connectCalDav(TOKEN, 'maya@icloud.com', 'x')).toEqual({
      ok: false,
      cause: 'unreachable',
      detail: null,
    });
  });
});

describe('disconnectConnection', () => {
  it('deletes the connection by id', async () => {
    const fetchMock = stubApi(204);
    expect(await disconnectConnection(TOKEN, 'c 1')).toEqual({ ok: true });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/c%201`);
    expect(init.method).toBe('DELETE');
  });

  it('reports a refusal', async () => {
    stubApi(404, { title: 'Not found' });
    expect(await disconnectConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'gone',
      detail: null,
    });
  });
});

describe('syncConnection', () => {
  it('asks for a sync now and reports success', async () => {
    const fetchMock = stubApi(200, { data: { calendars: 2 } });
    expect(await syncConnection(TOKEN, 'c1')).toEqual({ ok: true });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/c1/sync`);
    expect(init.method).toBe('POST');
  });

  // #251: the whole point. #234 put the cause in `detail` and this module used to drop it on the
  // floor, leaving the screen one fixed sentence for every failure there is.
  it('carries the server’s detail back instead of a bare failure', async () => {
    stubApi(502, { title: 'Sync failed', status: 502, detail: 'invalid_grant' });
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'refused',
      detail: 'invalid_grant',
    });
  });

  it('tells a server that explained itself apart from one that said nothing', async () => {
    stubApi(502, { title: 'Sync failed' });
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'refused',
      detail: null,
    });
  });

  // #257: the server now says outright when only reconnecting helps — a rejected grant, or tokens
  // that no longer decrypt — rather than leaving the client to infer it from `detail`.
  it('names credentials only reconnecting can fix, when the server says so (#257)', async () => {
    stubApi(502, {
      title: 'Sync failed',
      status: 502,
      code: 'reauth_required',
      detail: 'invalid_grant',
    });
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'reauth',
      detail: 'invalid_grant',
    });
  });

  it('names a server that cannot sync Google at all — no retry supplies its configuration', async () => {
    stubApi(502, { title: 'Google is not configured', status: 502 });
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'not-configured',
      detail: null,
    });
  });

  it('names a connection the server no longer has, which connecting again is the way back from', async () => {
    stubApi(404, { title: 'Not found' });
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'gone',
      detail: null,
    });
  });

  it('is unreachable when nothing answers, or when there is no API to ask', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Network request failed');
      }),
    );
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'unreachable',
      detail: null,
    });

    delete process.env.EXPO_PUBLIC_API_URL;
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'unreachable',
      detail: null,
    });
  });

  it('survives a failure whose body is not the problem shape at all', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })),
    );
    expect(await syncConnection(TOKEN, 'c1')).toEqual({
      ok: false,
      cause: 'refused',
      detail: null,
    });
  });
});

describe('shownConnections', () => {
  it('leaves out a disconnected account and keeps the ones that need attention', () => {
    const connections: AccountConnection[] = [
      GOOGLE,
      { ...GOOGLE, id: 'c2', status: 'revoked' },
      { ...GOOGLE, id: 'c3', status: 'reauth_required' },
      { ...GOOGLE, id: 'c4', status: 'error' },
    ];
    expect(shownConnections(connections).map((it) => it.id)).toEqual(['c1', 'c3', 'c4']);
  });
});
