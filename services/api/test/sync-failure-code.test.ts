import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KairosDb from '@kairos/db';

// #257: a failed sync used to answer one 502 whatever the cause, so the client could not tell
// "reconnect the account" from "wait and retry". Stored tokens that no longer decrypt (a changed
// `KAIROS_TOKEN_ENCRYPTION_KEY`) have the same way out as a grant Google rejected, so both carry
// `code: 'reauth_required'`; anything else carries no code. Driven through the route, with the
// store's own failure injected, as the issue asks.
const getConnectionTokens = vi.fn();
const setConnectionStatus = vi.fn().mockResolvedValue({ ok: true });
const store = { getConnectionTokens, setConnectionStatus };

vi.mock('@kairos/db', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosDb>();
  return { ...actual, createInMemoryConnectionStore: () => store };
});

const { buildApp } = await import('../src/app.js');
const { TokenDecryptError } = await import('@kairos/db');

const googleOAuth = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  redirectUri: 'http://127.0.0.1:3001/v1/connections/google/callback',
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('POST /v1/connections/:id/sync failure codes (#257)', () => {
  it('tokens that no longer decrypt answer reauth_required and mark the connection so', async () => {
    getConnectionTokens.mockRejectedValue(
      new TokenDecryptError('Unsupported state or unable to authenticate data'),
    );
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1', googleOAuth });
    try {
      const response = await app.inject({ method: 'POST', url: '/v1/connections/conn-1/sync' });
      expect(response.statusCode).toBe(502);
      expect(response.json()).toMatchObject({ code: 'reauth_required' });
      // `detail` still carries the underlying message, for logs.
      expect(response.json().detail).toContain('unable to authenticate data');
      expect(setConnectionStatus).toHaveBeenCalledWith('conn-1', 'reauth_required');
    } finally {
      await app.close();
    }
  });

  it('a transient failure carries no code and marks the connection error', async () => {
    getConnectionTokens.mockRejectedValue(new Error('connection refused'));
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1', googleOAuth });
    try {
      const response = await app.inject({ method: 'POST', url: '/v1/connections/conn-1/sync' });
      expect(response.statusCode).toBe(502);
      expect(response.json().code).toBeUndefined();
      expect(setConnectionStatus).toHaveBeenCalledWith('conn-1', 'error');
    } finally {
      await app.close();
    }
  });
});
