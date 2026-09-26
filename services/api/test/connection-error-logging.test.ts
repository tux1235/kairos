import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KairosDb from '@kairos/db';

// #234: the three connection routes' bare catches used to answer a schema drift exactly like a
// real outage, with nothing in the server log to tell them apart — costing a session about an
// hour chasing the wrong cause (see the issue's own account). This proves the fix at the one
// point a device pass can't: that `app.log.error` actually runs, carrying the message and the
// request id, before the 502 is sent.
//
// `setConnectionStatus` always resolves — both DELETE's own first call and POST .../sync's
// catch-block cleanup call need it to, so the failure this test induces is the one each route's
// own body is meant to catch, not an unrelated throw from the cleanup step.
const throwingStore = {
  listConnections: vi.fn().mockRejectedValue(new Error('column "account_email" does not exist')),
  setConnectionStatus: vi.fn().mockResolvedValue({ ok: true }),
  getConnectionTokens: vi.fn().mockRejectedValue(new Error('connection refused')),
};

vi.mock('@kairos/db', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosDb>();
  return { ...actual, createInMemoryConnectionStore: () => throwingStore };
});

const { buildApp } = await import('../src/app.js');

afterEach(() => {
  vi.clearAllMocks();
});

describe('connection routes log the caught error before answering 502 (#234)', () => {
  it('GET /v1/connections logs the message and the request id', async () => {
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const errorSpy = vi.spyOn(app.log, 'error');
    try {
      const response = await app.inject({ method: 'GET', url: '/v1/connections' });
      expect(response.statusCode).toBe(502);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = String(errorSpy.mock.calls[0]![0]);
      expect(logged).toContain('column "account_email" does not exist');
      // Fastify's default request id (`req-1`, …) — criterion 1 asks for it alongside the message.
      expect(logged).toMatch(/request req-\d+/);
    } finally {
      await app.close();
    }
  });

  it('DELETE /v1/connections/:id logs the message and the request id', async () => {
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const errorSpy = vi.spyOn(app.log, 'error');
    try {
      const response = await app.inject({ method: 'DELETE', url: '/v1/connections/conn-1' });
      expect(response.statusCode).toBe(502);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = String(errorSpy.mock.calls[0]![0]);
      // #299: the connection is looked up first now, so its failure is the one caught.
      expect(logged).toContain('column "account_email" does not exist');
      expect(logged).toMatch(/request req-\d+/);
    } finally {
      await app.close();
    }
  });

  it('POST /v1/connections/:id/sync logs the message and the request id', async () => {
    const app = buildApp({
      solverUrl: 'http://127.0.0.1:1',
      googleOAuth: {
        clientId: 'client-id',
        clientSecret: 'client-secret',
        redirectUri: 'http://127.0.0.1:3001/v1/connections/google/callback',
      },
    });
    const errorSpy = vi.spyOn(app.log, 'error');
    try {
      const response = await app.inject({ method: 'POST', url: '/v1/connections/conn-1/sync' });
      expect(response.statusCode).toBe(502);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = String(errorSpy.mock.calls[0]![0]);
      expect(logged).toContain('connection refused');
      expect(logged).toMatch(/request req-\d+/);
    } finally {
      await app.close();
    }
  });
});
