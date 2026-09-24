import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Encrypts `account_connection.tokens` at rest (SSD §12.2: "encrypted at rest with a managed KMS
 * key; never logged; never sent to the client"). No KMS exists anywhere in `infra/` today — this
 * is a stated stand-in, the same pragmatic role `SUPABASE_URL`/`SUPABASE_ANON_KEY` env vars
 * already play for infra elsewhere in this repo, not a claim that this is the final answer.
 * `PROJECT.md` carries it as debt.
 *
 * AES-256-GCM: a 12-byte random IV per encryption (never reused with the same key), the 16-byte
 * auth tag, and the ciphertext are concatenated and base64-encoded into one opaque string that
 * `account_connection.tokens` (bytea) stores. GCM's tag makes a tampered or truncated value fail
 * to decrypt rather than silently returning garbage.
 */

const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const ALGORITHM = 'aes-256-gcm';

function loadKey(base64Key: string): Buffer {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) {
    throw new Error('KAIROS_TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes');
  }
  return key;
}

export function encryptTokens(plaintext: string, base64Key: string): string {
  const key = loadKey(base64Key);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString('base64');
}

/** #257: stored tokens that cannot be decrypted — a changed `KAIROS_TOKEN_ENCRYPTION_KEY`, or a
 * damaged value. No retry fixes it; reconnecting the account writes fresh ones. */
export class TokenDecryptError extends Error {
  override name = 'TokenDecryptError';
}

export function decryptTokens(encoded: string, base64Key: string): string {
  const key = loadKey(base64Key);
  const raw = Buffer.from(encoded, 'base64');
  const iv = raw.subarray(0, IV_LENGTH);
  const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (error) {
    throw new TokenDecryptError(error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  }
}
