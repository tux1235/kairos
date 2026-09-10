/**
 * Reading a sign-in out of the link that comes back (#73, FR-1).
 *
 * `src/auth/callback.ts` parses by hand rather than through `URL`, because React Native's `URL`
 * is partial and unreliable on exactly the custom-scheme links both sign-in routes arrive on.
 * That is a decision worth pinning down: the cases below are the shapes a real callback takes —
 * a dev client's `exp://…/--/` prefix, a store build's `kairos://`, a code that had to be
 * percent-encoded, and a refusal that comes back in the fragment rather than the query.
 */
import { describe, expect, it } from 'vitest';
import { authCodeFromUrl, authErrorFromUrl } from '../src/auth/callback';

describe('the sign-in callback', () => {
  it('finds the code in a store build’s link', () => {
    expect(authCodeFromUrl('kairos://auth/callback?code=abc123')).toBe('abc123');
  });

  it('finds the code in a dev client’s link, whose path is a different shape', () => {
    expect(authCodeFromUrl('exp://192.168.1.4:8081/--/auth/callback?code=abc123')).toBe('abc123');
  });

  it('finds the code beside other parameters', () => {
    expect(authCodeFromUrl('kairos://auth/callback?state=xy&code=abc123&type=magiclink')).toBe(
      'abc123',
    );
  });

  it('decodes a code that had to be escaped', () => {
    expect(authCodeFromUrl('kairos://auth/callback?code=ab%2Bc%2F123%3D')).toBe('ab+c/123=');
  });

  it('is not fooled by a parameter whose name merely ends in code', () => {
    expect(authCodeFromUrl('kairos://auth/callback?auth_code=abc123')).toBeNull();
  });

  it('has no code for a plain deep link', () => {
    expect(authCodeFromUrl('kairos://settings')).toBeNull();
  });

  it('reads a refusal in the query, preferring the sentence to the slug', () => {
    const url = 'kairos://auth/callback?error=access_denied&error_description=Link+has+expired';
    expect(authErrorFromUrl(url)).toBe('Link has expired');
  });

  it('reads a refusal that came back in the fragment', () => {
    expect(authErrorFromUrl('kairos://auth/callback#error=server_error')).toBe('server_error');
  });

  it('has nothing to say about a link that carries a code', () => {
    expect(authErrorFromUrl('kairos://auth/callback?code=abc123')).toBeNull();
  });
});
