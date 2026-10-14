// @vitest-environment jsdom
/**
 * The signed-in session (#73, FR-1) — every route in and every route out.
 *
 * What is guarded here is the *plumbing*, against a fake Supabase project: that a magic link and
 * a Google redirect both end in a session, that a session found in secure storage on launch is
 * one the app is already signed in with (the relaunch criterion), that a brand-new account gets
 * its `app_user` row made by the client the way `0002_rls_policies.sql` says it must, and that
 * `GET /v1/me` goes out **with the bearer token on it** — the half `services/api` 401s without.
 *
 * The fake is a Supabase client rather than a mocked module because the interesting behaviour is
 * ours, not theirs: which call we make, what we hand it, and what we do with what comes back.
 */
import { createHash } from 'node:crypto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthProvider, useAuth, type AuthStore } from '../src/auth/session';
import { deviceTimeZone } from '../src/device-time-zone';
import AuthCallback from '../app/(app)/auth/callback';
import { linkingState } from './expo-linking';
import { navigation, resetNavigation } from './expo-router';
import { webBrowserState } from './expo-web-browser';
import { AppleAuthenticationScope, CancelledError, appleState } from './expo-apple-authentication';
import { Platform } from 'react-native';
import { notificationState } from './expo-notifications';

const API_URL = 'https://api.kairos.test';
const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };

const PROFILE = {
  id: USER.id,
  email: USER.email,
  display_name: null,
  home_tz: 'Europe/Zagreb',
  tier: 'free' as const,
};

function sessionFor(token: string) {
  return { access_token: token, refresh_token: 'r', expires_at: 1, user: USER };
}

/**
 * A Supabase project that answers, and a record of what it was asked.
 *
 * `onAuthStateChange` reports the current session as soon as it is subscribed, which is what
 * supabase-js's `INITIAL_SESSION` does and what makes a stored session survive a relaunch — so
 * a fake that only fired on later changes would make the relaunch test pass for the wrong reason.
 */
