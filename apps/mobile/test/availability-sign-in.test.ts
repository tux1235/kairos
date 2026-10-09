// @vitest-environment jsdom
/**
 * Signing in on the link page (#525): a sign-in comes back to the same link, its code is spent
 * once, and the address bar loses it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  exchanged: [] as string[],
  oauth: [] as unknown[],
  otp: [] as unknown[],
  exchangeError: null as { message: string } | null,
}));
vi.mock('../src/auth/supabase', () => ({
  supabaseClient: () => ({
    auth: {
      exchangeCodeForSession: async (code: string) => {
        client.exchanged.push(code);
        return { error: client.exchangeError };
      },
      signInWithOAuth: async (options: unknown) => {
        client.oauth.push(options);
        return { error: null };
      },
      signInWithOtp: async (options: unknown) => {
        client.otp.push(options);
        return { error: null };
      },
    },
  }),
}));

import { emailSignInHere, finishSignIn, signInWithGoogleHere } from '../src/availability-sign-in';

beforeEach(() => {
  Object.assign(client, { exchanged: [], oauth: [], otp: [], exchangeError: null });
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('availability-sign-in', () => {
  it('comes back from Google to this link', async () => {
    window.history.replaceState(null, '', '/availability/t1');
    await signInWithGoogleHere();
    expect(client.oauth).toEqual([
      {
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/availability/t1`,
          queryParams: { prompt: 'select_account' },
        },
      },
    ]);
  });

  it('mails a code only to an account that exists, with a link back to this one', async () => {
    window.history.replaceState(null, '', '/availability/t1');
    await emailSignInHere(' priya@school.example ');
    expect(client.otp).toEqual([
      {
        email: 'priya@school.example',
        options: {
          emailRedirectTo: `${window.location.origin}/availability/t1`,
          shouldCreateUser: false,
        },
      },
    ]);
  });

  it('spends the code it came back with, and takes it out of the address', async () => {
    window.history.replaceState(null, '', '/availability/t1?code=abc');
    expect(await finishSignIn()).toEqual({ kind: 'signed-in' });
    expect(client.exchanged).toEqual(['abc']);
    expect(window.location.href).toBe(`${window.location.origin}/availability/t1`);
  });

  it('says a refused sign-in, and spends nothing', async () => {
    window.history.replaceState(null, '', '/availability/t1?error_description=Access+denied');
    expect(await finishSignIn()).toEqual({ kind: 'refused', message: 'Access denied' });
    expect(client.exchanged).toEqual([]);
    expect(window.location.search).toBe('');
  });

  it('does nothing on a link opened, not returned to', async () => {
    window.history.replaceState(null, '', '/availability/t1');
    expect(await finishSignIn()).toEqual({ kind: 'none' });
  });
});
