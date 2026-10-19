// @vitest-environment jsdom
/**
 * The paywall in the app (#717): Settings › Plans, and the offers where a limit is met.
 *
 * What is pinned down is the owner's three rules from `shape` (2026-10-19): the paywall locks
 * nothing while it is switched off, nothing known locks nothing, and a limit met offers a plan
 * on a sheet that undoes nothing. The words and the parts are `packages/ui/test/plans.test.tsx`'s.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import AccountsSettings from '../app/(app)/settings/accounts';
import SettingsIndex from '../app/(app)/settings/index';
import PlansSettings from '../app/(app)/settings/plans';
import CalendarScreen from '../app/(app)/index';
import { EntitlementsProvider } from '../src/entitlements-store';
import type { Entitlements } from '../src/entitlements';
import type { AccountConnection } from '../src/connections';
import { renderScreen } from './screen';
import { navigation, resetNavigation } from './expo-router';

const API_URL = 'http://api.test';
const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };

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

const account = (id: string, email: string): AccountConnection => ({
  id,
  provider: 'google',
  status: 'active',
  account_email: email,
  created_at: '2026-09-18T10:00:00Z',
});

const server = {
  /** `null`: the route isn't there yet, as on a server before `0027` (404). */
  entitlements: FREE as Entitlements | null,
  connections: [] as AccountConnection[],
  requests: [] as string[],
};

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

async function render(ui: React.ReactElement, signedIn = true) {
  renderScreen(ui, 390, undefined, undefined, undefined, undefined, false, fakeSupabase(signedIn));
  await act(async () => {});
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  process.env.EXPO_PUBLIC_PAYWALL = 'on';
  server.entitlements = FREE;
  server.connections = [];
  server.requests = [];
  resetNavigation();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      server.requests.push(`${init.method ?? 'GET'} ${url.pathname}`);
      if (url.pathname === '/v1/me/entitlements') {
        return server.entitlements === null
          ? new Response(null, { status: 404 })
          : Response.json({ data: server.entitlements });
      }
      if (url.pathname === '/v1/connections') return Response.json({ data: server.connections });
      if (url.pathname.endsWith('/start')) {
        return Response.json({ data: { url: 'https://consent.test/start' } });
      }
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_PAYWALL;
});

describe('Settings › Plans', () => {
  it('reads the plan on the index, and lists the plans with yours marked', async () => {
    await render(<SettingsIndex />);
    expect(await screen.findByRole('button', { name: 'Plans, Free' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Plans, Free' }));
    expect(navigation().push).toHaveBeenCalledWith('/settings/plans');
    cleanup();

    await render(<PlansSettings />);
    expect(await screen.findByLabelText('Free, your plan')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Personal' })).toBeTruthy();
  });

  it('isn’t on the index while the paywall is switched off, and asks nothing', async () => {
    delete process.env.EXPO_PUBLIC_PAYWALL;
    await render(<SettingsIndex />);
    expect(screen.queryByRole('button', { name: /^Plans/ })).toBeNull();
    expect(server.requests).not.toContain('GET /v1/me/entitlements');
  });

  it('says it can’t check the plan when the server has no answer, and lists the plans', async () => {
    server.entitlements = null;
    await render(<PlansSettings />);
    expect(await screen.findByText('Kairos can’t check your plan right now.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Organisation' })).toBeTruthy();
    expect(screen.queryByText('Your plan')).toBeNull();
  });

  it('asks a signed-out reader to sign in', async () => {
    await render(<PlansSettings />, false);
    expect(await screen.findByText('Sign in to see your plan.')).toBeTruthy();
  });

  it('opens on the kept answer offline, the next launch', async () => {
    await render(<PlansSettings />);
    await screen.findByLabelText('Free, your plan');
    cleanup();

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await render(<PlansSettings />);
    expect(await screen.findByLabelText('Free, your plan')).toBeTruthy();
  });
});

describe('a third account on Free', () => {
  beforeEach(() => {
    server.connections = [account('a1', 'maya@gmail.com'), account('a2', 'maya@work.com')];
  });

  it('offers Personal in place of opening Google, and See plans goes to Plans', async () => {
    await render(<AccountsSettings />);
    await screen.findByText('maya@work.com');
    await waitFor(() => expect(server.requests).toContain('GET /v1/me/entitlements'));
    await act(async () => {});

    fireEvent.click(screen.getByRole('button', { name: 'Add a Google account' }));
    expect(await screen.findByText('More than 2 accounts')).toBeTruthy();
    expect(server.requests.some((it) => it.endsWith('/start'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'See plans' }));
    expect(navigation().push).toHaveBeenCalledWith('/settings/plans');
  });

  it('connects as before when nothing is known', async () => {
    server.entitlements = null;
    await render(<AccountsSettings />);
    await screen.findByText('maya@work.com');
    fireEvent.click(screen.getByRole('button', { name: 'Add a Google account' }));
    await waitFor(() => expect(server.requests).toContain('POST /v1/connections/google/start'));
    expect(screen.queryByText('More than 2 accounts')).toBeNull();
  });
});

describe('the board on Free', { timeout: 15_000 }, () => {
  async function renderBoard() {
    renderScreen(
      <EntitlementsProvider initial={FREE}>
        <CalendarScreen />
      </EntitlementsProvider>,
      390,
    );
    await screen.findByRole('button', { name: /^Radar/ });
  }

  it('offers Personal from the radar, and doesn’t open it', async () => {
    await renderBoard();
    fireEvent.click(screen.getByRole('button', { name: /^Radar/ }));
    expect(await screen.findByText('The radar is Personal')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByText('The radar is Personal')).toBeNull());
  });

  it('offers Personal when free time is turned on', async () => {
    await renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'Free time' }));
    expect(await screen.findByText(/finds a time for an event too/)).toBeTruthy();
    // The pop-up hides the sheet behind it from a reader, so the switch is read once it closes.
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    const freeTime = await screen.findByRole('switch', { name: 'Free time' });
    expect(freeTime.getAttribute('aria-checked')).toBe('false');
  });

  it('opens the radar as before while the paywall is switched off', async () => {
    delete process.env.EXPO_PUBLIC_PAYWALL;
    await renderBoard();
    fireEvent.click(screen.getByRole('button', { name: /^Radar/ }));
    expect(screen.queryByText('The radar is Personal')).toBeNull();
  });
});
