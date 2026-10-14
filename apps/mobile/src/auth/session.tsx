/**
 * The signed-in session (#73, FR-1), and the only thing in this app that has one.
 *
 * **It gates nothing.** Kairos is a local calendar that can also sync, not an app you must log
 * in to use — FR-1 names anonymous local-only mode as a supported way to run it — so this
 * provider sits above the shell, publishes a status, and lets every screen carry on drawing
 * whatever it drew before. That is also why it is a context rather than a hook each screen
 * calls: the Settings screen shows the account, `api.ts` needs the token and
 * `sync/connector.ts` needs the same one, and three independent reads would be three sessions
 * refreshing on three schedules.
 *
 * **Four statuses, and `unavailable` is not a failure.** A build with no Supabase project
 * configured (`supabase.ts`) can still run the calendar; it simply has nowhere to sign in to,
 * and saying so is more honest than a sign-in button that cannot work.
 *
 * `home_tz` is not read here either, but it is now read *from* here: this provider fetches the
 * profile that carries it — `/v1/me` is the call that proves the token is attached — and
 * `HomeTimeZoneProvider`, mounted directly inside, takes the zone off it. One session, one
 * request, which is the whole reason both are contexts.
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
import { AppState } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import * as AppleAuthentication from 'expo-apple-authentication';
import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { deviceTimeZone } from '../device-time-zone';
import { authCodeFromUrl, authErrorFromUrl, isAuthPopup, redirectUrl } from './callback';
import { fetchProfile, type UserProfile } from './api';
import { forgetPushToken, registerPushToken } from './push-tokens';
import { checkEmailAddress } from './email-address';
import { supabaseClient } from './supabase';

export type AuthStatus = 'unavailable' | 'loading' | 'signed-out' | 'signed-in';

/**
 * The result of asking to sign in. `error: null` is the person backing out of the browser —
 * a decision, not a failure, and nothing should be said about it on screen.
 */
export type AuthAttempt = { ok: true } | { ok: false; error: string | null };

export interface AuthStore {
  status: AuthStatus;
  /**
   * The client this session lives on — `null` in a build with no Supabase project.
   *
   * Published because the sync connector authenticates as *this* session and uploads through it
   * (`sync/connector.ts`), and reaching for `supabaseClient()` there instead would be a second
   * read of the module singleton that a test's injected client could not stand in for. It is the
   * same object every consumer already shares, not a new one.
   */
  client: SupabaseClient | null;
  /** The signed-in account's address, from the session itself rather than from the server. */
  email: string | null;
  /**
   * The signed-in account's id, from the session rather than from `/v1/me`.
   *
   * It is also the id of the account's default calendar (`ensureDefaultCalendar` derives one from
   * the other), which is what lets the synced store write an event in the seconds before that
   * calendar row has replicated down.
   */
  userId: string | null;
  /** `GET /v1/me`, once it answers. Null while signed out, and while the row is still being made. */
  profile: UserProfile | null;
  /**
   * Whether the signed-in account has a password, from `has_password()` (`0004_has_password.sql`).
   * `null` while signed out, before it answers, and on a database that does not have the function
   * yet — Settings reads anything but `true` as `Set password`.
   */
  hasPassword: boolean | null;
  /** Whether a sign-in is in flight — a link being sent, a browser open, a code being exchanged. */
  busy: boolean;
  /** The last failure, in words meant for a person. Cleared by the next attempt. */
  error: string | null;
  /** Sends a magic link. `ok` means the mail was accepted for delivery, not that anyone clicked it. */
  signInWithEmail: (email: string) => Promise<AuthAttempt>;
  /**
   * Redeems the code from that same mail. `ok` means there is a session now.
   *
   * **Its length is a project setting, not a constant** — this one issues 8 digits where
   * Supabase documents 6, so nothing that builds the field to type it into may assume six
   * boxes. See the implementation for the live sign-in that established that.
   *
   * The second way in, and on some mail providers the only working one — see the implementation
   * for why a link is not always enough.
   */
  verifyEmailCode: (email: string, code: string) => Promise<AuthAttempt>;
  /** Opens Google in a browser and comes back. `ok` means there is a session now. */
  signInWithGoogle: () => Promise<AuthAttempt>;
  /**
   * Whether this device offers Sign in with Apple (#163): iOS only, and only with a project to
   * sign in to. A screen draws the way in only while this is `true`.
   */
  appleAvailable: boolean;
  /** Shows Apple's own sheet and comes back. `ok` means there is a session now. */
  signInWithApple: () => Promise<AuthAttempt>;
  /** Email and password (ADR-007). `ok` means there is a session now. */
  signInWithPassword: (email: string, password: string) => Promise<AuthAttempt>;
  /**
   * Makes an account with a password. `ok` means the confirmation mail went out — this project
   * confirms addresses, so there is no session until its code (`verifyEmailCode`) or link is used.
   */
  createAccount: (email: string, password: string) => Promise<AuthAttempt>;
  /**
   * Mails a code for setting a password. The same mail serves a forgotten password and an
   * account made by link or Google that never had one.
   */
  sendPasswordReset: (email: string) => Promise<AuthAttempt>;
  /** Redeems that code and sets `password` on the session it makes. `ok` means both happened. */
  resetPassword: (email: string, code: string, password: string) => Promise<AuthAttempt>;
  /** Sets or changes the signed-in account's password. */
  setPassword: (password: string) => Promise<AuthAttempt>;
  signOut: () => Promise<void>;
}

