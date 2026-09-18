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
    expect(await screen.findByText('Google')).toBeTruthy();
  });

  it('connects Google through the browser and says so when the account arrives', async () => {
    server.afterConnect = [GOOGLE];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    expect(webBrowserState.opened[0]?.url).toBe('https://accounts.google.test/consent');
    await waitFor(() => expect(screen.getByText(/Google connected/)).toBeTruthy());
    // One Google account for now (#211): no second button to overwrite the first with.
    expect(screen.queryByRole('button', { name: 'Connect Google' })).toBeNull();
  });

  it('says nothing when the browser comes back without an account', async () => {
    await renderAccounts();

    await act(async () => fireEvent.click(button('Connect Google')));

    expect(screen.queryByText(/Google connected/)).toBeNull();
    expect(button('Connect Google')).toBeTruthy();
  });

  it('states a failed sync in words', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync Google now')));

    expect(screen.getByText('Google didn’t sync. Try again in a moment.')).toBeTruthy();
  });

  it('disconnects only after the sheet is confirmed, and the account leaves the list', async () => {
    server.connections = [GOOGLE];
    await renderAccounts();

    fireEvent.click(button('Disconnect Google'));
    expect(server.requests).not.toContain('DELETE /v1/connections/a1');

    const confirm = screen.getAllByRole('button', { name: 'Disconnect Google' }).at(-1)!;
    await act(async () => fireEvent.click(confirm));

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
