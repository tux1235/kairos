// @vitest-environment jsdom
/**
 * Settings → Accounts (#165, FR-2): the connected calendar accounts, wired to `/v1/connections`.
 *
 * What is pinned down is NFR-9's half: every state that is not "here are your accounts" says what
 * it is instead of drawing an empty list, a failed account is named on the Settings index before
 * the section is opened, and connecting says so only when an account actually arrived.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import AccountsSettings from '../app/settings/accounts';
import SettingsIndex from '../app/settings/index';
import { AccountsProvider } from '../src/accounts';
import type { AccountConnection } from '../src/connections';
import { renderScreen } from './screen';
import { webBrowserState } from './expo-web-browser';

const API_URL = 'http://api.test';
const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };
const GOOGLE: AccountConnection = {
  id: 'a1',
  provider: 'google',
  status: 'active',
  account_email: 'maya@gmail.com',
  created_at: '2026-09-18T10:00:00Z',
};

/** A signed-in (or not) project that answers only what `AuthProvider` and the accounts ask. */
function fakeSupabase(signedIn: boolean): SupabaseClient {
  const session = signedIn
    ? { access_token: 'token-1', refresh_token: 'r', expires_at: 1, user: USER }
    : null;
  return {
    auth: {
      onAuthStateChange(callback: (event: string, next: typeof session) => void) {
        callback('INITIAL_SESSION', session);
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      startAutoRefresh: async () => {},
      stopAutoRefresh: async () => {},
      getSession: async () => ({ data: { session }, error: null }),
    },
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async () => ({ data: false, error: null }),
  } as unknown as SupabaseClient;
}

/** `services/api`, answering `/v1/connections*` from `server`, and recording what it was asked. */
const server = {
  connections: [] as AccountConnection[],
  listStatus: 200,
  syncStatus: 200,
  /** What the list becomes once the browser has been to Google and back. */
  afterConnect: null as AccountConnection[] | null,
  /** #212: `400` when the server does not recognise the `redirect_to` it was handed. */
  startStatus: 200,
  /** The `redirect_to` the app asked the callback to send the browser to (#212). */
  startedWith: null as string | null,
  requests: [] as string[],
};

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      const method = init.method ?? 'GET';
      server.requests.push(`${method} ${url.pathname}`);
      if (url.pathname === '/v1/connections' && method === 'GET') {
        if (server.listStatus !== 200) return new Response(null, { status: server.listStatus });
        return Response.json({ data: server.connections });
      }
      if (url.pathname === '/v1/connections/google/start') {
        server.startedWith =
          (JSON.parse(String(init.body ?? '{}')) as { redirect_to?: string }).redirect_to ?? null;
        if (server.startStatus !== 200) {
          return Response.json(
            { title: 'Invalid redirect', code: 'validation_error' },
            { status: server.startStatus },
          );
        }
        if (server.afterConnect !== null) server.connections = server.afterConnect;
        return Response.json({ data: { url: 'https://accounts.google.test/consent' } });
      }
      if (url.pathname.endsWith('/sync')) return new Response(null, { status: server.syncStatus });
      if (method === 'DELETE') {
        server.connections = server.connections.map((it) => ({ ...it, status: 'revoked' }));
        return new Response(null, { status: 204 });
      }
      // `/v1/me`, which AuthProvider reads on sign-in.
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
}