const UNAVAILABLE =
  'This build has no Supabase project configured, so there is nowhere to sign in.';

/**
 * The shortest password the client will send. **Mirrors the project's own minimum**, which must
 * be set to this in the Supabase dashboard (Auth → Providers → Email): checked here as well so a
 * reset never spends its code on a password the server is about to refuse, since after the code
 * the reader is already signed in and the sheet saying why has closed.
 */
const MIN_PASSWORD_LENGTH = 8;
const TOO_SHORT = `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`;

const FORGOT = '“Forgot or never set a password?”';

/** The two refusals worth rewording: both have a next step the server's sentence does not say. */
function passwordRefusal(failure: { message: string; code?: string }): string {
  if (failure.code === 'invalid_credentials') {
    return `That email and password don’t match. If this account has never had a password, use ${FORGOT}.`;
  }
  if (failure.code === 'email_not_confirmed') {
    return 'This account isn’t confirmed yet. Type the code from the confirmation mail, or create the account again to get a new one.';
  }
  return failure.message;
}

const AuthContext = createContext<AuthStore | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  /** Overrides the app's own client. Only tests pass it, to sign in against a fake project. */
  client?: SupabaseClient | null;
}

/**
 * Create the caller's `app_user` row if it is not already there.
 *
 * `0002_rls_policies.sql` puts this on the client on purpose — its insert policy is
 * `id = auth.uid()`, and the server has no honest `home_tz` to fill in, only the device does
 * (`packages/db/src/user-store.ts` says as much where it explains `/v1/me`'s 404). Ignoring the
 * conflict rather than upserting is the whole point: every later sign-in on every later device
 * must leave a zone the person may since have changed exactly as it is.
 */
async function ensureAccountRow(client: SupabaseClient, user: User): Promise<string | null> {
  if (typeof user.email !== 'string' || user.email === '') {
    return 'That account has no email address, and Kairos needs one to make a profile.';
  }
  const { error } = await client
    .from('app_user')
    .upsert(
      { id: user.id, email: user.email, home_tz: deviceTimeZone() },
      { onConflict: 'id', ignoreDuplicates: true },
    );
  return error === null ? null : error.message;
}

/**
 * Create the account's default calendar if it is not already there.
 *
 * **Nothing else in the system makes this row.** `0001_init.sql` has no default calendar and no
 * trigger that mints one, and `event.calendar_id` is `NOT NULL` referencing it — so a brand-new
 * account has nowhere to put its first event. Doing it here rather than at the first save means
 * the failure surfaces at sign-in, where there is already somewhere to report it, instead of
 * turning the first appointment somebody types into an error.
 *
 * **Keyed by the owner's own id, which makes it idempotent without a read.** A `calendar` id is
 * a uuid and the owner's is one too, so using it is legal, unique per account, and lets the same
 * `ignoreDuplicates` upsert `ensureAccountRow` uses do the work — signing in again, here or on a
 * second device, cannot mint a second default. A calendar the user creates later gets an
 * ordinary `gen_random_uuid()` from Postgres; only this one is derived.
 *
 * Every other column takes its migration default: `source` `local`, `colour` `#3B82F6`,
 * `visible` and `writable` true.
 */
async function ensureDefaultCalendar(client: SupabaseClient, user: User): Promise<string | null> {
  const { error } = await client
    .from('calendar')
    .upsert(
      { id: user.id, owner_id: user.id, name: 'Personal' },
      { onConflict: 'id', ignoreDuplicates: true },
    );
  return error === null ? null : error.message;
}

