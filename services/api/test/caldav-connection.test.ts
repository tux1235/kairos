import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';

// #158: connecting an iCloud account over CalDAV — no OAuth, an app-specific password given once.
// Deliberately built with no Google OAuth configured: an iCloud connection must not need it.
const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });

afterAll(async () => {
  await app.close();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const HOME = 'https://p42-caldav.icloud.com/123456/calendars/';

function multistatus(inner: string): Response {
  return new Response(
    `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${inner}</d:multistatus>`,
    { status: 207 },
  );
}

/** A fake iCloud answering by method and URL: discovery finds one calendar, `Home`, whose
 * `sync-collection` is empty. */
function icloud() {
  return vi.fn((url: string, init: RequestInit) => {
    if (init.method === 'PROPFIND' && url === 'https://caldav.icloud.com/') {
      return Promise.resolve(
        multistatus(
          '<d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/123456/principal/</d:href></d:current-user-principal></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>',
        ),
      );
    }
    if (init.method === 'PROPFIND' && url.endsWith('/123456/principal/')) {
      return Promise.resolve(
        multistatus(
          `<d:response><d:href>/123456/principal/</d:href><d:propstat><d:prop><c:calendar-home-set><d:href>${HOME}</d:href></c:calendar-home-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
        ),
      );
    }
    if (init.method === 'PROPFIND' && url === HOME) {
      return Promise.resolve(
        multistatus(
          '<d:response><d:href>/123456/calendars/home/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Home</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>',
        ),
      );
    }
    if (init.method === 'REPORT' && url === `${HOME}home/`) {
      return Promise.resolve(multistatus('<d:sync-token>tok-1</d:sync-token>'));
    }
    return Promise.resolve(new Response('unexpected', { status: 500 }));
  });
}

describe('POST /v1/connections/caldav (#158)', () => {
  it('discovers the account, stores it as a caldav connection and syncs it', async () => {
    const fetchMock = icloud();
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/caldav',
      payload: { username: 'me@icloud.com', password: 'abcd-efgh-ijkl-mnop' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({
      provider: 'caldav',
      status: 'active',
      account_email: 'me@icloud.com',
    });
    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(listed.json().data.some((c: { provider: string }) => c.provider === 'caldav')).toBe(
      true,
    );
    // The first sync, after the answer (#335), reached the discovered calendar's sync-collection.
    await vi.waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => url === `${HOME}home/` && init.method === 'REPORT',
        ),
      ).toBe(true),
    );

    // And Sync now works on it with no Google configuration anywhere.
    const connectionId = response.json().data.id as string;
    const sync = await app.inject({ method: 'POST', url: `/v1/connections/${connectionId}/sync` });
    expect(sync.statusCode).toBe(200);
    expect(sync.json().data.calendars).toBe(1);
  });

  it('#335: answers 201 without waiting on the first sync, then syncs the stored calendar', async () => {
    const answer = icloud();
    // The discovered calendar's sync-collection never answers: the connect must not wait on it.
    const fetchMock = vi.fn((url: string, init: RequestInit) =>
      init.method === 'REPORT' ? new Promise<Response>(() => {}) : answer(url, init),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/caldav',
      payload: { username: 'slow-335@icloud.com', password: 'abcd-efgh-ijkl-mnop' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({ provider: 'caldav', status: 'active' });

    // The sync after the answer reached `Home` — stored by the route from the password check's
    // discovery, which ran once (three PROPFINDs), not again inside the sync.
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init.method === 'REPORT')).toBe(true),
    );
    expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PROPFIND')).toHaveLength(3);
  });

  it('#335: a first sync that fails after the answer is logged', async () => {
    const answer = icloud();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) =>
        init.method === 'REPORT'
          ? Promise.reject(new Error('iCloud went away'))
          : answer(url, init),
      ),
    );
    const errorSpy = vi.spyOn(app.log, 'error');

    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/caldav',
      payload: { username: 'failing-335@icloud.com', password: 'abcd-efgh-ijkl-mnop' },
    });
    expect(response.statusCode).toBe(201);
    await vi.waitFor(() =>
      expect(errorSpy.mock.calls.map(([message]) => String(message))).toContainEqual(
        expect.stringMatching(
          /POST \/v1\/connections\/caldav: first sync failed: .*iCloud went away/,
        ),
      ),
    );
    errorSpy.mockRestore();
  });

  it('refuses a password iCloud refuses, with reauth_required, and creates nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 401 })));
    const before = (await app.inject({ method: 'GET', url: '/v1/connections' })).json().data.length;

    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/caldav',
      payload: { username: 'me@icloud.com', password: 'wrong' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('reauth_required');
    const after = (await app.inject({ method: 'GET', url: '/v1/connections' })).json().data.length;
    expect(after).toBe(before);
  });

  it('refuses a body without both username and password', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/connections/caldav',
      payload: { username: 'me@icloud.com' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });
});
