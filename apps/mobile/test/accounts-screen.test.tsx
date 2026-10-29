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
import AccountsSettings from '../app/(app)/settings/accounts';
import SettingsIndex from '../app/(app)/settings/index';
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
  /** #251: the problem body a failed sync answers with — `detail` is what #234 put there. */
  syncBody: null as unknown,
  /** #209: the verdict the server writes on the connection itself when a sync fails. */
  afterSync: null as AccountConnection[] | null,
  /** What the list becomes once the browser has been to Google and back. */
  afterConnect: null as AccountConnection[] | null,
  /** #212: `400` when the server does not recognise the `redirect_to` it was handed. */
  startStatus: 200,
  /** The `redirect_to` the app asked the callback to send the browser to (#212). */
  startedWith: null as string | null,
  /** #158: what `POST /v1/connections/caldav` answers — its status and problem body. */
  caldavStatus: 201,
  caldavBody: null as unknown,
  /** The Apple ID and password the app sent to connect iCloud. */
  caldavWith: null as unknown,
  /** #298: when set, `POST /v1/connections/caldav` does not answer until it resolves. */
  caldavHeld: null as Promise<void> | null,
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
      if (url.pathname === '/v1/connections/caldav') {
        server.caldavWith = JSON.parse(String(init.body ?? '{}'));
        if (server.caldavHeld !== null) await server.caldavHeld;
        if (server.caldavStatus !== 201) {
          return Response.json(server.caldavBody, { status: server.caldavStatus });
        }
        if (server.afterConnect !== null) server.connections = server.afterConnect;
        return Response.json({ data: server.connections.at(-1) }, { status: 201 });
      }
      if (url.pathname.endsWith('/start')) {
        server.startedWith =
          (JSON.parse(String(init.body ?? '{}')) as { redirect_to?: string }).redirect_to ?? null;
        if (server.startStatus === 400) {
          return Response.json(
            { title: 'Invalid redirect', code: 'validation_error' },
            { status: server.startStatus },
          );
        }
        if (server.afterConnect !== null) server.connections = server.afterConnect;
        if (url.pathname.includes('/microsoft/') && server.startStatus === 502) {
          return Response.json(
            { title: 'Microsoft is not configured', status: 502 },
            { status: 502 },
          );
        }
        return Response.json({ data: { url: `https://consent.test${url.pathname}` } });
      }
      if (url.pathname.endsWith('/sync')) {
        if (server.afterSync !== null) server.connections = server.afterSync;
        if (server.syncBody !== null) {
          return Response.json(server.syncBody, { status: server.syncStatus });
        }
        return new Response(null, { status: server.syncStatus });
      }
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
  renderScreen(ui, 390, undefined, undefined, undefined, undefined, false, fakeSupabase(signedIn));
  await act(async () => {});
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server.connections = [];
  server.listStatus = 200;
  server.syncStatus = 200;
  server.syncBody = null;
  server.afterSync = null;
  server.afterConnect = null;
  server.startStatus = 200;
  server.startedWith = null;
  server.caldavStatus = 201;
  server.caldavBody = null;
  server.caldavWith = null;
  server.caldavHeld = null;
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

    expect(screen.getByText(/Sign in to connect your calendars/)).toBeTruthy();
    expect(server.requests.filter((it) => it.includes('/connections'))).toEqual([]);
  });

  it('offers Google when nothing is connected', async () => {
    await renderAccounts();

    expect(button('Add a Google account')).toBeTruthy();
  });

  it('says the list could not be read, rather than drawing an empty one, and retries', async () => {
    server.listStatus = 502;
    await renderAccounts();

    expect(screen.getByText(/can’t reach your accounts right now/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a Google account' })).toBeNull();

    server.listStatus = 200;
    server.connections = [GOOGLE];
    await act(async () => fireEvent.click(button('Try again')));
    expect(await screen.findByText('maya@gmail.com')).toBeTruthy();
  });

  it('connects Google through the browser and says so when the account arrives', async () => {
    server.afterConnect = [GOOGLE];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

    expect(webBrowserState.opened[0]?.url).toBe('https://consent.test/v1/connections/google/start');
    await waitFor(() => expect(screen.getByText(/Google connected/)).toBeTruthy());
  });

  it('asks the callback to send the browser back to the app, so it closes itself (#212)', async () => {
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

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
    expect(button('Add a Google account')).toBeTruthy();
  });

  it('lists a second Google account beside the first instead of replacing it (#211)', async () => {
    server.connections = [GOOGLE];
    server.afterConnect = [GOOGLE, { ...GOOGLE, id: 'a2', account_email: 'maya.work@company.com' }];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

    await waitFor(() => expect(screen.getByText('maya.work@company.com')).toBeTruthy());
    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
    // The whole point of the address: two rows whose controls are not two identical names.
    expect(button('Disconnect maya@gmail.com')).toBeTruthy();
    expect(button('Disconnect maya.work@company.com')).toBeTruthy();
  });

  it('renders a connection made before the migration by its provider, not an empty line', async () => {
    server.connections = [{ ...GOOGLE, account_email: null }];
    await renderAccounts();

    // Once as the row's name and once as the button that adds another.
    expect(screen.getAllByText('Google')).toHaveLength(2);
    expect(button('Sync Google now')).toBeTruthy();
    expect(screen.getByText('No calendars yet')).toBeTruthy();
  });

  it('says nothing when the browser comes back without an account', async () => {
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

    expect(screen.queryByText(/Google connected/)).toBeNull();
    expect(screen.queryByText(/didn’t finish connecting/)).toBeNull();
    expect(button('Add a Google account')).toBeTruthy();
  });

  it('states a connection the callback itself refused, rather than staying silent (NFR-9)', async () => {
    webBrowserState.answer = {
      type: 'success',
      url: 'kairos://settings/accounts?status=failed',
    };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

    expect(
      screen.getByText('Google didn’t finish connecting. Try again in a moment.'),
    ).toBeTruthy();
  });

  it('says a connection the plan refused is the plan, not a moment to wait (#817)', async () => {
    webBrowserState.answer = {
      type: 'success',
      url: 'kairos://settings/accounts?status=failed&code=plan_limit_connected_accounts',
    };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

    expect(
      screen.getByText(
        'Google wasn’t connected. Your plan has no room for another calendar account.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Try again/)).toBeNull();
  });

  it('tells a refused redirect apart from Google being unreachable', async () => {
    server.startStatus = 400;
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add a Google account')));

    expect(screen.getByText(/doesn’t recognise it/)).toBeTruthy();
    expect(screen.queryByText(/can’t be reached from Kairos/)).toBeNull();
    expect(webBrowserState.opened).toEqual([]);
  });

  it('states a failed sync in words, naming the account it failed on', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@gmail.com now')));

    // #251 keeps this sentence for exactly this case: a server that failed without explaining
    // itself is indistinguishable from a blip, and a blip is what "try again" is right about.
    expect(screen.getByText('maya@gmail.com didn’t sync. Try again in a moment.')).toBeTruthy();
  });

  // #251, found on a device: `Sync now` failed twice against a healthy server and the app said
  // "try again in a moment" both times. Retrying could not work — the stored tokens were the
  // cause, and reconnecting cleared it at once. The advice pointed away from the fix.
  it('stops offering a retry for a failure the server explained, and points at the fix', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    server.syncBody = { title: 'Sync failed', status: 502, detail: 'invalid_grant' };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@gmail.com now')));

    expect(screen.getByText(/reconnect the account/)).toBeTruthy();
    expect(screen.queryByText(/Try again in a moment/)).toBeNull();
    // The server's own words are never on screen: `detail` is whatever threw, not Kairos's copy.
    expect(screen.queryByText(/invalid_grant/)).toBeNull();
  });

  it('says the grant itself is gone when the server marks the account for re-auth (#209)', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    server.syncBody = { title: 'Sync failed', status: 502, detail: '401 Invalid Credentials' };
    server.afterSync = [{ ...GOOGLE, status: 'reauth_required' }];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@gmail.com now')));

    expect(screen.getByText(/Kairos can’t sign in to maya@gmail.com any more/)).toBeTruthy();
    expect(screen.queryByText(/Try again in a moment/)).toBeNull();
    // And the row itself offers the way out the sentence names.
    expect(button('Reconnect maya@gmail.com')).toBeTruthy();
  });

  // #257: the failure's own `code` names the cause, so the sentence does not depend on the list
  // having been re-read with the server's verdict on it.
  it('points at reconnecting when the failure itself says only that helps (#257)', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    server.syncBody = {
      title: 'Sync failed',
      status: 502,
      code: 'reauth_required',
      detail: 'unable to authenticate data',
    };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@gmail.com now')));

    expect(
      screen.getByText(
        'Kairos can’t sign in to maya@gmail.com any more. Reconnect it to start syncing again.',
      ),
    ).toBeTruthy();
  });

  // #158: an account is not always Google's, and a server-side sentence must not say it is.
  it('names the account’s own provider when that provider is not configured', async () => {
    server.connections = [{ ...GOOGLE, provider: 'microsoft', account_email: 'maya@outlook.com' }];
    server.syncStatus = 502;
    server.syncBody = { title: 'Microsoft is not configured', status: 502 };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@outlook.com now')));

    expect(screen.getByText(/can’t sync with Outlook/)).toBeTruthy();
  });

  it('names a server that cannot sync Google at all, rather than blaming the account', async () => {
    server.connections = [GOOGLE];
    server.syncStatus = 502;
    server.syncBody = { title: 'Google is not configured', status: 502 };
    await renderAccounts();

    await act(async () => fireEvent.click(button('Sync maya@gmail.com now')));

    expect(screen.getByText(/can’t sync with Google/)).toBeTruthy();
    expect(screen.queryByText(/Try again in a moment/)).toBeNull();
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
    await waitFor(() => expect(button('Add a Google account')).toBeTruthy());
  });
});

