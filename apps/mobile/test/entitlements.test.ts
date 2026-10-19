// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ENTITLEMENTS_KEY,
  clearCachedEntitlements,
  exceeds,
  fetchEntitlements,
  locks,
  parseEntitlements,
  readCachedEntitlements,
  writeCachedEntitlements,
  type Entitlements,
} from '../src/entitlements';

const API_URL = 'http://api.test';
const TOKEN = 'token-1';

/** `GET /v1/me/entitlements` for a Free caller, as `services/api/src/entitlements.ts` answers. */
const FREE: Entitlements = {
  tier: 'free',
  source: null,
  group_id: null,
  renews_at: null,
  ends_at: null,
  limits: { connected_accounts: 2, active_jobs: 1, participants_per_job: 10 },
  features: {
    true_free_time: false,
    conflict_radar: false,
    custom_widgets: false,
    groups: false,
    published_feeds: false,
    admin_console: false,
    priority_queue: false,
  },
};

const PERSONAL: Entitlements = {
  ...FREE,
  tier: 'personal',
  source: 'app_store',
  renews_at: '2026-11-03T09:00:00.000Z',
  limits: { connected_accounts: null, active_jobs: null, participants_per_job: 25 },
  features: { ...FREE.features, true_free_time: true, conflict_radar: true, custom_widgets: true },
};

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

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  process.env.EXPO_PUBLIC_PAYWALL = 'on';
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_PAYWALL;
});

describe('fetchEntitlements', () => {
  it('reads the caller’s entitlements with their token', async () => {
    const fetchMock = stubApi(200, { data: PERSONAL });
    expect(await fetchEntitlements(TOKEN)).toEqual({ ok: true, entitlements: PERSONAL });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API_URL}/v1/me/entitlements`);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('asks nothing when no API is configured', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    const fetchMock = stubApi(200, { data: FREE });
    expect(await fetchEntitlements(TOKEN)).toEqual({ ok: false, reason: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unavailable when the server has no such route yet, or fails', async () => {
    stubApi(404);
    expect(await fetchEntitlements(TOKEN)).toEqual({ ok: false, reason: 'unavailable' });
    stubApi(502);
    expect(await fetchEntitlements(TOKEN)).toEqual({ ok: false, reason: 'unavailable' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await fetchEntitlements(TOKEN)).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('is unavailable when the answer is not the contract’s shape', async () => {
    stubApi(200, { data: { tier: 'gold' } });
    expect(await fetchEntitlements(TOKEN)).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('parseEntitlements', () => {
  it('keeps a whole answer', () => {
    expect(parseEntitlements(FREE)).toEqual(FREE);
    expect(parseEntitlements(PERSONAL)).toEqual(PERSONAL);
  });

  it('refuses an unknown tier, a missing feature or a limit that is not a count', () => {
    expect(parseEntitlements({ ...FREE, tier: 'gold' })).toBeNull();
    expect(
      parseEntitlements({ ...FREE, features: { ...FREE.features, conflict_radar: undefined } }),
    ).toBeNull();
    expect(
      parseEntitlements({ ...FREE, limits: { ...FREE.limits, connected_accounts: 'two' } }),
    ).toBeNull();
    expect(parseEntitlements(null)).toBeNull();
  });
});

describe('the cache', () => {
  it('reads back what was written, for the next launch offline', async () => {
    expect(await readCachedEntitlements()).toBeNull();
    await writeCachedEntitlements(PERSONAL);
    expect(await readCachedEntitlements()).toEqual(PERSONAL);
  });

  it('forgets on sign-out', async () => {
    await writeCachedEntitlements(PERSONAL);
    await clearCachedEntitlements();
    expect(await readCachedEntitlements()).toBeNull();
  });

  it('reads a broken blob as nothing known', async () => {
    window.localStorage.setItem(ENTITLEMENTS_KEY, '{"tier":');
    expect(await readCachedEntitlements()).toBeNull();
  });
});

describe('locks', () => {
  it('locks a Personal feature on Free, and not on Personal', () => {
    expect(locks(FREE, 'true_free_time')).toBe(true);
    expect(locks(FREE, 'conflict_radar')).toBe(true);
    expect(locks(PERSONAL, 'true_free_time')).toBe(false);
  });

  it('locks nothing when nothing is known', () => {
    expect(locks(null, 'conflict_radar')).toBe(false);
  });

  it('locks nothing while the paywall is switched off', () => {
    delete process.env.EXPO_PUBLIC_PAYWALL;
    expect(locks(FREE, 'conflict_radar')).toBe(false);
  });
});

describe('exceeds', () => {
  it('is met by a third account on Free, not the second', () => {
    expect(exceeds(FREE, 'connected_accounts', 2)).toBe(false);
    expect(exceeds(FREE, 'connected_accounts', 3)).toBe(true);
  });

  it('is met by an 11th person on Free, and a 26th on Personal', () => {
    expect(exceeds(FREE, 'participants_per_job', 10)).toBe(false);
    expect(exceeds(FREE, 'participants_per_job', 11)).toBe(true);
    expect(exceeds(PERSONAL, 'participants_per_job', 26)).toBe(true);
  });

  it('is never met by an unlimited plan, nothing known, or the paywall switched off', () => {
    expect(exceeds(PERSONAL, 'connected_accounts', 40)).toBe(false);
    expect(exceeds(null, 'connected_accounts', 40)).toBe(false);
    delete process.env.EXPO_PUBLIC_PAYWALL;
    expect(exceeds(FREE, 'connected_accounts', 3)).toBe(false);
  });
});