function fakeSupabase(stored: ReturnType<typeof sessionFor> | null = null) {
  let session = stored;
  const listeners = new Set<(event: string, next: typeof session) => void>();
  const calls = {
    otp: [] as { email: string; options?: { emailRedirectTo?: string } }[],
    oauth: [] as {
      provider: string;
      options?: { redirectTo?: string; queryParams?: Record<string, string> };
    }[],
    exchanged: [] as string[],
    idTokens: [] as { provider: string; token: string; nonce?: string }[],
    verified: [] as { email: string; token: string; type: string }[],
    upserts: [] as { table: string; values: Record<string, unknown>; options?: unknown }[],
    signOuts: 0,
    signOutScopes: [] as (string | undefined)[],
    passwordSignIns: [] as { email: string; password: string }[],
    signUps: [] as { email: string; password: string; options?: { emailRedirectTo?: string } }[],
    resets: [] as { email: string; options?: { redirectTo?: string } }[],
    passwordUpdates: [] as string[],
  };
  /** Set by a test to make the next call fail the way the real one would. */
  const failures: {
    otp?: string;
    exchange?: string;
    idToken?: string;
    upsert?: string;
    verify?: string;
    password?: { message: string; code: string };
    update?: string;
  } = {};
  /**
   * An address that already has an account. Supabase does not refuse a sign-up for one: it
   * answers with a user carrying no identities and sends nothing, which is what this imitates.
   */
  const registered = new Set<string>();

  function emit() {
    for (const listener of listeners) listener('CHANGE', session);
  }

  const client = {
    auth: {
      onAuthStateChange(callback: (event: string, next: typeof session) => void) {
        listeners.add(callback);
        callback('INITIAL_SESSION', session);
        return {
          data: { subscription: { unsubscribe: () => listeners.delete(callback) } },
        };
      },
      startAutoRefresh: async () => {},
      stopAutoRefresh: async () => {},
      async signInWithOtp(args: { email: string; options?: { emailRedirectTo?: string } }) {
        calls.otp.push(args);
        return { data: {}, error: failures.otp === undefined ? null : { message: failures.otp } };
      },
      async signInWithOAuth(args: {
        provider: string;
        options?: { redirectTo?: string; queryParams?: Record<string, string> };
      }) {
        calls.oauth.push(args);
        return { data: { url: 'https://accounts.google.test/o/oauth2/auth' }, error: null };
      },
      async exchangeCodeForSession(code: string) {
        calls.exchanged.push(code);
        if (failures.exchange !== undefined) {
          return { data: {}, error: { message: failures.exchange } };
        }
        session = sessionFor(`token-for-${code}`);
        emit();
        return { data: { session }, error: null };
      },
      async signInWithIdToken(args: { provider: string; token: string; nonce?: string }) {
        calls.idTokens.push(args);
        if (failures.idToken !== undefined) {
          return { data: {}, error: { message: failures.idToken } };
        }
        session = sessionFor(`token-for-${args.token}`);
        emit();
        return { data: { session }, error: null };
      },
      async verifyOtp(args: { email: string; token: string; type: string }) {
        calls.verified.push(args);
        if (failures.verify !== undefined) {
          return { data: {}, error: { message: failures.verify } };
        }
        session = sessionFor(`token-for-${args.token}`);
        emit();
        return { data: { session }, error: null };
      },
      async signOut(options?: { scope?: string }) {
        calls.signOuts += 1;
        calls.signOutScopes.push(options?.scope);
        session = null;
        emit();
        return { error: null };
      },
      async signInWithPassword(args: { email: string; password: string }) {
        calls.passwordSignIns.push(args);
        if (failures.password !== undefined) return { data: {}, error: failures.password };
        session = sessionFor('password-token');
        emit();
        return { data: { session }, error: null };
      },
      async signUp(args: {
        email: string;
        password: string;
        options?: { emailRedirectTo?: string };
      }) {
        calls.signUps.push(args);
        const identities = registered.has(args.email) ? [] : [{ provider: 'email' }];
        return { data: { user: { ...USER, identities }, session: null }, error: null };
      },
      async resetPasswordForEmail(email: string, options?: { redirectTo?: string }) {
        calls.resets.push({ email, options });
        return { data: {}, error: null };
      },
      async updateUser(attributes: { password: string }) {
        calls.passwordUpdates.push(attributes.password);
        return {
          data: {},
          error: failures.update === undefined ? null : { message: failures.update },
        };
      },
    },
    from(table: string) {
      return {
        async upsert(values: Record<string, unknown>, options?: unknown) {
          calls.upserts.push({ table, values, options });
          return { error: failures.upsert === undefined ? null : { message: failures.upsert } };
        },
      };
    },
  };

  return { client: client as unknown as SupabaseClient, calls, failures, registered };
}

/** The store as it stands right now — reassigned on every render, so it is never stale. */
let store: AuthStore;

function Probe() {
  store = useAuth();
  return null;
}

async function mount(client: SupabaseClient | null) {
  const result = render(
    <AuthProvider client={client}>
      <Probe />
    </AuthProvider>,
  );
  // The provider's own effects settle in a microtask: the initial session lands, and with it the
  // account row and the profile read.
  await act(async () => {});
  return result;
}

/** Answers `/v1/me` and records the request, standing in for `services/api`. */
function stubApi(status: number, body: unknown = { data: PROFILE }) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  stubApi(200);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

describe('a build with no Supabase project', () => {
  it('runs, and says there is nowhere to sign in', async () => {
    await mount(null);

    expect(store.status).toBe('unavailable');
    expect(store.email).toBeNull();
  });

  it('refuses a sign-in with a sentence rather than throwing', async () => {
    await mount(null);

    const attempt = await store.signInWithEmail('dev@kairos.app');

    expect(attempt).toEqual({ ok: false, error: expect.stringContaining('no Supabase project') });
  });
});

