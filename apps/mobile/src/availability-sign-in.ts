/**
 * Signing in on the link page (#525, D-2), only to share one's calendar with the job behind it.
 *
 * **Not through `AuthProvider`.** The link page stands outside the tab shell (ADR-021), and the
 * provider is built for the app: a magic link lands on Settings › Account, and Google comes back
 * through a popup at `auth/callback`, a route inside the shell. Here a sign-in has one job, which
 * is to come back to **this link**. Google redirects the whole page to the link itself, and the
 * `?code=` it brings back is exchanged by `finishSignIn`, with the verifier supabase-js left in
 * this browser's storage. Email is the mailed code, redeemed in place (`verifyCodeHere`). It is
 * the same client and the same PKCE flow as the app's.
 *
 * Supabase allows the redirect because the `web` domain's `/availability/*` is on its list
 * (owner, 2026-10-07). Apple on the web needs a Services ID and is not offered (#525).
 */
import { Platform } from 'react-native';
import { authCodeFromUrl, authErrorFromUrl } from './auth/callback';
import { supabaseClient } from './auth/supabase';

export interface LinkSession {
  /** The bearer for `…/free-busy`. */
  accessToken: string;
  /** Who is signed in, to say so. */
  email: string | null;
}

/** Whether this page can sign anyone in: the web target, with a Supabase project to sign in to. */
export function canSignIn(): boolean {
  return Platform.OS === 'web' && supabaseClient() !== null;
}

/** The link itself, without the query a sign-in came back with. */
function hereUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

export type FinishResult =
  /** Nothing came back: the page was opened, not returned to. */
  { kind: 'none' } | { kind: 'signed-in' } | { kind: 'refused'; message: string };

/**
 * Spend the code a sign-in came back with, once, and take it out of the address bar, so a reload
 * or a shared screenshot carries no code.
 */
export async function finishSignIn(): Promise<FinishResult> {
  const client = supabaseClient();
  if (client === null || typeof window === 'undefined') return { kind: 'none' };
  const url = window.location.href;
  const code = authCodeFromUrl(url);
  const refused = authErrorFromUrl(url);
  if (code === null && refused === null) return { kind: 'none' };
  window.history.replaceState(null, '', hereUrl());
  if (code === null) return { kind: 'refused', message: refused! };
  const { error } = await client.auth.exchangeCodeForSession(code);
  return error === null ? { kind: 'signed-in' } : { kind: 'refused', message: error.message };
}

export async function linkSession(): Promise<LinkSession | null> {
  const client = supabaseClient();
  if (client === null) return null;
  try {
    const session = (await client.auth.getSession()).data.session;
    return session === null
      ? null
      : { accessToken: session.access_token, email: session.user.email ?? null };
  } catch {
    return null;
  }
}

/** Leaves for Google, and comes back to this link. Resolves only when it couldn't leave. */
export async function signInWithGoogleHere(): Promise<string | null> {
  const client = supabaseClient();
  if (client === null) return 'Signing in isn’t available here.';
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: hereUrl(), queryParams: { prompt: 'select_account' } },
  });
  return error === null ? null : error.message;
}

/**
 * Mails a sign-in code, whose mail also carries a link back to this page. Only to an account that
 * exists: this path is for people who use Kairos. `null` once it is on its way.
 */
export async function emailSignInHere(email: string): Promise<string | null> {
  const client = supabaseClient();
  if (client === null) return 'Signing in isn’t available here.';
  const { error } = await client.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: hereUrl(), shouldCreateUser: false },
  });
  return error === null ? null : error.message;
}

/** Redeems the mailed code here, with no redirect, so it works in any browser. */
export async function verifyCodeHere(email: string, code: string): Promise<string | null> {
  const client = supabaseClient();
  if (client === null) return 'Signing in isn’t available here.';
  const { error } = await client.auth.verifyOtp({
    email: email.trim(),
    token: code.replace(/\s+/g, ''),
    type: 'email',
  });
  return error === null ? null : error.message;
}

/** A session the API refused (401): this browser forgets it, so the page asks again. */
export async function forgetSession(): Promise<void> {
  try {
    await supabaseClient()?.auth.signOut({ scope: 'local' });
  } catch {
    // Nothing to forget is what was asked for.
  }
}
