// @vitest-environment jsdom
/**
 * The Account group on the Settings screen (#73, FR-1).
 *
 * The behaviour worth pinning down is that **the calendar never depends on it**. Signing in is
 * optional here — FR-1 keeps an anonymous local-only mode — so the row has three readings, one
 * of which is "this build has no account server at all", and none of them changes anything else
 * on the screen. That last state is the one a test harness and an unconfigured build both live
 * in, and it is the easiest to leave broken because nothing about it looks like an error.
 *
 * The sheet is exercised through the screen rather than on its own, because the interesting part
 * is the wiring: which of the two routes a press reaches, and what the strip says afterwards.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import AccountSettings from '../app/(app)/settings/account';
import { renderScreen } from './screen';
import { webBrowserState } from './expo-web-browser';
import { appleState } from './expo-apple-authentication';
import { linkingState } from './expo-linking';
import { navigation, resetNavigation } from './expo-router';

const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };

/**
 * A project that answers everything, and says what it was asked.
 *
 * `hasPassword` is what `has_password()` (0004) answers for the account; `'missing'` is a live
 * database that has not had that migration applied, where PostgREST refuses the call.
 */
function fakeSupabase(signedIn = false, hasPassword: boolean | 'missing' = false) {
  const signedInSession = {
    access_token: 'stored-token',
    refresh_token: 'r',
    expires_at: 1,
    user: USER,
  };
  let session: typeof signedInSession | null = signedIn ? signedInSession : null;
  const listeners = new Set<(event: string, next: typeof session) => void>();
  /** A session arriving the way supabase-js reports one, from whichever route produced it. */
  function arrive() {
    session = signedInSession;
    for (const listener of listeners) listener('SIGNED_IN', session);
  }
  /**
   * And going again the same way. `signOut` reports `SIGNED_OUT` to every listener rather than
   * only answering its caller, so anything reading `status` sees the account leave.
   */
  function leave() {
    session = null;
    for (const listener of listeners) listener('SIGNED_OUT', session);
  }
  const calls = {
    otp: [] as string[],
    verified: [] as { email: string; token: string; type: string }[],
    oauth: 0,
    apple: 0,
    signOuts: 0,
    passwordSignIns: [] as { email: string; password: string }[],
    signUps: [] as string[],
    resets: [] as string[],
    passwordUpdates: [] as string[],
  };
  /** Set by the tests about a code or a password the project refuses. */
  const failures = { verify: null as string | null, update: null as string | null };

  const client = {
    auth: {
      onAuthStateChange(callback: (event: string, next: typeof session) => void) {
        listeners.add(callback);
        callback('INITIAL_SESSION', session);
        return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
      },
      startAutoRefresh: async () => {},
      stopAutoRefresh: async () => {},
      // #250 put the accounts above the board, so every screen reads them — including this one.
      getSession: async () => ({ data: { session }, error: null }),
      async signInWithOtp(args: { email: string }) {
        calls.otp.push(args.email);
        return { data: {}, error: null };
      },
      async verifyOtp(args: { email: string; token: string; type: string }) {
        calls.verified.push(args);
        if (failures.verify !== null) return { data: {}, error: { message: failures.verify } };
        arrive();
        return { data: {}, error: null };
      },
      async signInWithOAuth() {
        calls.oauth += 1;
        return { data: { url: 'https://accounts.google.test/o/oauth2/auth' }, error: null };
      },
      async exchangeCodeForSession() {
        arrive();
        return { data: {}, error: null };
      },
      async signInWithIdToken() {
        calls.apple += 1;
        arrive();
        return { data: {}, error: null };
      },
      async signOut() {
        calls.signOuts += 1;
        leave();
        return { error: null };
      },
      async signInWithPassword(args: { email: string; password: string }) {
        calls.passwordSignIns.push(args);
        arrive();
        return { data: {}, error: null };
      },
      async signUp(args: { email: string }) {
        calls.signUps.push(args.email);
        return { data: { user: { ...USER, identities: [{}] } }, error: null };
      },
      async resetPasswordForEmail(email: string) {
        calls.resets.push(email);
        return { data: {}, error: null };
      },
      async updateUser(attributes: { password: string }) {
        calls.passwordUpdates.push(attributes.password);
        return { data: {}, error: failures.update === null ? null : { message: failures.update } };
      },
    },
    from() {
      return {
        async upsert() {
          return { error: null };
        },
      };
    },
    async rpc(name: string) {
      if (name !== 'has_password' || hasPassword === 'missing') {
        return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      }
      return { data: hasPassword, error: null };
    },
  };

  return { client: client as unknown as SupabaseClient, calls, failures, arrive };
}