describe('signing in with a magic link', () => {
  it('starts out signed out', async () => {
    await mount(fakeSupabase().client);

    expect(store.status).toBe('signed-out');
  });

  it('sends the link back to this app’s own callback', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => {
      await store.signInWithEmail('dev@kairos.app');
    });

    expect(project.calls.otp).toEqual([
      { email: 'dev@kairos.app', options: { emailRedirectTo: 'kairos://auth/callback' } },
    ]);
    // Sending the mail is not signing in — nobody has opened the link yet.
    expect(store.status).toBe('signed-out');
  });

  it('reports a project that would not send it', async () => {
    const project = fakeSupabase();
    project.failures.otp = 'Email rate limit exceeded';
    await mount(project.client);

    const attempt = await act(async () => store.signInWithEmail('dev@kairos.app'));

    expect(attempt).toEqual({ ok: false, error: 'Email rate limit exceeded' });
    expect(store.error).toBe('Email rate limit exceeded');
  });

  it('turns the opened link into a session', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => {
      linkingState.open('kairos://auth/callback?code=magic-code');
    });
    await act(async () => {});

    expect(project.calls.exchanged).toEqual(['magic-code']);
    expect(store.status).toBe('signed-in');
    expect(store.email).toBe('dev@kairos.app');
  });

  it('spends a code once, however often the link is reported', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => linkingState.open('kairos://auth/callback?code=magic-code'));
    await act(async () => {});
    await act(async () => linkingState.open('kairos://settings'));
    await act(async () => linkingState.open('kairos://auth/callback?code=magic-code'));
    await act(async () => {});

    // Exchanged twice, the second would fail on a spent code and report a sign-in that worked
    // as one that did not.
    expect(project.calls.exchanged).toEqual(['magic-code']);
    expect(store.status).toBe('signed-in');
  });

  it('says what a refused link said, and exchanges nothing', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => {
      linkingState.open(
        'kairos://auth/callback?error=access_denied&error_description=Link+expired',
      );
    });

    expect(store.error).toBe('Link expired');
    expect(project.calls.exchanged).toEqual([]);
    expect(store.status).toBe('signed-out');
  });
});

describe('signing in with Google', () => {
  it('opens the provider against the same callback, and comes back signed in', async () => {
    const project = fakeSupabase();
    webBrowserState.answer = { type: 'success', url: 'kairos://auth/callback?code=google-code' };
    await mount(project.client);

    const attempt = await act(async () => store.signInWithGoogle());
    await act(async () => {});

    expect(project.calls.oauth[0]?.provider).toBe('google');
    expect(project.calls.oauth[0]?.options?.redirectTo).toBe('kairos://auth/callback');
    expect(webBrowserState.opened[0]?.redirect).toBe('kairos://auth/callback');
    expect(project.calls.exchanged).toEqual(['google-code']);
    expect(attempt).toEqual({ ok: true });
    expect(store.status).toBe('signed-in');
  });

  it('asks Google to show its account chooser every time (#104)', async () => {
    // The system browser keeps Google's own session across a Kairos sign-out, and without a
    // prompt Google signs straight back into it, so a second account can never be picked.
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => store.signInWithGoogle());

    expect(project.calls.oauth[0]?.options?.queryParams).toEqual({ prompt: 'select_account' });
  });

  it('says nothing when the browser is closed without signing in', async () => {
    const project = fakeSupabase();
    webBrowserState.answer = { type: 'cancel' };
    await mount(project.client);

    const attempt = await act(async () => store.signInWithGoogle());

    expect(attempt).toEqual({ ok: false, error: null });
    expect(store.error).toBeNull();
    expect(project.calls.exchanged).toEqual([]);
  });
});

/**
 * Sign in with Apple (#163, FR-1), which the App Store requires once Google is offered.
 *
 * Native, not a browser: Apple's own sheet hands back an identity token, and Supabase turns it
 * into a session. The nonce is what stops a token lifted from somewhere else being replayed
 * here — Apple is given its SHA-256 and signs that into the token, Supabase is given the nonce
 * itself and checks the two agree. Swapping them is a sign-in that fails on every real device and
 * passes against any fake that does not look.
 */
