import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  disconnectConnection,
  listConnections,
  shownConnections,
  startGoogleConnection,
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

describe('startGoogleConnection', () => {
  const RETURN_TO = 'kairos://settings/accounts';

  it('returns the consent URL to open, and tells the server where to send the browser back', async () => {
    const fetchMock = stubApi(200, { data: { url: 'https://accounts.google.com/o/oauth2/x' } });
    expect(await startGoogleConnection(TOKEN, RETURN_TO)).toEqual({
      ok: true,
      url: 'https://accounts.google.com/o/oauth2/x',
    });
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/google/start`);
    expect(init.method).toBe('POST');
    // #212: without this the callback answers raw JSON and the in-app browser never closes.
    expect(JSON.parse(init.body as string)).toEqual({ redirect_to: RETURN_TO });
  });

  it('is unavailable when the server has no Google client', async () => {
    stubApi(502, { title: 'Google is not configured' });
    expect(await startGoogleConnection(TOKEN, RETURN_TO)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('tells a refused redirect apart from an outage, so it is not read as one', async () => {
    stubApi(400, { title: 'Invalid redirect', code: 'validation_error' });
    expect(await startGoogleConnection(TOKEN, 'https://evil.test/')).toEqual({
      ok: false,
      reason: 'rejected',
    });
  });
});

describe('disconnectConnection', () => {
  it('deletes the connection by id', async () => {
    const fetchMock = stubApi(204);
    expect(await disconnectConnection(TOKEN, 'c 1')).toBe(true);
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/c%201`);
    expect(init.method).toBe('DELETE');
  });

  it('reports a refusal', async () => {
    stubApi(404, { title: 'Not found' });
    expect(await disconnectConnection(TOKEN, 'c1')).toBe(false);
  });
});

describe('syncConnection', () => {
  it('asks for a sync now and reports success', async () => {
    const fetchMock = stubApi(200, { data: { calendars: 2 } });
    expect(await syncConnection(TOKEN, 'c1')).toBe(true);
    const { url, init } = lastRequest(fetchMock);
    expect(url).toBe(`${API_URL}/v1/connections/c1/sync`);
    expect(init.method).toBe('POST');
  });

  it('reports a failed sync', async () => {
    stubApi(502, { title: 'Sync failed' });
    expect(await syncConnection(TOKEN, 'c1')).toBe(false);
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
