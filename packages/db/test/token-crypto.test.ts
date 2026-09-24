import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TokenDecryptError, decryptTokens, encryptTokens } from '../src/token-crypto.js';

const KEY = randomBytes(32).toString('base64');

describe('token-crypto (SSD §12.2)', () => {
  it('round-trips plaintext through encrypt/decrypt', () => {
    const plaintext = JSON.stringify({ accessToken: 'ya29.abc', refreshToken: '1//xyz' });
    const encrypted = encryptTokens(plaintext, KEY);
    expect(decryptTokens(encrypted, KEY)).toBe(plaintext);
  });

  it('never stores the plaintext inside the encrypted value', () => {
    const plaintext = 'a-secret-refresh-token-value';
    const encrypted = encryptTokens(plaintext, KEY);
    expect(encrypted).not.toContain(plaintext);
  });

  it('produces a different ciphertext each time (random IV, never reused)', () => {
    const plaintext = 'same plaintext both times';
    expect(encryptTokens(plaintext, KEY)).not.toBe(encryptTokens(plaintext, KEY));
  });

  it('refuses to decrypt with the wrong key — GCM auth tag catches it', () => {
    const encrypted = encryptTokens('secret', KEY);
    const wrongKey = randomBytes(32).toString('base64');
    expect(() => decryptTokens(encrypted, wrongKey)).toThrow(TokenDecryptError);
  });

  it('refuses to decrypt a tampered ciphertext', () => {
    const encrypted = encryptTokens('secret', KEY);
    const raw = Buffer.from(encrypted, 'base64');
    raw[raw.length - 1] = (raw[raw.length - 1]! + 1) % 256;
    expect(() => decryptTokens(raw.toString('base64'), KEY)).toThrow(TokenDecryptError);
  });

  it('rejects a key that is not exactly 32 bytes', () => {
    expect(() => encryptTokens('secret', Buffer.from('too-short').toString('base64'))).toThrow();
  });
});