describe('signing in with Apple', () => {
  const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

  it('hands Apple the nonce’s hash and Supabase the nonce, and comes back signed in', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    const attempt = await act(async () => store.signInWithApple());

    const nonce = project.calls.idTokens[0]?.nonce ?? '';
    expect(nonce).not.toBe('');
    expect(appleState.requests[0]?.nonce).toBe(sha256(nonce));
    expect(project.calls.idTokens).toEqual([{ provider: 'apple', token: 'apple-id-token', nonce }]);
    expect(attempt).toEqual({ ok: true });
    expect(store.status).toBe('signed-in');
  });

  it('asks for the address, which the account row cannot be made without', async () => {
    await mount(fakeSupabase().client);

    await act(async () => store.signInWithApple());

    expect(appleState.requests[0]?.requestedScopes).toContain(AppleAuthenticationScope.EMAIL);
  });

  it('uses a fresh nonce every time', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => store.signInWithApple());
    await act(async () => store.signOut());
    await act(async () => store.signInWithApple());

    expect(project.calls.idTokens[0]?.nonce).not.toBe(project.calls.idTokens[1]?.nonce);
  });

  it('says nothing when Apple’s sheet is cancelled', async () => {
    const project = fakeSupabase();
    appleState.answer = new CancelledError('The user canceled the authorization attempt');
    await mount(project.client);

    const attempt = await act(async () => store.signInWithApple());

    expect(attempt).toEqual({ ok: false, error: null });
    expect(store.error).toBeNull();
    expect(project.calls.idTokens).toEqual([]);
  });

  it('states a sign-in Apple could not complete', async () => {
    appleState.answer = new Error('The authorization attempt failed for an unknown reason');
    await mount(fakeSupabase().client);

    const attempt = await act(async () => store.signInWithApple());

    expect(attempt).toEqual({
      ok: false,
      error: 'The authorization attempt failed for an unknown reason',
    });
    expect(store.error).toBe('The authorization attempt failed for an unknown reason');
  });

  it('states an answer with no identity token, rather than sending Supabase nothing', async () => {
    const project = fakeSupabase();
    appleState.answer = { user: 'apple-user', identityToken: null, email: null };
    await mount(project.client);

    const attempt = await act(async () => store.signInWithApple());

    expect(attempt).toEqual({ ok: false, error: 'Apple did not return a sign-in token.' });
    expect(project.calls.idTokens).toEqual([]);
  });

  it('states what Supabase refused', async () => {
    const project = fakeSupabase();
    project.failures.idToken = 'Provider apple is not enabled';
    await mount(project.client);

    const attempt = await act(async () => store.signInWithApple());

    expect(attempt).toEqual({ ok: false, error: 'Provider apple is not enabled' });
    expect(store.status).toBe('signed-out');
  });

  it('says whether this device offers it, so no screen draws a way in that cannot work', async () => {
    await mount(fakeSupabase().client);
    await waitFor(() => expect(store.appleAvailable).toBe(true));
  });

  it('is not offered where Apple is not — Android, the web, an old iPhone', async () => {
    appleState.available = false;
    await mount(fakeSupabase().client);

    expect(store.appleAvailable).toBe(false);
  });

  it('is not offered in a build with nowhere to sign in to', async () => {
    await mount(null);

    expect(store.appleAvailable).toBe(false);
  });
});

describe('the code in the magic-link mail', () => {
  it('signs in, so a link a scanner already spent is not the only way through', async () => {
    // Gmail follows URLs in mail and spends the single-use link before a human touches it —
    // observed live on 2026-09-10, and the reason the emailed code exists at all. A code in the
    // body cannot be burned that way because nothing follows it.
    const project = fakeSupabase();
    await mount(project.client);

    const attempt = await act(async () => store.verifyEmailCode('dev@kairos.app', '123456'));

    expect(attempt).toEqual({ ok: true });
    expect(project.calls.verified).toEqual([
      { email: 'dev@kairos.app', token: '123456', type: 'email' },
    ]);
    expect(store.status).toBe('signed-in');
  });

  it('says so when the code is wrong or has expired, in the words the server used', async () => {
    const project = fakeSupabase();
    project.failures.verify = 'Token has expired or is invalid';
    await mount(project.client);

    const attempt = await act(async () => store.verifyEmailCode('dev@kairos.app', '000000'));

    expect(attempt).toEqual({ ok: false, error: 'Token has expired or is invalid' });
    expect(store.error).toBe('Token has expired or is invalid');
    expect(store.status).toBe('signed-out');
  });

  it('ignores the spaces people type into a grouped code field', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    // Eight digits, not six: this project's OTP length is not Supabase's default, proven by a
    // live sign-in on 2026-09-11. Nothing here may assume a length.
    await act(async () => store.verifyEmailCode('  dev@kairos.app ', ' 0849 7996 '));

    expect(project.calls.verified).toEqual([
      { email: 'dev@kairos.app', token: '08497996', type: 'email' },
    ]);
  });

  it('says the same thing as every other route when the build has no project', async () => {
    await mount(null);

    const attempt = await act(async () => store.verifyEmailCode('dev@kairos.app', '123456'));

    expect(attempt.ok).toBe(false);
    expect(attempt).toHaveProperty('error', expect.stringContaining('no Supabase project'));
  });
});