/** Settings' Account screen at phone width, against a given project — or against none. */
function renderSettings(client: SupabaseClient | null) {
  return renderScreen(
    <AccountSettings />,
    390,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    client,
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const emailInput = () => screen.getByLabelText('Email address') as HTMLInputElement;

/** Open the sheet and ask for a sign-in code for `address` instead of a password. */
function emailMeACode(address: string) {
  fireEvent.click(button('Sign in'));
  fireEvent.change(emailInput(), { target: { value: address } });
  fireEvent.click(button('Email me a code'));
}

// Every domain these tests type has a mail server. The check before a link goes out asks DNS
// over HTTPS, and a test has no business reaching the real resolver.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ Status: 0, Answer: [{ type: 15, data: '10 mx.kairos.app.' }] }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the account row', () => {
  it('says there is nowhere to sign in when the build has no project', () => {
    renderSettings(null);

    expect(screen.getByText('Not in this build')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    // And the rest of the screen is untouched — the row is a reading, not a gate.
    expect(screen.getByText('Data source')).toBeTruthy();
  });

  it('reads the data source from the calendar store rather than a fixed sentence', () => {
    // Signed in with nothing connected — this harness never opens a socket — is waiting to sync,
    // and the caption says nothing is lost. The other readings are `data-source.test.ts`'s.
    renderSettings(fakeSupabase(true).client);

    expect(screen.getByText('Waiting to sync')).toBeTruthy();
    expect(screen.getByText(/saved on this device/)).toBeTruthy();
    expect(screen.queryByText(/nothing is synced yet/)).toBeNull();
  });

  it('offers a way in when there is a project and nobody is signed in', () => {
    renderSettings(fakeSupabase().client);

    expect(screen.getByText('Signed out')).toBeTruthy();
    expect(button('Sign in')).toBeTruthy();
  });

  it('shows the account and the way out once somebody is', () => {
    renderSettings(fakeSupabase(true).client);

    expect(screen.getByText('dev@kairos.app')).toBeTruthy();
    expect(button('Sign out')).toBeTruthy();
    // **This harness is the web target** (`vitest.config.ts` renders through `react-native-web`),
    // so `Platform.OS` is `web` here and the caption is the one a browser gets: it does not sync,
    // and saying so is the whole point of the line (#69, `calendar-events.web.ts`). The phone's
    // caption — that signing out leaves this device's calendar as it is — cannot be reached from
    // jsdom without faking the platform, and belongs to the device pass alongside every other
    // native-only reading.
    expect(screen.getByText(/does not sync with your account/)).toBeTruthy();
  });

  it('signs out when asked', async () => {
    const project = fakeSupabase(true);
    renderSettings(project.client);

    fireEvent.click(button('Sign out'));

    await waitFor(() => expect(project.calls.signOuts).toBe(1));
  });
});

describe('the sign-in sheet', () => {
  it('opens from the row on signing in, with a code and Google one tap away', () => {
    renderSettings(fakeSupabase().client);

    fireEvent.click(button('Sign in'));

    expect(emailInput()).toBeTruthy();
    expect(button('Sign in with password')).toBeTruthy();
    expect(button('Email me a code')).toBeTruthy();
    expect(button('Continue with Google')).toBeTruthy();
  });

  it('will not send a code to nowhere', () => {
    renderSettings(fakeSupabase().client);

    fireEvent.click(button('Sign in'));

    // Nothing typed, nothing to send to. The Google route is unaffected — it needs no address.
    expect(button('Email me a code').getAttribute('aria-disabled')).toBe('true');
    expect(button('Continue with Google').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('sends the mail to the address that was typed, and says where it went', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);

    emailMeACode('dev@kairos.app');

    await waitFor(() => expect(project.calls.otp).toEqual(['dev@kairos.app']));
    // The strip names the address: the commonest failure of a magic link is that it went
    // somewhere the reader did not mean, and only they can see that.
    expect(await screen.findByText(/on its way to dev@kairos\.app/)).toBeTruthy();
  });

  it('sends nothing to an address whose domain cannot take mail, and says why', async () => {
    // Dogfooding (2026-09-15): a typo'd domain used to be reported as a link on its way.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ Status: 3 })),
    );
    const project = fakeSupabase();
    renderSettings(project.client);

    emailMeACode('dev@gmial.con');

    expect(await screen.findByText(/Nothing at gmial\.con can receive mail/)).toBeTruthy();
    expect(project.calls.otp).toEqual([]);
    expect(screen.queryByText(/on its way to/)).toBeNull();
    expect(screen.queryByLabelText('Sign-in code')).toBeNull();
  });

  it('takes the Google route to the provider, and says nothing when it is backed out of', async () => {
    const project = fakeSupabase();
    webBrowserState.answer = { type: 'cancel' };
    renderSettings(project.client);

    fireEvent.click(button('Sign in'));
    fireEvent.click(button('Continue with Google'));

    await waitFor(() => expect(project.calls.oauth).toBe(1));
    // The sheet stays where it was, with nothing said about a decision the person took.
    expect(emailInput()).toBeTruthy();
  });

  // #163: the App Store asks for Apple as an equal of Google, so it is on the sheet wherever the
  // device offers it — first, and without an address, the same as Google.
  it('offers Apple first where the device has it, and signs in with it', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);

    fireEvent.click(button('Sign in'));
    const apple = await screen.findByRole('button', { name: 'Continue with Apple' });
    const names = screen.getAllByRole('button').map((it) => it.textContent ?? '');
    expect(names.indexOf('Continue with Apple')).toBeLessThan(
      names.findIndex((it) => it.includes('Continue with Google')),
    );

    fireEvent.click(apple);

    await waitFor(() => expect(project.calls.apple).toBe(1));
  });

  it('draws no Apple button where the device has none', async () => {
    appleState.available = false;
    renderSettings(fakeSupabase().client);

    fireEvent.click(button('Sign in'));
    await act(async () => {});

    expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
    expect(button('Continue with Google')).toBeTruthy();
  });

  it('keeps the address when the sheet is dismissed and opened again', () => {
    renderSettings(fakeSupabase().client);

    fireEvent.click(button('Sign in'));
    fireEvent.change(emailInput(), { target: { value: 'dev@kairos.app' } });
    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Sign in'));

    // The one way to fix a mistyped address is to open the sheet again and correct it, which
    // needs the address to still be there.
    expect(emailInput().value).toBe('dev@kairos.app');
  });
});