export function AuthProvider({ children, client = supabaseClient() }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>(client === null ? 'unavailable' : 'loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * The session, from supabase-js and nowhere else.
   *
   * `onAuthStateChange` fires `INITIAL_SESSION` as soon as it is subscribed — with whatever was
   * in secure storage, which is what makes a session survive a force-quit — and then again on
   * every sign-in, sign-out and token refresh. Reading `getSession()` separately as well would
   * be a second source of truth that can answer after the first and overwrite it with an older
   * one.
   */
  useEffect(() => {
    if (client === null) return;
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setStatus(next === null ? 'signed-out' : 'signed-in');
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  /**
   * Refresh the token while the app is in front, and stop while it is not.
   *
   * supabase-js refreshes on a timer, and a phone does not run timers in the background — so
   * left to itself the timer fires late, or on a token that expired hours ago, and the person is
   * signed out for no reason they can see. Tying it to foreground is what React Native's own
   * Supabase guidance asks for, and it is what makes "an expired token refreshes without a
   * re-login" true rather than usually true.
   */
  useEffect(() => {
    if (client === null) return;
    if (AppState.currentState === 'active') void client.auth.startAutoRefresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    });
    return () => subscription.remove();
  }, [client]);

  /**
   * Off the callback route and back to where signing in started (#95).
   *
   * The link opens the app *at* `auth/callback`, which draws nothing — so whoever handles the
   * link owns getting the reader off it, and that is this provider: it is what knows when the
   * code has been spent. Doing it from the screen instead would race the exchange, because a
   * child's effects run before its parent's and the URL would be gone before this ever saw it.
   *
   * **Settings' Account screen, not the board, because the Account row is the confirmation.** A link that worked
   * and one that failed used to look identical from the calendar. Landing on the row that now
   * reads the address says the sign-in worked without inventing a strip for it. A refusal lands
   * there too, with `signIn=refused` so the screen reopens the sheet: the sentence is there, and
   * so are both ways to try again.
   */
  const land = useCallback(
    (refused: boolean) =>
      router.replace(refused ? '/settings/account?signIn=refused' : '/settings/account'),
    [],
  );

  /**
   * The way back in from a magic link.
   *
   * Google comes back through `openAuthSessionAsync` in `signInWithGoogle` instead — that call
   * returns the redirect to its own caller and never opens the app — so this path is the mail
   * one. The codes are single-use: the same link opened twice, or `useURL` re-reporting the URL
   * the app was launched with, would spend a code that has already become a session and answer
   * with an error about a sign-in that in fact worked. Hence the set.
   */
  const handled = useRef(new Set<string>());
  const url = Linking.useURL();
  useEffect(() => {
    if (client === null || url === null || handled.current.has(url)) return;
    handled.current.add(url);

    // In the web target's sign-in popup the code belongs to the window that opened it: both
    // windows share an origin and so a verifier, but only the opener is still on screen to be
    // signed in, and a one-time code spends once. `app/(app)/auth/callback.tsx` hands it back there.
    if (isAuthPopup()) return;

    const refused = authErrorFromUrl(url);
    if (refused !== null) {
      setError(refused);
      land(true);
      return;
    }
    const code = authCodeFromUrl(url);
    if (code === null) return;

    setBusy(true);
    void client.auth
      .exchangeCodeForSession(code)
      .then(
        ({ error: failure }) => failure,
        (failure: Error) => failure,
      )
      .then((failure) => {
        setError(failure === null ? null : failure.message);
        setBusy(false);
        land(failure !== null);
      });
  }, [client, url]);

  /**
   * On a session: make sure the account row exists, then read the profile back through the API.
   *
   * The read is what proves the bearer token is actually attached (`api.ts`), which is why it
   * happens here rather than waiting for the first screen that wants a profile. It runs again
   * when the token refreshes: an insert that does nothing and a read that confirms itself, which
   * is cheaper than the alternative — an effect pinned to the user id, holding a closure over a
   * token that has since expired.
   */
  useEffect(() => {
    if (client === null || session === null) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const failure =
        (await ensureAccountRow(client, session.user)) ??
        (await ensureDefaultCalendar(client, session.user));
      if (cancelled) return;
      if (failure !== null) setError(failure);
      const result = await fetchProfile(session.access_token);
      // A 404 here is not a failure worth saying anything about: it means the row was made a
      // moment ago and PostgREST has not caught up, or that there is no API configured at all.
      if (!cancelled) setProfile(result.ok ? result.profile : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [client, session]);

  /**
   * Whether this account has a password, asked once per account rather than per token refresh.
   *
   * **Only ever raised to `true`, never lowered.** Nothing in Kairos removes a password, and a
   * reset or a Settings save marks it `true` locally the moment it lands — so an answer that set
   * off before that save and arrives after it must not put `Set password` back.
   */
  const userId = session?.user.id ?? null;

  /**
   * This device's push token on the account (#581): registered once per account, so a published
   * schedule it subscribes to can say it changed. Tried again whenever the app comes back to the
   * front, which is where someone who has just allowed notifications lands.
   */
  const accessToken = useRef<string | null>(null);
  accessToken.current = session?.access_token ?? null;
  const pushToken = useRef<string | null>(null);
  useEffect(() => {
    pushToken.current = null;
    if (userId === null) return;
    let cancelled = false;
    const register = () => {
      const token = accessToken.current;
      if (pushToken.current !== null || token === null) return;
      void registerPushToken(token).then((registered) => {
        if (!cancelled && registered !== null) pushToken.current = registered;
      });
    };
    register();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') register();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [userId]);
  useEffect(() => {
    setHasPassword(null);
    if (client === null || userId === null) return;
    let cancelled = false;
    void readHasPassword(client).then((answer) => {
      if (!cancelled && answer !== null) setHasPassword((known) => known === true || answer);
    });
    return () => {
      cancelled = true;
    };
  }, [client, userId]);

  const signInWithEmail = useCallback(
    async (address: string): Promise<AuthAttempt> => {
      if (client === null) return { ok: false, error: UNAVAILABLE };
      setError(null);
      setBusy(true);
      try {
        // Before the mail, not after: a link sent to `gmial.com` would otherwise be reported as
        // on its way, and the reader would wait for a mail that has nowhere to arrive.
        const refused = await checkEmailAddress(address);
        if (refused !== null) {
          setError(refused);
          return { ok: false, error: refused };
        }
        const { error: failure } = await client.auth.signInWithOtp({
          email: address,
          options: { emailRedirectTo: redirectUrl() },
        });
        if (failure === null) return { ok: true };
        setError(failure.message);
        return { ok: false, error: failure.message };
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  /**
   * Sign in with the code out of the magic-link mail rather than the link itself.
   *
   * **A link is not always enough, and that is not a theory.** On 2026-09-10 a live magic link
   * came back `otp_expired` minutes after it was sent: Gmail's scanner follows URLs in mail and
   * spends the single-use token before a human touches it. A code sitting in the body cannot be
   * burned that way, because nothing follows it. `{{ .Token }}` in the Magic Link email template
   * is what puts it there (#80) — without that dashboard edit the mail carries only a link and
   * there is nothing for this to redeem.
   *
   * `verifyOtp` returns a session directly and needs no PKCE verifier, so this sits alongside
   * `exchangeCodeForSession` rather than replacing it: the link still works wherever the mail is
   * not scanned, and `onAuthStateChange` is what notices either of them landing.
   *
   * Both arguments are trimmed and the code is stripped of the spaces a grouped field invites —
   * `1234 5678` is what people type and is not what the server will accept.
   *
   * **The code's length is a project setting, not a constant, and this project is not on the
   * default.** A live sign-in on 2026-09-11 returned an **8**-digit code, where Supabase's own
   * documentation says six. Nothing here assumes a length and nothing should: whatever builds the
   * field to type it into must not be a fixed row of six boxes (#80), or it will be unable to
   * accept the codes this project actually issues.
   */
  const verifyEmailCode = useCallback(
    async (address: string, code: string): Promise<AuthAttempt> => {
      if (client === null) return { ok: false, error: UNAVAILABLE };
      setError(null);
      setBusy(true);
      try {
        const { error: failure } = await client.auth.verifyOtp({
          email: address.trim(),
          token: code.replace(/\s+/g, ''),
          type: 'email',
        });
        if (failure === null) return { ok: true };
        setError(failure.message);
        return { ok: false, error: failure.message };
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthAttempt> => {
    if (client === null) return { ok: false, error: UNAVAILABLE };
    setError(null);
    setBusy(true);
    try {
      const redirect = redirectUrl();
      // `skipBrowserRedirect` because the browser is opened here, not by supabase-js: this has to
      // be an auth session the OS can hand back to *this* app when the redirect fires.
      //
      // `prompt: select_account` (#104): the system browser keeps Google's own session across a
      // Kairos sign-out, and without it Google signs straight back into that account, so a second
      // one can never be chosen on this phone. With it, the signed-in account is still one tap.
      const { data, error: failure } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirect,
          skipBrowserRedirect: true,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (failure !== null) {
        setError(failure.message);
        return { ok: false, error: failure.message };
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirect);
      // Dismissed, backed out of, or swallowed by the OS. Nothing went wrong and nothing is said.
      if (result.type !== 'success') return { ok: false, error: null };

      const code = authCodeFromUrl(result.url);
      if (code === null) {
        const refused = authErrorFromUrl(result.url) ?? 'Google did not return a sign-in code.';
        setError(refused);
        return { ok: false, error: refused };
      }

      const { error: exchange } = await client.auth.exchangeCodeForSession(code);
      if (exchange === null) return { ok: true };
      setError(exchange.message);
      return { ok: false, error: exchange.message };
    } finally {
      setBusy(false);
    }
  }, [client]);

  /** Asked once: whether the device has Apple's sheet does not change while the app runs. */
  const [appleAvailable, setAppleAvailable] = useState(false);
  useEffect(() => {
    if (client === null) return;
    let cancelled = false;
    void AppleAuthentication.isAvailableAsync().then(
      (available) => {
        if (!cancelled) setAppleAvailable(available);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  /**
   * Sign in with Apple (#163, FR-1): Apple's own sheet, not a browser, so there is no redirect to
   * catch — it hands back an identity token and Supabase makes the session from that.
   *
   * **The nonce goes to the two of them differently, and that is the point of it.** Apple is given
   * its SHA-256 and signs that into the token; Supabase is given the nonce itself, hashes it, and
   * refuses a token whose claim does not match — so a token lifted from another sign-in cannot be
   * replayed here. Fresh every attempt.
   *
   * Apple returns the address only on an account's first sign-in, and the token carries it every
   * time, which is what Supabase reads — so `ensureAccountRow` gets one either way, a private
   * relay address if the person chose to hide theirs.
   */
  const signInWithApple = useCallback(async (): Promise<AuthAttempt> => {
    if (client === null) return { ok: false, error: UNAVAILABLE };
    setError(null);
    setBusy(true);
    try {
      const nonce = hex(getRandomValues(new Uint8Array(32)));
      const hashed = hex(
        new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(nonce))),
      );

      let token: string | null;
      try {
        const credential = await AppleAuthentication.signInAsync({
          requestedScopes: [
            AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
            AppleAuthentication.AppleAuthenticationScope.EMAIL,
          ],
          nonce: hashed,
        });
        token = credential.identityToken;
      } catch (failure) {
        // Cancelled is a decision, not a failure, and nothing is said — as with Google's browser.
        if ((failure as { code?: string }).code === 'ERR_REQUEST_CANCELED') {
          return { ok: false, error: null };
        }
        const message = (failure as Error).message;
        setError(message);
        return { ok: false, error: message };
      }
      if (token === null) {
        const refused = 'Apple did not return a sign-in token.';
        setError(refused);
        return { ok: false, error: refused };
      }

      const { error: failure } = await client.auth.signInWithIdToken({
        provider: 'apple',
        token,
        nonce,
      });
      if (failure === null) return { ok: true };
      setError(failure.message);
      return { ok: false, error: failure.message };
    } finally {
      setBusy(false);
    }
  }, [client]);

  /**
   * One password attempt: clear the last failure, stand the sheet down, and state whatever
   * `work` refuses with. The five password routes differ only in `work`.
   */
  const attempt = useCallback(
    async (work: (client: SupabaseClient) => Promise<string | null>): Promise<AuthAttempt> => {
      if (client === null) return { ok: false, error: UNAVAILABLE };
      setError(null);
      setBusy(true);
      try {
        const refused = await work(client);
        if (refused === null) return { ok: true };
        setError(refused);
        return { ok: false, error: refused };
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  const signInWithPassword = useCallback(
    (address: string, password: string) =>
      attempt(async (auth) => {
        const { error: failure } = await auth.auth.signInWithPassword({
          email: address.trim(),
          password,
        });
        return failure === null ? null : passwordRefusal(failure);
      }),
    [attempt],
  );

  const createAccount = useCallback(
    (address: string, password: string) =>
      attempt(async (auth) => {
        const email = address.trim();
        if (password.length < MIN_PASSWORD_LENGTH) return TOO_SHORT;
        const refused = await checkEmailAddress(email);
        if (refused !== null) return refused;
        const { data, error: failure } = await auth.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectUrl() },
        });
        if (failure !== null) return failure.message;
        // Supabase answers a sign-up for an address it already has with a user carrying no
        // identities, and sends nothing. Without this the sheet would say a mail is on its way.
        if (data.user?.identities?.length === 0) {
          return `There’s already an account for ${email}. Sign in, or use ${FORGOT} to give it one.`;
        }
        return null;
      }),
    [attempt],
  );

  const sendPasswordReset = useCallback(
    (address: string) =>
      attempt(async (auth) => {
        const email = address.trim();
        const refused = await checkEmailAddress(email);
        if (refused !== null) return refused;
        // The mail carries a link as well as the code. The link lands on the callback and signs
        // in without setting anything, which leaves the Settings Password row as the way on.
        const { error: failure } = await auth.auth.resetPasswordForEmail(email, {
          redirectTo: redirectUrl(),
        });
        return failure === null ? null : failure.message;
      }),
    [attempt],
  );

  const resetPassword = useCallback(
    (address: string, code: string, password: string) =>
      attempt(async (auth) => {
        if (password.length < MIN_PASSWORD_LENGTH) return TOO_SHORT;
        const { error: failure } = await auth.auth.verifyOtp({
          email: address.trim(),
          token: code.replace(/\s+/g, ''),
          type: 'recovery',
        });
        if (failure !== null) return failure.message;
        const { error: update } = await auth.auth.updateUser({ password });
        if (update !== null) return update.message;
        setHasPassword(true);
        return null;
      }),
    [attempt],
  );

  const setPassword = useCallback(
    (password: string) =>
      attempt(async (auth) => {
        if (password.length < MIN_PASSWORD_LENGTH) return TOO_SHORT;
        const { error: failure } = await auth.auth.updateUser({ password });
        if (failure !== null) return failure.message;
        setHasPassword(true);
        return null;
      }),
    [attempt],
  );

  const signOut = useCallback(async () => {
    if (client === null) return;
    setError(null);
    // Before the session goes: the token is removed as the account it was registered under.
    const registered = pushToken.current;
    const token = accessToken.current;
    pushToken.current = null;
    if (registered !== null && token !== null) await forgetPushToken(token, registered);
    // This device's session only (#670): supabase-js's default scope is `global`, which revokes
    // every session of the account, so signing out on one phone signed the other one out too.
    await client.auth.signOut({ scope: 'local' });
  }, [client]);

  const store = useMemo<AuthStore>(
    () => ({
      status,
      client,
      email: session?.user.email ?? null,
      userId,
      profile,
      hasPassword,
      busy,
      error,
      signInWithEmail,
      verifyEmailCode,
      signInWithGoogle,
      appleAvailable,
      signInWithApple,
      signInWithPassword,
      createAccount,
      sendPasswordReset,
      resetPassword,
      setPassword,
      signOut,
    }),
    [
      status,
      client,
      session,
      userId,
      profile,
      hasPassword,
      busy,
      error,
      signInWithEmail,
      verifyEmailCode,
      signInWithGoogle,
      appleAvailable,
      signInWithApple,
      signInWithPassword,
      createAccount,
      sendPasswordReset,
      resetPassword,
      setPassword,
      signOut,
    ],
  );

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}

/**
 * Ask `has_password()`, or `null` if it cannot answer.
 *
 * A database without `0004_has_password.sql` refuses the call (PGRST202), and so does one that is
 * unreachable. Neither is worth a sentence on screen: the row falls back to `Set password`, which
 * is still a control that works, since setting a password replaces any there was.
 */
async function readHasPassword(client: SupabaseClient): Promise<boolean | null> {
  try {
    const { data, error: failure } = await client.rpc('has_password');
    return failure === null && typeof data === 'boolean' ? data : null;
  } catch {
    return null;
  }
}

/** Lower-case hex, the form both Apple's nonce and Supabase's comparison of it expect. */
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The session. Throws outside the provider: there is no sensible signed-out default to invent. */
export function useAuth(): AuthStore {
  const store = useContext(AuthContext);
  if (store === null) throw new Error('useAuth outside AuthProvider');
  return store;
}