/**
 * Email and password (FR-1 as amended by ADR-007, 2026-09-15).
 *
 * Supabase does the hashing, the rate limiting and the mail; what is ours is which call each
 * press makes, what a refusal is turned into, and two behaviours of the project that are easy to
 * get wrong: a sign-up for an address that already has an account sends nothing and says nothing,
 * and an account made by link or Google has no password until the reset mail gives it one.
 */
describe('signing in with a password', () => {
  it('signs in', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    const attempt = await act(async () => store.signInWithPassword(' dev@kairos.app ', 'hunter22'));

    expect(attempt).toEqual({ ok: true });
    expect(project.calls.passwordSignIns).toEqual([
      { email: 'dev@kairos.app', password: 'hunter22' },
    ]);
    expect(store.status).toBe('signed-in');
  });

  it('points a refused password at the reset, which is also how a link account gets one', async () => {
    const project = fakeSupabase();
    project.failures.password = {
      message: 'Invalid login credentials',
      code: 'invalid_credentials',
    };
    await mount(project.client);

    const attempt = await act(async () => store.signInWithPassword('dev@kairos.app', 'wrong'));

    expect(attempt.ok).toBe(false);
    expect(store.error).toBe(
      'That email and password don’t match. If this account has never had a password, use “Forgot or never set a password?”.',
    );
  });

  it('says what to do about an account whose mail was never confirmed', async () => {
    const project = fakeSupabase();
    project.failures.password = { message: 'Email not confirmed', code: 'email_not_confirmed' };
    await mount(project.client);

    await act(async () => store.signInWithPassword('dev@kairos.app', 'hunter22'));

    expect(store.error).toMatch(/^This account isn’t confirmed yet/);
  });
});

describe('creating an account with a password', () => {
  it('sends the confirmation mail back to this app', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    const attempt = await act(async () => store.createAccount('new@kairos.app', 'hunter22'));

    expect(attempt).toEqual({ ok: true });
    expect(project.calls.signUps).toEqual([
      {
        email: 'new@kairos.app',
        password: 'hunter22',
        options: { emailRedirectTo: 'kairos://auth/callback' },
      },
    ]);
    // Not signed in until the mail's code or link is used: this project confirms addresses.
    expect(store.status).toBe('signed-out');
  });

  it('says an address already has an account, rather than waiting for a mail that never comes', async () => {
    const project = fakeSupabase();
    project.registered.add('dev@kairos.app');
    await mount(project.client);

    const attempt = await act(async () => store.createAccount('dev@kairos.app', 'hunter22'));

    expect(attempt.ok).toBe(false);
    expect(store.error).toBe(
      'There’s already an account for dev@kairos.app. Sign in, or use “Forgot or never set a password?” to give it one.',
    );
  });

  it('refuses a password shorter than eight characters before asking the project', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => store.createAccount('new@kairos.app', 'short'));

    expect(store.error).toBe('Use at least 8 characters for the password.');
    expect(project.calls.signUps).toEqual([]);
  });

  it('checks the address the way a link does', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ Status: 3 })),
    );
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => store.createAccount('new@gmial.con', 'hunter22'));

    expect(store.error).toMatch(/^Nothing at gmial\.con/);
    expect(project.calls.signUps).toEqual([]);
  });
});

