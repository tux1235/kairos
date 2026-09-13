/**
 * The two WebCrypto calls supabase-js makes for PKCE, on a runtime that has neither (#105).
 *
 * Hermes ships no `crypto`, and supabase-js degrades quietly without it: the code verifier is
 * drawn from `Math.random`, and the challenge falls back to `plain` — the challenge in the
 * authorize URL *is* the verifier — which it says only as a Metro warning. `supabase.ts` chose the
 * PKCE flow so an intercepted redirect is not by itself a login, and `plain` gives that away.
 *
 * So this supplies exactly what `@supabase/auth-js`'s helpers call, from `expo-crypto`, which
 * reaches the platform's own CSPRNG and SHA-256: `crypto.getRandomValues` and
 * `crypto.subtle.digest('SHA-256', …)`. Nothing else of WebCrypto is pretended — any other digest
 * rejects, so a future caller finds out rather than getting the wrong hash.
 *
 * A runtime that already has both (the web target, the test harness) is left untouched.
 */
import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

export function installWebCrypto(target: { crypto?: Crypto } = globalThis): void {
  const existing = target.crypto;
  if (existing?.subtle !== undefined && typeof existing.getRandomValues === 'function') return;

  const subtle = {
    digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
      if (name.toUpperCase() !== 'SHA-256') {
        return Promise.reject(new Error(`installWebCrypto provides SHA-256 only, not ${name}`));
      }
      return digest(CryptoDigestAlgorithm.SHA256, data);
    },
  } as unknown as SubtleCrypto;

  Object.defineProperty(target, 'crypto', {
    configurable: true,
    value: {
      getRandomValues:
        typeof existing?.getRandomValues === 'function'
          ? existing.getRandomValues.bind(existing)
          : getRandomValues,
      subtle: existing?.subtle ?? subtle,
    } as Crypto,
  });
}
