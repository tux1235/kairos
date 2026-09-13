/**
 * The WebCrypto supabase-js needs for PKCE, on a runtime that has none (#105).
 *
 * Hermes has no `crypto`, so supabase-js fell back twice: a `Math.random` verifier, and the
 * `plain` challenge method, where the challenge in the authorize URL *is* the verifier. What is
 * checked here is that the shim gives it exactly the two calls it makes — `getRandomValues` and a
 * SHA-256 `subtle.digest` — and leaves a runtime that already has WebCrypto alone.
 */
import { describe, expect, it } from 'vitest';
import { installWebCrypto } from '../src/auth/web-crypto';

/** What supabase-js does with the digest: base64url of the raw bytes. */
async function challengeFor(target: { crypto?: Crypto }, verifier: string): Promise<string> {
  const hash = await target.crypto!.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const binary = Array.from(new Uint8Array(hash), (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('installWebCrypto', () => {
  it('gives a runtime with no crypto a SHA-256 digest, so the challenge is s256', async () => {
    const target: { crypto?: Crypto } = {};

    installWebCrypto(target);

    // RFC 7636 appendix B's own verifier and challenge.
    expect(await challengeFor(target, 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('gives it a random source, so the verifier is not Math.random', () => {
    const target: { crypto?: Crypto } = {};
    installWebCrypto(target);

    const bytes = target.crypto!.getRandomValues(new Uint32Array(56));

    expect(bytes).toHaveLength(56);
    expect(new Set(bytes).size).toBeGreaterThan(50);
  });

  it('refuses a digest it does not provide rather than answering the wrong one', async () => {
    const target: { crypto?: Crypto } = {};
    installWebCrypto(target);

    await expect(target.crypto!.subtle.digest('SHA-1', new Uint8Array(1))).rejects.toThrow(
      /SHA-1/,
    );
  });

  it('leaves a runtime that already has WebCrypto exactly as it was', () => {
    const native = globalThis.crypto;
    const target = { crypto: native };

    installWebCrypto(target);

    expect(target.crypto).toBe(native);
  });
});
