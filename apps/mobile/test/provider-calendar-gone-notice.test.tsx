// @vitest-environment jsdom
/**
 * The notice that a calendar went at its provider (#275), wired through `AccountsProvider`.
 *
 * **The calendar store is stood in for**, because the rows that vanish are PowerSync's, and what
 * this pins down is only what the phone does when they do: say so for a calendar whose account
 * is still connected, and say nothing for a disconnect — here or from another phone.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import AccountsSettings from '../app/(app)/settings/accounts';
import type { Calendar, CalendarStore } from '../src/calendar-store';
import type * as CalendarStoreModule from '../src/calendar-store';
import type { AccountConnection } from '../src/connections';
import { renderScreen } from './screen';

const fake = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    calendars: [] as Calendar[],
    listeners,
    set(next: Calendar[]) {
      this.calendars = next;
      for (const listener of listeners) listener();
    },
  };
});

vi.mock('../src/calendar-store', async (importOriginal) => {
  const original = await importOriginal<typeof CalendarStoreModule>();
  return {
    ...original,
    useCalendarStore: (): CalendarStore => {
      const calendars = useSyncExternalStore(
        (listener) => {
          fake.listeners.add(listener);
          return () => fake.listeners.delete(listener);
        },
        () => fake.calendars,
      );
      return { ...original.useCalendarStore(), source: 'synced', calendars } as CalendarStore;
    },
  };
});

const API_URL = 'http://api.test';
const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };
const GOOGLE: AccountConnection = {
  id: 'a1',
  provider: 'google',
  status: 'active',
  account_email: 'maya@gmail.com',
  created_at: '2026-09-18T10:00:00Z',
};
const mirrored = (id: string, name: string): Calendar => ({
  id,
  name,
  colour: '#1A4FD6',
  visible: true,
  writable: true,
  connectionId: 'a1',
});
const WORK = mirrored('c1', 'Work');
const FAMILY = mirrored('c2', 'Family');

let connections: AccountConnection[] = [];

function fakeSupabase(): SupabaseClient {
  const session = { access_token: 'token-1', refresh_token: 'r', expires_at: 1, user: USER };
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

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  connections = [GOOGLE];
  fake.calendars = [WORK, FAMILY];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(input);
      if (url.pathname === '/v1/connections') return Response.json({ data: connections });
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

async function render() {
  renderScreen(
    <AccountsSettings />,
    390,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    fakeSupabase(),
  );
  await act(async () => {});
}

describe('a calendar removed at its provider (#275)', () => {
  it('says which calendar went, and why, while its account is still connected', async () => {
    await render();

    await act(async () => fake.set([FAMILY]));

    expect(
      screen.getByText(
        'Work is no longer in your Google account, so Kairos removed it and its events.',
      ),
    ).toBeTruthy();
  });

  it('says nothing when the calendars went because the account was disconnected', async () => {
    await render();

    // Another phone disconnected it: the list this one holds still says active, and only a
    // fresh read knows better.
    connections = [{ ...GOOGLE, status: 'revoked' }];
    await act(async () => fake.set([]));

    expect(screen.queryByText(/no longer in your Google account/)).toBeNull();
  });

  it('says nothing when a calendar arrives', async () => {
    fake.calendars = [WORK];
    await render();

    await act(async () => fake.set([WORK, FAMILY]));

    expect(screen.queryByText(/no longer in your/)).toBeNull();
  });
});