/**
 * The code out of the mail (#80).
 *
 * `verifyEmailCode` existed for a session with nothing calling it: the project was configured to
 * mail a code and the app had nowhere to type one, so the whole route was unreachable from the
 * interface. These pin the wiring — that the code goes to the project with the address it belongs
 * to, and what the screen does once it is spent.
 */
describe('signing in with the code instead of the link', () => {
  /** Open the sheet, type an address, and send — the state the code row appears in. */
  async function sendLink(project: ReturnType<typeof fakeSupabase>) {
    emailMeACode('dev@kairos.app');
    await waitFor(() => expect(project.calls.otp).toEqual(['dev@kairos.app']));
    return screen.getByLabelText('Sign-in code') as HTMLInputElement;
  }

  it('redeems the code against the address it was sent to', async () => {
    // Supabase verifies the pair, not the code alone. Sending the untrimmed field would refuse a
    // perfectly good code because somebody's keyboard put a space after their address.
    const project = fakeSupabase();
    renderSettings(project.client);
    const code = await sendLink(project);

    fireEvent.change(code, { target: { value: '12345678' } });
    fireEvent.click(button('Continue with this code'));

    // `type: 'email'` and not `magiclink`: the two are different grants, and the one the mail's
    // `{{ .Token }}` carries is this one. The wrong type refuses a code that is perfectly valid.
    await waitFor(() =>
      expect(project.calls.verified).toEqual([
        { email: 'dev@kairos.app', token: '12345678', type: 'email' },
      ]),
    );
  });

  it('closes the sheet once the code has worked, because there is a session now', async () => {
    // Unlike the link, which comes back through a deep link this screen is no longer on top of.
    const project = fakeSupabase();
    renderSettings(project.client);
    const code = await sendLink(project);

    fireEvent.change(code, { target: { value: '12345678' } });
    fireEvent.click(button('Continue with this code'));

    await waitFor(() => expect(screen.queryByLabelText('Sign-in code')).toBeNull());
  });

  it('stays open and says why when the project refuses it', async () => {
    const project = fakeSupabase();
    project.failures.verify = 'Token has expired or is invalid';
    renderSettings(project.client);
    const code = await sendLink(project);

    fireEvent.change(code, { target: { value: '00000000' } });
    fireEvent.click(button('Continue with this code'));

    expect(await screen.findByText('Token has expired or is invalid')).toBeTruthy();
    // A code typed one digit wrong is corrected in the row it was typed in, not by starting over.
    expect(screen.getByLabelText('Sign-in code')).toBeTruthy();
  });

  it('clears a spent code when another one is sent', async () => {
    // The old code belongs to the old mail. Left in the row, it invites a press that answers with
    // a refusal the reader will read as the *new* mail not having worked.
    const project = fakeSupabase();
    renderSettings(project.client);
    const code = await sendLink(project);
    fireEvent.change(code, { target: { value: '12345678' } });

    fireEvent.click(button('Send another code'));

    await waitFor(() => expect(project.calls.otp).toHaveLength(2));
    expect((screen.getByLabelText('Sign-in code') as HTMLInputElement).value).toBe('');
  });
});

