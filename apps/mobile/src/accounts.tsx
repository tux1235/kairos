/**
 * The connected calendar accounts, as Settings holds them (#165, FR-2).
 *
 * **One provider for the Settings stack**, so the index's reading and the Accounts screen are
 * the same list: an account connected or failed on one is what the other says, without either
 * asking the server twice.
 *
 * **Connecting Google or Outlook goes out through the browser and comes back to a refetch.** The
 * server finishes the
 * OAuth round trip itself, then sends the browser to the deep link we asked it for (#212), which
 * is what closes the in-app browser; whatever it comes back with, the list is read again and
 * compared. An account that is newly active is said.
 *
 * **A back-out and a refusal are not the same thing.** The callback's `?status=failed` is the
 * provider or the server saying it did not work, and that is stated (NFR-9). Coming back with no
 * status at all is someone closing the browser, which is a decision, not a failure, and says
 * nothing — the same rule sign-in keeps (`auth/session.tsx`).
 *
 * **iCloud has no browser round trip** (#158): an Apple ID and an app-specific password go to the
 * server once, from a sheet, and the answer comes straight back to that sheet.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { accountName, PROVIDER_NAME, type AccountListItem } from '@kairos/ui';
import { useAuth } from './auth/session';
import { useCalendarStore } from './calendar-store';
import {
  connectCalDav,
  disconnectConnection,
  listConnections,
  shownConnections,
  startConnection,
  syncConnection,
  type AccountConnection,
  type OAuthProvider,
  type ActionResult,
  type FailureCause,
} from './connections';
import { useNotices } from './notices';
import {
  removedAtProvider,
  removedAtProviderNotice,
  type MirroredCalendar,
} from './provider-calendars-gone';

/** A failed action, and what the list said about the account straight afterwards (#251). */
interface Outcome {
  cause: FailureCause;
  detail: string | null;
  /** The verdict the server wrote on the connection itself as the action failed (#209). */
  status: AccountConnection['status'] | null;
}

/**
 * What a failed `Sync now` says (#251).
 *
 * "Try again in a moment" used to be the only sentence there was. On a device it was advice that
 * pointed away from the fix: the sync failed on the account's stored credentials, so every retry
 * failed the same way, and reconnecting cleared it at once. A blip and a refusal are not the same
 * failure and do not have the same way out, so they no longer get the same sentence.
 *
 * **The server's `detail` never reaches the screen.** It is `err.message` from whatever threw —
 * a library's words, not Kairos's. What it carries here is its *presence*: a server that
 * explained itself is not a server that timed out, and that alone is enough to stop promising a
 * retry will help.
 *
 * **Credentials are the one cause the server names outright** — on the failure itself
 * (`code: reauth_required`, #257) and on the connection it re-reads as (#209). Either is enough.
 * The sentence does not say the provider signed the account out: a key that no longer decrypts
 * the tokens is the same failure with the same way out, and the provider had no part in it.
 */
function syncFailure(
  name: string,
  provider: AccountListItem['provider'],
  { cause, detail, status }: Outcome,
): string {
  if (cause === 'reauth' || status === 'reauth_required') {
    return `Kairos can’t sign in to ${name} any more. Reconnect it to start syncing again.`;
  }
  if (cause === 'gone') return `Kairos no longer has ${name}. Connect the account again.`;
  if (cause === 'not-configured') {
    return `This copy of Kairos can’t sync with ${PROVIDER_NAME[provider]}. Nothing on your side will fix it.`;
  }
  if (cause === 'refused' && detail !== null) {
    return `${name} didn’t sync. If it happens again, reconnect the account.`;
  }
  // A refusal the server did not explain is indistinguishable from a blip, and a blip is what
  // "try again" is right about. Keeping this sentence for it is the point, not an oversight.
  return `${name} didn’t sync. Try again in a moment.`;
}

/**
 * What a failed `Disconnect` says (#251).
 *
 * Only one of its failures has a way out that isn't waiting: a `404` means Kairos has no such
 * connection to revoke, and no amount of retrying makes one. Everything else it can fail on is a
 * database that was briefly unavailable, which is exactly what "try again" is for.
 */