describe('setting a password from the reset mail', () => {
  it('sends the mail back to this app', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    const attempt = await act(async () => store.sendPasswordReset('dev@kairos.app'));

    expect(attempt).toEqual({ ok: true });
    expect(project.calls.resets).toEqual([
      { email: 'dev@kairos.app', options: { redirectTo: 'kairos://auth/callback' } },
    ]);
  });

  it('redeems the code, then sets the password on the session it made', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    const attempt = await act(async () =>
      store.resetPassword('dev@kairos.app', '1234 5678', 'hunter22'),
    );

    expect(attempt).toEqual({ ok: true });
    expect(project.calls.verified).toEqual([
      { email: 'dev@kairos.app', token: '12345678', type: 'recovery' },
    ]);
    expect(project.calls.passwordUpdates).toEqual(['hunter22']);
    expect(store.status).toBe('signed-in');
  });

  it('spends no code on a password that would be refused anyway', async () => {
    // Checked first: after the code the reader is signed in, and a sheet that closes on a session
    // would take the refusal away with it.
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => store.resetPassword('dev@kairos.app', '12345678', 'short'));

    expect(store.error).toBe('Use at least 8 characters for the password.');
    expect(project.calls.verified).toEqual([]);
  });
});

describe('changing the password while signed in', () => {
  it('sets it', async () => {
    const project = fakeSupabase(sessionFor('stored-token'));
    await mount(project.client);

    const attempt = await act(async () => store.setPassword('hunter22'));

    expect(attempt).toEqual({ ok: true });
    expect(project.calls.passwordUpdates).toEqual(['hunter22']);
  });

  it('says why the project refused it', async () => {
    const project = fakeSupabase(sessionFor('stored-token'));
    project.failures.update = 'New password should be different from the old password.';
    await mount(project.client);

    const attempt = await act(async () => store.setPassword('hunter22'));

    expect(attempt).toEqual({
      ok: false,
      error: 'New password should be different from the old password.',
    });
  });
});

describe('the account row a new sign-in needs', () => {
  it('is created by the client, with this device’s zone', async () => {
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => linkingState.open('kairos://auth/callback?code=magic-code'));
    await act(async () => {});

    const insert = project.calls.upserts.find((call) => call.table === 'app_user');
    expect(insert?.values).toEqual({
      id: USER.id,
      email: USER.email,
      home_tz: deviceTimeZone(),
    });
    // Ignoring the conflict rather than overwriting: a second device must not reset the zone
    // the person has since changed.
    expect(insert?.options).toEqual({ onConflict: 'id', ignoreDuplicates: true });
  });

  it('creates the calendar a new account has nowhere to put events without', async () => {
    // `event.calendar_id` is NOT NULL and references `calendar`, and nothing else in the system
    // makes that row — not `0001_init.sql`, which has no default calendar, and not a trigger.
    // Without it the first event a new account creates has no parent and cannot be written at
    // all, so this belongs beside the `app_user` row rather than at the first save.
    const project = fakeSupabase();
    await mount(project.client);

    await act(async () => linkingState.open('kairos://auth/callback?code=magic-code'));
    await act(async () => {});

    const insert = project.calls.upserts.find((call) => call.table === 'calendar');
    expect(insert?.values).toEqual({ id: USER.id, owner_id: USER.id, name: 'Personal' });
    // Keyed by the owner's own id so signing in again — on this device or a second one — cannot
    // mint a second default. Every other column takes the migration's default.
    expect(insert?.options).toEqual({ onConflict: 'id', ignoreDuplicates: true });
  });

  it('reports a row that could not be made', async () => {
    const project = fakeSupabase();
    project.failures.upsert = 'new row violates row-level security policy';
    await mount(project.client);

    await act(async () => linkingState.open('kairos://auth/callback?code=magic-code'));
    await act(async () => {});

    expect(store.error).toBe('new row violates row-level security policy');
  });
});

