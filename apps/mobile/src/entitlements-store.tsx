/**
 * The caller's entitlements, held once for the whole app (#717, ADR-034).
 *
 * Signed in, the kept answer is shown at once and the server asked again; the fresh answer
 * replaces it and is kept for the next launch offline. Signing out forgets it. While the paywall
 * is switched off (`paywallOn`) nothing is asked: nothing would be locked or listed anyway.
 *
 * **It gates nothing**, like `RemindersProvider`: a board waiting on a plan would be a calendar
 * held up by a feature the reader may never meet. Until it answers, nothing is known, and nothing
 * known locks nothing (`locks`, `exceeds`).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './auth/session';
import {
  clearCachedEntitlements,
  fetchEntitlements,
  paywallOn,
  readCachedEntitlements,
  writeCachedEntitlements,
  type Entitlements,
} from './entitlements';

export type EntitlementsState =
  /** The paywall is switched off in this build. */
  | 'off'
  | 'signed-out'
  | 'loading'
  /** No API in this build. */
  | 'unconfigured'
  /** The server couldn't be asked, or didn't answer; `entitlements` may still be the kept one. */
  | 'unreachable'
  | 'ready';

export interface EntitlementsStore {
  state: EntitlementsState;
  /** The last answer, fresh or kept, or `null` when nothing is known. */
  entitlements: Entitlements | null;
  refresh: () => Promise<void>;
}

/**
 * Outside the provider nothing is known, which is a correct answer rather than a mistake to
 * throw on: nothing known locks nothing, and screens mounted alone in a test meet no paywall.
 */
const NOTHING_KNOWN: EntitlementsStore = {
  state: 'off',
  entitlements: null,
  refresh: async () => {},
};

const EntitlementsContext = createContext<EntitlementsStore>(NOTHING_KNOWN);

export interface EntitlementsProviderProps {
  children: ReactNode;
  /**
   * An answer to hold instead of asking the server, as `SettingsProvider`'s `initial` is: for a
   * screen test that needs a plan without a signed-in session behind it.
   */
  initial?: Entitlements;
}

export function EntitlementsProvider({ children, initial }: EntitlementsProviderProps) {
  const auth = useAuth();
  const [state, setState] = useState<EntitlementsState>(
    initial !== undefined ? 'ready' : paywallOn() ? 'loading' : 'off',
  );
  const [entitlements, setEntitlements] = useState<Entitlements | null>(initial ?? null);

  const refresh = useCallback(async () => {
    if (initial !== undefined || !paywallOn() || auth.status !== 'signed-in') return;
    let token: string | null = null;
    try {
      token = (await auth.client?.auth.getSession())?.data.session?.access_token ?? null;
    } catch {
      // As `AccountsProvider`'s token: a failed read of the session is nobody to ask for.
    }
    if (token === null) return;
    const result = await fetchEntitlements(token);
    if (result.ok) {
      setEntitlements(result.entitlements);
      setState('ready');
      await writeCachedEntitlements(result.entitlements);
    } else {
      setState(result.reason === 'unconfigured' ? 'unconfigured' : 'unreachable');
    }
  }, [initial, auth.client, auth.status]);

  useEffect(() => {
    if (initial !== undefined || !paywallOn()) return;
    if (auth.status === 'signed-out' || auth.status === 'unavailable') {
      setEntitlements(null);
      setState('signed-out');
      void clearCachedEntitlements();
      return;
    }
    if (auth.status !== 'signed-in') return;
    let current = true;
    setState('loading');
    void readCachedEntitlements().then((kept) => {
      if (current && kept !== null) setEntitlements((fresh) => fresh ?? kept);
    });
    void refresh();
    return () => {
      current = false;
    };
  }, [initial, auth.status, auth.userId, refresh]);

  const value = useMemo(() => ({ state, entitlements, refresh }), [state, entitlements, refresh]);
  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
}

export function useEntitlements(): EntitlementsStore {
  return useContext(EntitlementsContext);
}