async function renderAccounts(signedIn = true, ui = <AccountsSettings />) {
  renderScreen(
    <AccountsProvider>{ui}</AccountsProvider>,
    390,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    fakeSupabase(signedIn),
  );
  await act(async () => {});
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server.connections = [];
  server.listStatus = 200;
  server.syncStatus = 200;
  server.afterConnect = null;
  server.startStatus = 200;
  server.startedWith = null;
  server.requests = [];
  webBrowserState.reset();
  stubApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

const button = (name: string) => screen.getByRole('button', { name });

describe('Settings → Accounts', () => {
  it('asks a signed-out phone to sign in, and asks the server nothing', async () => {
    await renderAccounts(false);

    expect(screen.getByText(/Sign in to connect your Google calendars/)).toBeTruthy();
    expect(server.requests.filter((it) => it.includes('/connections'))).toEqual([]);
  });

  it('offers Google when nothing is connected', async () => {
    await renderAccounts();

    expect(button('Connect Google')).toBeTruthy();
  });

  it('says the list could not be read, rather than drawing an empty one, and retries', async () => {
    server.listStatus = 502;
    await renderAccounts();

    expect(screen.getByText(/can’t reach your accounts right now/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Google' })).toBeNull();

    server.listStatus = 200;
    server.connections = [GOOGLE];
    await act(async () => fireEvent.click(button('Try again')));
    expect(await screen.findByText('maya@gmail.com')).toBeTruthy();
  });

  it('connects Google through the browser and says so when the account arrives', async () => {
    server.afterConnect = [GOOGLE];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    expect(webBrowserState.opened[0]?.url).toBe('https://accounts.google.test/consent');
    await waitFor(() => expect(screen.getByText(/Google connected/)).toBeTruthy());
  });

  it('asks the callback to send the browser back to the app, so it closes itself (#212)', async () => {
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    // The same deep link handed to `openAuthSessionAsync` — a different one would leave the
    // browser open on the callback's own JSON, which is the bug this closes.
    expect(server.startedWith).toMatch(/^kairos:\/\//);
    expect(webBrowserState.opened[0]?.redirect).toBe(server.startedWith);
  });

  it('names an account by the address it is signed in as, and offers to add another', async () => {
    server.connections = [GOOGLE];
    await renderAccounts();

    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
    expect(screen.getByText('Google · No calendars yet')).toBeTruthy();
    expect(button('Add another Google account')).toBeTruthy();
  });

  it('lists a second Google account beside the first instead of replacing it (#211)', async () => {
    server.connections = [GOOGLE];
    server.afterConnect = [GOOGLE, { ...GOOGLE, id: 'a2', account_email: 'maya.work@company.com' }];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add another Google account')));

    await waitFor(() => expect(screen.getByText('maya.work@company.com')).toBeTruthy());
    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
    // The whole point of the address: two rows whose controls are not two identical names.
    expect(button('Disconnect maya@gmail.com')).toBeTruthy();
    expect(button('Disconnect maya.work@company.com')).toBeTruthy();
  });

  it('renders a connection made before the migration by its provider, not an empty line', async () => {
    server.connections = [{ ...GOOGLE, account_email: null }];
    await renderAccounts();

    expect(screen.getByText('Google')).toBeTruthy();
    expect(screen.getByText('No calendars yet')).toBeTruthy();
  });

  it('says nothing when the browser comes back without an account', async () => {
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    expect(screen.queryByText(/Google connected/)).toBeNull();
    expect(screen.queryByText(/didn’t finish connecting/)).toBeNull();
    expect(button('Connect Google')).toBeTruthy();
  });

  it('states a connection the callback itself refused, rather than staying silent (NFR-9)', async () => {
    webBrowserState.answer = {
      type: 'success',
      url: 'kairos://settings/accounts?status=failed',
    };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    expect(
      screen.getByText('Google didn’t finish connecting. Try again in a moment.'),
    ).toBeTruthy();
  });

  it('tells a refused redirect apart from Google being unreachable', async () => {
    server.startStatus = 400;
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    expect(screen.getByText(/doesn’t recognise it/)).toBeTruthy();
    expect(screen.queryByText(/can’t be reached from Kairos/)).toBeNull();
    expect(webBrowserState.opened).toEqual([]);
  });

  it('states a failed sync in words, naming the account it failed on', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@gmail.com now')));

    expect(screen.getByText('maya@gmail.com didn’t sync. Try again in a moment.')).toBeTruthy();
  });

  it('disconnects only after the sheet is confirmed, and the account leaves the list', async () => {
    server.connections = [GOOGLE];
    await renderAccounts();

    fireEvent.click(button('Disconnect maya@gmail.com'));
    expect(server.requests).not.toContain('DELETE /v1/connections/a1');
    // #212 deletes the mirrored calendars — the sheet must not promise they stay.
    expect(screen.getByText(/the calendars it brought are removed from your board/)).toBeTruthy();

    await act(async () => fireEvent.click(button('Disconnect Google')));

    expect(server.requests).toContain('DELETE /v1/connections/a1');
    await waitFor(() => expect(button('Connect Google')).toBeTruthy());
  });
});

describe('the Settings index', () => {
  it('names an account that needs attention before the section is opened', async () => {
    server.connections = [{ ...GOOGLE, status: 'reauth_required' }];
    await renderAccounts(true, <SettingsIndex />);

    expect(screen.getByText('Google needs attention')).toBeTruthy();
  });
});