const ICLOUD: AccountConnection = {
  id: 'a3',
  provider: 'caldav',
  status: 'active',
  account_email: 'maya@icloud.com',
  created_at: '2026-09-24T10:00:00Z',
};

describe('Settings → Accounts, beyond Google (#158)', () => {
  it('offers Google, Outlook and iCloud side by side when nothing is connected', async () => {
    await renderAccounts();

    expect(button('Add a Google account')).toBeTruthy();
    expect(button('Add an Outlook account')).toBeTruthy();
    expect(button('Add an iCloud account')).toBeTruthy();
    expect(screen.getByText(/Google, Outlook and iCloud calendars/)).toBeTruthy();
  });

  it('connects Outlook through the browser, at Microsoft’s own endpoint', async () => {
    server.afterConnect = [{ ...GOOGLE, id: 'a2', provider: 'microsoft' }];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add an Outlook account')));

    expect(server.requests).toContain('POST /v1/connections/microsoft/start');
    expect(webBrowserState.opened[0]?.url).toBe(
      'https://consent.test/v1/connections/microsoft/start',
    );
    await waitFor(() => expect(screen.getByText(/Outlook connected/)).toBeTruthy());
  });

  // Until an Azure app is registered, this is what every Outlook press meets. No retry fixes it.
  it('says a server with no Outlook app cannot connect one, rather than that Outlook is down', async () => {
    server.startStatus = 502;
    await renderAccounts();

    await act(async () => fireEvent.click(button('Add an Outlook account')));

    expect(screen.getByText(/can’t connect Outlook/)).toBeTruthy();
    expect(screen.queryByText(/Try again in a moment/)).toBeNull();
    expect(webBrowserState.opened).toEqual([]);
  });

  it('connects iCloud from a sheet, with no browser, and says so', async () => {
    server.afterConnect = [ICLOUD];
    await renderAccounts();

    fireEvent.click(button('Add an iCloud account'));
    fireEvent.change(screen.getByLabelText('Apple ID'), { target: { value: 'maya@icloud.com' } });
    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'abcd-efgh-ijkl-mnop' },
    });
    await act(async () => fireEvent.click(button('Connect iCloud')));

    expect(server.caldavWith).toEqual({
      username: 'maya@icloud.com',
      password: 'abcd-efgh-ijkl-mnop',
    });
    expect(webBrowserState.opened).toEqual([]);
    await waitFor(() => expect(screen.getByText(/iCloud connected/)).toBeTruthy());
    expect(screen.queryByLabelText('App-specific password')).toBeNull();
    expect(screen.getByText('maya@icloud.com')).toBeTruthy();
  });

  it('says it is connecting until iCloud answers (#298)', async () => {
    let answer = () => {};
    server.caldavHeld = new Promise((resolve) => (answer = resolve));
    server.afterConnect = [ICLOUD];
    await renderAccounts();

    fireEvent.click(button('Add an iCloud account'));
    fireEvent.change(screen.getByLabelText('Apple ID'), { target: { value: 'maya@icloud.com' } });
    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'abcd-efgh-ijkl-mnop' },
    });
    await act(async () => fireEvent.click(button('Connect iCloud')));

    expect(button('Connecting…').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText(/Checking the password with Apple/)).toBeTruthy();

    await act(async () => answer());
    await waitFor(() => expect(screen.getByText(/iCloud connected/)).toBeTruthy());
    expect(screen.queryByText(/Checking the password with Apple/)).toBeNull();
  });

  it('keeps the sheet open on a refused password, and says what to check', async () => {
    server.caldavStatus = 400;
    server.caldavBody = { title: 'iCloud refused', status: 400, code: 'reauth_required' };
    await renderAccounts();

    fireEvent.click(button('Add an iCloud account'));
    fireEvent.change(screen.getByLabelText('Apple ID'), { target: { value: 'maya@icloud.com' } });
    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'my-apple-id-password' },
    });
    await act(async () => fireEvent.click(button('Connect iCloud')));

    expect(screen.getByText(/iCloud didn’t accept that Apple ID and password/)).toBeTruthy();
    expect(screen.getByLabelText('App-specific password')).toBeTruthy();
  });

  it('opens Apple’s page for making an app-specific password', async () => {
    await renderAccounts();

    fireEvent.click(button('Add an iCloud account'));
    await act(async () => fireEvent.click(button('Make one at account.apple.com')));

    expect(webBrowserState.browsed).toEqual(['https://account.apple.com/account/manage']);
  });

  it('reconnects an iCloud account by asking its password again, not through a browser', async () => {
    server.connections = [{ ...ICLOUD, status: 'reauth_required' }];
    await renderAccounts();

    fireEvent.click(button('Reconnect maya@icloud.com'));

    expect((screen.getByLabelText('Apple ID') as HTMLInputElement).value).toBe('maya@icloud.com');
    expect(webBrowserState.opened).toEqual([]);
  });

  it('reconnects an Outlook account through Microsoft, not Google', async () => {
    server.connections = [{ ...GOOGLE, provider: 'microsoft', status: 'reauth_required' }];
    await renderAccounts();

    await act(async () => fireEvent.click(button('Reconnect maya@gmail.com')));

    expect(server.requests).toContain('POST /v1/connections/microsoft/start');
  });
});

describe('the Settings index', () => {
  it('names an account that needs attention before the section is opened', async () => {
    server.connections = [{ ...GOOGLE, status: 'reauth_required' }];
    await renderAccounts(true, <SettingsIndex />);

    expect(screen.getByText('Google needs attention')).toBeTruthy();
  });
});