describe('the session and services/api', () => {
  it('survives a relaunch, and reads the profile with the token on the request', async () => {
    const fetchMock = stubApi(200);
    // What secure storage handed back on launch, before anyone touched anything.
    await mount(fakeSupabase(sessionFor('stored-token')).client);

    expect(store.status).toBe('signed-in');
    await waitFor(() => expect(store.profile).toEqual(PROFILE));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API_URL}/v1/me`);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer stored-token');
  });

  it('treats the 404 a brand-new account gets as a profile that is not there yet', async () => {
    stubApi(404, { title: 'Not found', status: 404 });
    await mount(fakeSupabase(sessionFor('stored-token')).client);

    expect(store.status).toBe('signed-in');
    expect(store.profile).toBeNull();
    // Not an error to put in front of anybody: the row was just made, or is being made.
    expect(store.error).toBeNull();
  });

  it('asks for no profile at all while signed out', async () => {
    const fetchMock = stubApi(200);
    await mount(fakeSupabase().client);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('signing out', () => {
  it('drops the session and the profile with it', async () => {
    const project = fakeSupabase(sessionFor('stored-token'));
    await mount(project.client);
    await waitFor(() => expect(store.profile).toEqual(PROFILE));

    await act(async () => {
      await store.signOut();
    });

    expect(project.calls.signOuts).toBe(1);
    expect(store.status).toBe('signed-out');
    expect(store.email).toBeNull();
    expect(store.profile).toBeNull();
  });

  // #670: supabase-js revokes every session of the account unless told otherwise, so a Sign out
  // on one phone signed the other one out too.
  it('ends this device’s session only', async () => {
    const project = fakeSupabase(sessionFor('stored-token'));
    await mount(project.client);

    await act(async () => {
      await store.signOut();
    });

    expect(project.calls.signOutScopes).toEqual(['local']);
  });
});

/**
 * The device's push token (#581, D-3): registered once signed in with notifications allowed, so
 * a published schedule the account subscribes to can say it changed, and removed on sign-out
 * while the session can still say whose it was.
 */
describe('the device’s push token', () => {
  const PUT_PATH = `${API_URL}/v1/me/push-tokens`;
  const os = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  });

  const requests = (fetchMock: ReturnType<typeof stubApi>) =>
    (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({
      url,
      method: init.method ?? 'GET',
      body: init.body,
      bearer: (init.headers as Record<string, string>).Authorization,
    }));

  it('is registered after sign-in, with notifications allowed', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    const fetchMock = stubApi(200);
    await mount(fakeSupabase(sessionFor('stored-token')).client);

    await waitFor(() =>
      expect(requests(fetchMock)).toContainEqual({
        url: PUT_PATH,
        method: 'PUT',
        body: JSON.stringify({ token: 'ExponentPushToken[device]', platform: 'ios' }),
        bearer: 'Bearer stored-token',
      }),
    );
  });

  it('is not registered without permission, and nobody is asked for it', async () => {
    const fetchMock = stubApi(200);
    await mount(fakeSupabase(sessionFor('stored-token')).client);
    await waitFor(() => expect(store.profile).toEqual(PROFILE));

    expect(requests(fetchMock).map((it) => it.url)).not.toContain(PUT_PATH);
    expect(notificationState.asked).toBe(false);
  });

  it('is removed on sign-out, with the session it was registered under', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    const fetchMock = stubApi(200);
    const project = fakeSupabase(sessionFor('stored-token'));
    await mount(project.client);
    await waitFor(() => expect(requests(fetchMock).map((it) => it.method)).toContain('PUT'));

    let signOutsWhenRemoved = -1;
    fetchMock.mockImplementation(async (...args: unknown[]) => {
      if ((args[1] as RequestInit).method === 'DELETE')
        signOutsWhenRemoved = project.calls.signOuts;
      return new Response(null, { status: 204 });
    });
    await act(async () => {
      await store.signOut();
    });

    expect(requests(fetchMock)).toContainEqual({
      url: `${PUT_PATH}/ExponentPushToken%5Bdevice%5D`,
      method: 'DELETE',
      body: undefined,
      bearer: 'Bearer stored-token',
    });
    expect(signOutsWhenRemoved).toBe(0);
    expect(store.status).toBe('signed-out');
  });

  it('signs out all the same when the token cannot be removed', async () => {
    notificationState.permission = { granted: true, canAskAgain: false };
    const fetchMock = stubApi(200);
    await mount(fakeSupabase(sessionFor('stored-token')).client);
    await waitFor(() => expect(requests(fetchMock).map((it) => it.method)).toContain('PUT'));

    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await act(async () => {
      await store.signOut();
    });

    expect(store.status).toBe('signed-out');
  });

  it('signs in all the same when the phone gives no token', async () => {
    // An Android build with no Firebase project throws here rather than answering.
    notificationState.permission = { granted: true, canAskAgain: false };
    notificationState.pushToken = new Error('Default FirebaseApp is not initialized');
    const fetchMock = stubApi(200);
    await mount(fakeSupabase(sessionFor('stored-token')).client);
    await waitFor(() => expect(store.profile).toEqual(PROFILE));

    expect(requests(fetchMock).map((it) => it.url)).not.toContain(PUT_PATH);
    expect(store.error).toBeNull();
  });
});

/**
 * Where a sign-in actually lands, which until now was nowhere.
 *
 * Both routes come back to `auth/callback`, and `app/` had no such route — so a magic link
 * opened on a phone, and every redirect on the web target, arrived at expo-router's Unmatched
 * Route screen with the exchange running invisibly behind it. On the web target it is worse than
 * cosmetic: `openAuthSessionAsync` opens a *popup* there and resolves `success` only when the
 * redirect page hands the URL back to the opener, so with no page to do the handing the popup
 * shuts, `signInWithGoogle` reads `dismiss` as "they closed the window", and says nothing at all.
 */
describe('the callback the redirect lands on', () => {
  beforeEach(() => resetNavigation());
  afterEach(() => {
    Reflect.deleteProperty(window, 'opener');
  });

  /** The screen as the shell mounts it: inside the provider that does the exchanging. */
  async function mountCallback(client: SupabaseClient | null) {
    const result = render(
      <AuthProvider client={client}>
        <Probe />
        <AuthCallback />
      </AuthProvider>,
    );
    await act(async () => {});
    return result;
  }

  /** What `window.opener` is inside a popup the app opened itself. */
  function asPopup() {
    Object.defineProperty(window, 'opener', { value: {}, configurable: true, writable: true });
  }

  it('lands on Settings once the link has been spent, where the Account row confirms it', async () => {
    const project = fakeSupabase();
    await mountCallback(project.client);

    await act(async () => linkingState.open('kairos://auth/callback?code=magic-code'));
    await act(async () => {});

    expect(project.calls.exchanged).toEqual(['magic-code']);
    expect(store.status).toBe('signed-in');
    // Nobody is meant to read this screen: it exists so the redirect has somewhere to land (#95).
    expect(navigation().replace).toHaveBeenCalledWith('/settings/account');
  });

  it('lands on Settings asking for the sheet after a refused link', async () => {
    const project = fakeSupabase();
    await mountCallback(project.client);

    await act(async () =>
      linkingState.open(
        'kairos://auth/callback?error=access_denied&error_description=Link+expired',
      ),
    );
    await act(async () => {});

    expect(store.error).toBe('Link expired');
    expect(navigation().replace).toHaveBeenCalledWith('/settings/account?signIn=refused');
  });

  it('treats a code that will not exchange as a refusal too', async () => {
    // The link reached the app but the exchange failed — a verifier from another browser, say.
    // To the person holding the phone that is the same thing as a refused link.
    const project = fakeSupabase();
    project.failures.exchange = 'invalid flow state, no valid flow state found';
    await mountCallback(project.client);

    await act(async () => linkingState.open('kairos://auth/callback?code=stale-code'));
    await act(async () => {});

    expect(store.status).toBe('signed-out');
    expect(store.error).toBe('invalid flow state, no valid flow state found');
    expect(navigation().replace).toHaveBeenCalledWith('/settings/account?signIn=refused');
  });

  it('leaves the code to the window that opened the popup, and hands the redirect back', async () => {
    // The popup and the opener are the same origin and share one localStorage, so both hold the
    // PKCE verifier and either *could* spend the code — but only the opener is still on screen
    // to be signed in by it. A popup that spent it would leave the app signed out holding a code
    // that no longer works.
    asPopup();
    const project = fakeSupabase();
    await mountCallback(project.client);

    await act(async () => linkingState.open('http://localhost:8081/auth/callback?code=popup-code'));
    await act(async () => {});

    expect(project.calls.exchanged).toEqual([]);
    expect(webBrowserState.completed).toBe(1);
    // And it stays where it is: navigating a popup home would replace the page that is mid-handoff.
    expect(navigation().replace).not.toHaveBeenCalled();
  });

  it('goes home when the callback carries nothing to sign in with', async () => {
    const project = fakeSupabase();
    await mountCallback(project.client);

    await act(async () => linkingState.open('kairos://auth/callback'));
    await act(async () => {});

    expect(project.calls.exchanged).toEqual([]);
    expect(navigation().replace).toHaveBeenCalledWith('/');
  });
});