function disconnectFailure(name: string, { cause }: Outcome): string {
  if (cause === 'gone') return `Kairos has no record of ${name} to disconnect.`;
  return `${name} couldn’t be disconnected. Try again in a moment.`;
}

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
  /** Google or Outlook, through the provider's own sign-in page. Reconnecting is the same. */
  connect: (provider: OAuthProvider) => Promise<void>;
  /**
   * iCloud, with an Apple ID and an app-specific password (#158). `null` once it is connected,
   * otherwise what went wrong — for the sheet the fields are in, not for the screen behind it.
   */
  connectICloud: (appleId: string, password: string) => Promise<string | null>;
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
  return returnedParam(result, 'status');
}

/** Why the callback refused, when it says: `plan_limit_connected_accounts` (#712, #817). */
function returnedCode(result: { type: string; url?: string }): string | null {
  return returnedParam(result, 'code');
}

function returnedParam(result: { type: string; url?: string }, name: string): string | null {
  if (result.type !== 'success' || result.url === undefined) return null;
  return new RegExp(`[?&]${name}=([^&#]+)`).exec(result.url)?.[1] ?? null;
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

  /**
   * The bearer for a request, or `null` when there is nobody to make one for.
   *
   * **A failed read is a `null`, not a rejection.** `getSession` goes to the device's own storage,
   * and every caller here starts it from an effect or a press handler that cannot await it — so a
   * rejection has nowhere to go and escapes the process, which is #244's defect exactly. It
   * mattered less while this provider lived in the Settings stack; since #250 it is above the
   * board, so the failure would reach every screen there is. No token means no request, which is
   * the same answer a signed-out device gives and the one every caller already handles.
   */
  const token = useCallback(async (): Promise<string | null> => {
    try {
      const session = await auth.client?.auth.getSession();
      return session?.data.session?.access_token ?? null;
    } catch {
      return null;
    }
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

  /**
   * The mirrored calendars as last replicated, or `null` while there is no account's calendar to
   * compare against — signed out, or holding one after signing out (#106).
   */
  const mirrored = useRef<MirroredCalendar[] | null>(null);

  // #275: a mirrored calendar that stops replicating went at the provider or was disconnected. The
  // list is read again to tell which, because the one held here can be minutes old and a
  // disconnect from another phone is not in it (`provider-calendars-gone.ts`).
  useEffect(() => {
    const replicated =
      auth.status === 'signed-in' && (store.source === 'synced' || store.source === 'waiting');
    const now = store.calendars.flatMap((it) =>
      it.connectionId === undefined
        ? []
        : [{ id: it.id, name: it.name, connectionId: it.connectionId }],
    );
    const before = mirrored.current;
    mirrored.current = replicated ? now : null;
    if (before === null || !replicated) return;
    const kept = new Set(now.map((it) => it.id));
    if (before.every((it) => kept.has(it.id))) return;
    void read().then((after) => {
      if (after === null) return;
      const removed = removedAtProvider(before, now, after);
      if (removed.length > 0) notices.say(removedAtProviderNotice(removed, after));
    });
  }, [auth.status, store.calendars, store.source, read, notices]);

  const connect = useCallback(
    async (provider: OAuthProvider) => {
      const bearer = await token();
      if (bearer === null) return;
      const name = PROVIDER_NAME[provider];
      setFailure(null);
      setBusy('connect');
      try {
        const activeBefore = new Set(
          connections.filter((it) => it.status === 'active').map((it) => it.id),
        );
        const returnTo = Linking.createURL('/settings/accounts');
        const started = await startConnection(bearer, provider, returnTo);
        if (!started.ok) {
          setFailure(
            started.reason === 'rejected'
              ? `This copy of Kairos can’t finish signing in to ${name}. The server doesn’t recognise it.`
              : started.reason === 'not-configured'
                ? `This copy of Kairos can’t connect ${name}. Nothing on your side will fix it.`
                : `${name} can’t be reached from Kairos right now. Try again in a moment.`,
          );
          return;
        }
        const result = await WebBrowser.openAuthSessionAsync(started.url, returnTo);
        const after = await read();
        const connected = after?.some(
          (it) => it.provider === provider && it.status === 'active' && !activeBefore.has(it.id),
        );
        if (connected) notices.say(`${name} connected. Its calendars will appear shortly.`);
        else if (returnedStatus(result) === 'failed') {
          // The plan's refusal says so: a retry meets the same limit (#817). No count, since an
          // account kept past a downgrade makes "you have N" and the limit differ.
          setFailure(
            returnedCode(result) === 'plan_limit_connected_accounts'
              ? `${name} wasn’t connected. Your plan has no room for another calendar account.`
              : `${name} didn’t finish connecting. Try again in a moment.`,
          );
        }
      } finally {
        setBusy(null);
      }
    },
    [connections, notices, read, token],
  );

  const connectICloud = useCallback(
    async (appleId: string, password: string): Promise<string | null> => {
      const bearer = await token();
      if (bearer === null) return 'Sign in to Kairos first.';
      setFailure(null);
      setBusy('connect');
      try {
        const result = await connectCalDav(bearer, appleId, password);
        if (result.ok) {
          await read();
          notices.say('iCloud connected. Its calendars will appear shortly.');
          return null;
        }
        // A refused password is by far the likeliest failure: most people give their Apple ID's
        // own password the first time, and iCloud refuses that from an app.
        if (result.cause === 'reauth') {
          return 'iCloud didn’t accept that Apple ID and password. Check it’s an app-specific password, not your Apple ID’s own.';
        }
        if (result.cause === 'not-configured') {
          return 'This copy of Kairos can’t connect iCloud. Nothing on your side will fix it.';
        }
        return 'iCloud can’t be reached from Kairos right now. Try again in a moment.';
      } finally {
        setBusy(null);
      }
    },
    [notices, read, token],
  );

  const act = useCallback(
    async (
      id: string,
      run: (bearer: string) => Promise<ActionResult>,
      say: (outcome: Outcome) => string,
    ) => {
      const bearer = await token();
      if (bearer === null) return;
      setFailure(null);
      setBusy(id);
      try {
        const result = await run(bearer);
        // Read before saying anything: a failed sync makes the server write its own verdict on
        // the connection (#209), and that verdict is the one cause it names outright (#251).
        const after = await read();
        if (!result.ok) {
          setFailure(
            say({
              cause: result.cause,
              detail: result.detail,
              status: (after ?? connections).find((it) => it.id === id)?.status ?? null,
            }),
          );
        }
      } finally {
        setBusy(null);
      }
    },
    [connections, read, token],
  );

  /** Which provider an account is on — Google for one the list no longer has. */
  const providerOf = useCallback(
    (id: string) => connections.find((it) => it.id === id)?.provider ?? 'google',
    [connections],
  );

  /** What a failure sentence calls the account: its address, or its provider when it has none. */
  const nameOf = useCallback(
    (id: string) =>
      accountName({
        provider: providerOf(id),
        email: connections.find((it) => it.id === id)?.account_email ?? null,
      }),
    [connections, providerOf],
  );

  const sync = useCallback(
    (id: string) =>
      act(
        id,
        (bearer) => syncConnection(bearer, id),
        (outcome) => syncFailure(nameOf(id), providerOf(id), outcome),
      ),
    [act, nameOf, providerOf],
  );

  const disconnect = useCallback(
    (id: string) =>
      act(
        id,
        (bearer) => disconnectConnection(bearer, id),
        (outcome) => disconnectFailure(nameOf(id), outcome),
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
    () => ({
      state,
      accounts,
      busy,
      failure,
      refresh,
      connect,
      connectICloud,
      sync,
      disconnect,
    }),
    [state, accounts, busy, failure, refresh, connect, connectICloud, sync, disconnect],
  );

  return <AccountsContext.Provider value={value}>{children}</AccountsContext.Provider>;
}

export function useAccounts(): AccountsStore {
  const store = useContext(AccountsContext);
  if (store === null) throw new Error('useAccounts needs an AccountsProvider');
  return store;
}