/**
 * Email and password (ADR-007). The session's own tests cover what each call sends; these pin
 * which press reaches which call, what the sheet grows after each mail, and the Settings row that
 * gives a signed-in account a password.
 */
describe('signing in with a password', () => {
  const passwordInput = (name = 'Password') => screen.getByLabelText(name) as HTMLInputElement;

  function fillIn(password: string, side: 'Sign in' | 'Create account' = 'Sign in') {
    fireEvent.click(button('Sign in'));
    if (side === 'Create account') {
      fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
    }
    fireEvent.change(emailInput(), { target: { value: 'dev@kairos.app' } });
    fireEvent.change(passwordInput(), { target: { value: password } });
  }

  it('signs in, closes the sheet, and forgets the password it was given', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);
    fillIn('hunter22');

    fireEvent.click(button('Sign in with password'));

    await waitFor(() =>
      expect(project.calls.passwordSignIns).toEqual([
        { email: 'dev@kairos.app', password: 'hunter22' },
      ]),
    );
    expect(await screen.findByText(`Signed in as ${USER.email}.`)).toBeTruthy();
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('grows the code row after creating an account, and confirms with it', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);
    fillIn('hunter22', 'Create account');

    fireEvent.click(button('Create account'));

    await waitFor(() => expect(project.calls.signUps).toEqual(['dev@kairos.app']));
    expect(await screen.findByText(/code to confirm your account/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Sign-in code'), { target: { value: '12345678' } });
    fireEvent.click(button('Continue with this code'));

    await waitFor(() =>
      expect(project.calls.verified).toEqual([
        { email: 'dev@kairos.app', token: '12345678', type: 'email' },
      ]),
    );
  });

  it('sets a password from the reset mail, in place of the one that was typed', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);
    fillIn('forgotten');

    fireEvent.click(button('Forgot password?'));

    await waitFor(() => expect(project.calls.resets).toEqual(['dev@kairos.app']));
    // Emptied, so the old guess is not what gets set as the new password.
    expect(passwordInput('New password').value).toBe('');
    fireEvent.change(screen.getByLabelText('Sign-in code'), { target: { value: '12345678' } });
    fireEvent.change(passwordInput('New password'), { target: { value: 'hunter22' } });
    fireEvent.click(button('Set password and sign in'));

    await waitFor(() => expect(project.calls.passwordUpdates).toEqual(['hunter22']));
    expect(project.calls.verified).toEqual([
      { email: 'dev@kairos.app', token: '12345678', type: 'recovery' },
    ]);
  });
});

describe('the Password row', () => {
  it('is not there while signed out: there is no account to give one to', () => {
    renderSettings(fakeSupabase().client);

    expect(screen.queryByRole('button', { name: 'Set password' })).toBeNull();
  });

  it('saves a password for the signed-in account and says so', async () => {
    const project = fakeSupabase(true);
    renderSettings(project.client);

    fireEvent.click(button('Set password'));
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'hunter22' } });
    fireEvent.click(button('Save password'));

    await waitFor(() => expect(project.calls.passwordUpdates).toEqual(['hunter22']));
    expect(await screen.findByText(/^Password saved\./)).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText('New password')).toBeNull());
  });

  it('offers to change the password of an account that already has one', async () => {
    renderSettings(fakeSupabase(true, true).client);

    expect(await screen.findByRole('button', { name: 'Change password' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Set password' })).toBeNull();
  });

  it('offers to set one on an account made by link, code or Google', async () => {
    renderSettings(fakeSupabase(true, false).client);

    await waitFor(() => expect(button('Set password')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Change password' })).toBeNull();
  });

  it('says Set password while the database cannot answer (0004 not applied)', async () => {
    renderSettings(fakeSupabase(true, 'missing').client);

    await waitFor(() => expect(button('Set password')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Change password' })).toBeNull();
  });

  it('says Change password once a password has been saved', async () => {
    const project = fakeSupabase(true, false);
    renderSettings(project.client);

    fireEvent.click(await screen.findByRole('button', { name: 'Set password' }));
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'hunter22' } });
    fireEvent.click(button('Save password'));

    expect(await screen.findByRole('button', { name: 'Change password' })).toBeTruthy();
  });

  it('stays open and says why when the password is refused', async () => {
    const project = fakeSupabase(true);
    renderSettings(project.client);

    fireEvent.click(button('Set password'));
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } });
    fireEvent.click(button('Save password'));

    expect(await screen.findByText('Use at least 8 characters for the password.')).toBeTruthy();
    expect(project.calls.passwordUpdates).toEqual([]);
    expect(screen.getByLabelText('New password')).toBeTruthy();
  });
});

