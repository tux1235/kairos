/**
 * The connected calendar accounts, as Settings holds them (#165, FR-2).
 *
 * **One provider for the Settings stack**, so the index's reading and the Accounts screen are
 * the same list: an account connected or failed on one is what the other says, without either
 * asking the server twice.
 *
 * **Connecting goes out through the browser and comes back to a refetch.** The server finishes the
 * OAuth round trip itself, then sends the browser to the deep link we asked it for (#212), which
 * is what closes the in-app browser; whatever it comes back with, the list is read again and
 * compared. An account that is newly active is said.
 *
 * **A back-out and a refusal are not the same thing.** The callback's `?status=failed` is the
 * provider or the server saying it did not work, and that is stated (NFR-9). Coming back with no
 * status at all is someone closing the browser, which is a decision, not a failure, and says
 * nothing — the same rule sign-in keeps (`auth/session.tsx`).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { accountName, type AccountListItem } from '@kairos/ui';
import { useAuth } from './auth/session';
import { useCalendarStore } from './calendar-store';
import {
  disconnectConnection,
  listConnections,
  shownConnections,
  startGoogleConnection,
  syncConnection,
  type AccountConnection,
} from './connections';
import { useNotices } from './notices';

/**
 * `signed-out` and `unavailable` are the account's; `unconfigured` is a build with no API;
 * `unreachable` is a list that could not be read, and is retryable.
 */
export type AccountsState =
  'unavailable' | 'signed-out' | 'unconfigured' | 'loading' | 'unreachable' | 'ready';

export interface AccountsStore {
  state: AccountsState;
  accounts: AccountListItem[];
  /** An account id, `'connect'`, or null: what is running, so it is not pressed twice. */
  busy: string | null;
  /** The last action that did not work, in words meant for a person. Cleared by the next one. */
  failure: string | null;
  refresh: () => Promise<void>;
  connectGoogle: () => Promise<void>;
  sync: (id: string) => Promise<void>;
  disconnect: (id: string) => Promise<void>;
}

const AccountsContext = createContext<AccountsStore | null>(null);

/**
 * What the callback put on the deep link it sent the browser back to (#212) — `connected`,
 * `failed`, or nothing at all when the person closed the browser themselves.
 *
 * Read with a regex rather than `URL`: React Native's own `URL` does not parse a custom scheme's
 * query, and this is one parameter on a link Kairos asked for itself.
 */
function returnedStatus(result: { type: string; url?: string }): string | null {
  if (result.type !== 'success' || result.url === undefined) return null;
  return /[?&]status=([^&#]+)/.exec(result.url)?.[1] ?? null;
}

export function AccountsProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const store = useCalendarStore();
  const notices = useNotices();
  const [connections, setConnections] = useState<AccountConnection[]>([]);
  const [listed, setListed] = useState<'loading' | 'unconfigured' | 'unreachable' | 'ready'>(
    'loading',
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const token = useCallback(async (): Promise<string | null> => {
    const session = await auth.client?.auth.getSession();
    return session?.data.session?.access_token ?? null;
  }, [auth.client]);

  /** Reads the list and returns it, so an action can compare before and after. */
  const read = useCallback(async (): Promise<AccountConnection[] | null> => {
    const bearer = await token();
    if (bearer === null) return null;
    const result = await listConnections(bearer);
    if (result.ok) {
      setConnections(result.connections);
      setListed('ready');
      return result.connections;
    }
    setListed(result.reason === 'unconfigured' ? 'unconfigured' : 'unreachable');
    return null;
  }, [token]);

  const refresh = useCallback(async () => {
    setFailure(null);
    await read();
  }, [read]);

  useEffect(() => {
    if (auth.status !== 'signed-in') {
      setConnections([]);
      setListed('loading');
      return;
    }
    void read();
  }, [auth.status, auth.userId, read]);

  const connectGoogle = useCallback(async () => {
    const bearer = await token();
    if (bearer === null) return;
    setFailure(null);
    setBusy('connect');
    try {
      const activeBefore = new Set(
        connections.filter((it) => it.status === 'active').map((it) => it.id),
      );
      const returnTo = Linking.createURL('/settings/accounts');
      const started = await startGoogleConnection(bearer, returnTo);
      if (!started.ok) {
        setFailure(
          started.reason === 'rejected'
            ? 'This copy of Kairos can’t finish signing in to Google. The server doesn’t recognise it.'
            : 'Google can’t be reached from Kairos right now. Try again in a moment.',
        );
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(started.url, returnTo);
      const after = await read();
      const connected = after?.some(
        (it) => it.provider === 'google' && it.status === 'active' && !activeBefore.has(it.id),
      );
      if (connected) notices.say('Google connected. Its calendars will appear shortly.');
      else if (returnedStatus(result) === 'failed') {
        setFailure('Google didn’t finish connecting. Try again in a moment.');
      }
    } finally {
      setBusy(null);
    }
  }, [connections, notices, read, token]);

  const act = useCallback(
    async (id: string, run: (bearer: string) => Promise<boolean>, refused: string) => {
      const bearer = await token();
      if (bearer === null) return;
      setFailure(null);
      setBusy(id);
      try {
        if (!(await run(bearer))) setFailure(refused);
        await read();
      } finally {
        setBusy(null);
      }
    },
    [read, token],
  );

  /** What a failure sentence calls the account: its address, or its provider when it has none. */
  const nameOf = useCallback(
    (id: string) => {
      const connection = connections.find((it) => it.id === id);
      return accountName({
        provider: connection?.provider ?? 'google',
        email: connection?.account_email ?? null,
      });
    },
    [connections],
  );

  const sync = useCallback(
    (id: string) =>
      act(
        id,
        (bearer) => syncConnection(bearer, id),
        `${nameOf(id)} didn’t sync. Try again in a moment.`,
      ),
    [act, nameOf],
  );

  const disconnect = useCallback(
    (id: string) =>
      act(
        id,
        (bearer) => disconnectConnection(bearer, id),
        `${nameOf(id)} couldn’t be disconnected. Try again in a moment.`,
      ),
    [act, nameOf],
  );

  const accounts = useMemo<AccountListItem[]>(
    () =>
      shownConnections(connections).map((connection) => ({
        id: connection.id,
        provider: connection.provider,
        status: connection.status as AccountListItem['status'],
        // `null` for a row written before `0008`, and for a provider that has no address of its
        // own to give (#158). The list says what it can either way.
        email: connection.account_email ?? null,
        calendars: store.calendars
          .filter((calendar) => calendar.connectionId === connection.id)
          .map((calendar) => calendar.name),
      })),
    [connections, store.calendars],
  );

  const state: AccountsState =
    auth.status === 'unavailable'
      ? 'unavailable'
      : auth.status === 'signed-out'
        ? 'signed-out'
        : auth.status === 'loading'
          ? 'loading'
          : listed;

  const value = useMemo<AccountsStore>(
    () => ({ state, accounts, busy, failure, refresh, connectGoogle, sync, disconnect }),
    [state, accounts, busy, failure, refresh, connectGoogle, sync, disconnect],
  );

  return <AccountsContext.Provider value={value}>{children}</AccountsContext.Provider>;
}

export function useAccounts(): AccountsStore {
  const store = useContext(AccountsContext);
  if (store === null) throw new Error('useAccounts needs an AccountsProvider');
  return store;
}