/**
 * What the person sees when a sign-in lands (#95).
 *
 * The session closes the sheet, whichever route produced it — including the magic link, which
 * reaches the app through a deep link rather than through anything this screen called — and the
 * Account row it closes onto is the confirmation. A refused link reopens the sheet with the reason.
 */
describe('when a sign-in lands', () => {
  afterEach(() => {
    linkingState.reset();
    resetNavigation();
    webBrowserState.reset();
  });

  it('closes the sheet onto the account when a session arrives from a link', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);
    fireEvent.click(button('Sign in'));
    expect(screen.getByLabelText('Email address')).toBeTruthy();

    // Nothing on this screen was pressed: the session came from a link opened in the mail app.
    act(() => project.arrive());

    await waitFor(() => expect(screen.queryByLabelText('Email address')).toBeNull());
    expect(screen.getByText(USER.email)).toBeTruthy();
    expect(button('Sign out')).toBeTruthy();
  });

  it('says that it worked, naming the address, because a vanished sheet says nothing', async () => {
    // The finding (#95): on the device a sign-in that worked and a sheet dismissed by a stray
    // press looked the same. The Account row behind it reads the address, but it is a row
    // nobody was looking at.
    const project = fakeSupabase();
    renderSettings(project.client);
    fireEvent.click(button('Sign in'));

    act(() => project.arrive());

    expect(await screen.findByText(`Signed in as ${USER.email}.`)).toBeTruthy();
  });

  /** Signed out, then signed in from a link, which is what says the sentence. */
  async function signInFromLink() {
    const project = fakeSupabase();
    renderSettings(project.client);
    fireEvent.click(button('Sign in'));
    act(() => project.arrive());
    expect(await screen.findByText(`Signed in as ${USER.email}.`)).toBeTruthy();
  }

  it('says nothing on opening Account already signed in (#648)', async () => {
    // The finding: the sentence greeted every visit to Account, and every launch, and stayed
    // over the board after it, when nobody had just signed in.
    const project = fakeSupabase(true);
    renderSettings(project.client);
    expect(await screen.findByText(USER.email)).toBeTruthy();

    expect(screen.queryByText(`Signed in as ${USER.email}.`)).toBeNull();
  });

  it('takes the sentence away again on the way out, so it cannot outlive being true', async () => {
    await signInFromLink();

    fireEvent.click(button('Sign out'));

    await waitFor(() => expect(screen.queryByText(`Signed in as ${USER.email}.`)).toBeNull());
  });

  it('is dismissed by being read, having nothing else to offer', async () => {
    await signInFromLink();

    fireEvent.click(button('Dismiss'));

    expect(screen.queryByText(`Signed in as ${USER.email}.`)).toBeNull();
    // The account is still there; the strip was about the moment, not about the account.
    expect(screen.getByText(USER.email)).toBeTruthy();
  });

  it('closes the sheet once Google has come back with a session', async () => {
    webBrowserState.answer = {
      type: 'success',
      url: 'kairos://auth/callback?code=google-code',
    };
    const project = fakeSupabase();
    renderSettings(project.client);
    fireEvent.click(button('Sign in'));

    fireEvent.click(button('Continue with Google'));

    await waitFor(() => expect(screen.queryByLabelText('Email address')).toBeNull());
    expect(screen.getByText(USER.email)).toBeTruthy();
  });

  it('reopens the sheet with the reason when a link is refused', async () => {
    const project = fakeSupabase();
    renderSettings(project.client);
    expect(screen.queryByLabelText('Email address')).toBeNull();

    act(() =>
      linkingState.open(
        'kairos://auth/callback?error=access_denied&error_description=Email+link+is+invalid+or+has+expired',
      ),
    );

    expect(await screen.findByText('Email link is invalid or has expired')).toBeTruthy();
    // Both ways to try again are on the sheet it reopened: the code from the same mail, or another.
    expect(screen.getByLabelText('Sign-in code')).toBeTruthy();
    expect(button('Send another code')).toBeTruthy();
    expect(button('Continue with Google')).toBeTruthy();
    // And the request is spent, so the next refusal can open it again.
    expect(navigation().setParams).toHaveBeenCalledWith({ signIn: undefined });
  });
});
