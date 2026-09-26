import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KairosDb from '@kairos/db';

// #299: disconnect marked the connection `revoked` first and removed its calendars last. When a
// later step failed, the answer was a 502 but the connection was already `revoked`, which the app
// hides, so its calendars stayed on the board with nothing left to disconnect. The connection
// is now marked `revoked` only once its calendars are gone.
const calls: string[] = [];
const store = {
  listConnections: vi.fn(async () => [
    { id: 'conn-1', provider: 'caldav', status: 'active', account_email: 'me@icloud.com' },
  ]),
  getConnectionTokens: vi.fn(async () => null),
  clearConnectionTokens: vi.fn(async () => {
    calls.push('clearConnectionTokens');
  }),
  deleteConnectionCalendars: vi.fn(async () => {
    calls.push('deleteConnectionCalendars');
  }),
  setConnectionStatus: vi.fn(async (_id: string, status: string) => {
    calls.push(`setConnectionStatus:${status}`);
    return { ok: true };
  }),
};

vi.mock('@kairos/db', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosDb>();
  return { ...actual, createInMemoryConnectionStore: () => store };
});

const { buildApp } = await import('../src/app.js');

afterEach(() => {
  calls.length = 0;
  vi.clearAllMocks();
});

describe('DELETE /v1/connections/:id (#299)', () => {
  it('removes the calendars before it marks the connection revoked', async () => {
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const response = await app.inject({ method: 'DELETE', url: '/v1/connections/conn-1' });
    expect(response.statusCode).toBe(204);
    expect(calls).toEqual([
      'clearConnectionTokens',
      'deleteConnectionCalendars',
      'setConnectionStatus:revoked',
    ]);
    await app.close();
  });

  it('leaves the connection active, so it can be disconnected again, when its calendars stay', async () => {
    store.deleteConnectionCalendars.mockRejectedValueOnce(new Error('connection reset'));
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const response = await app.inject({ method: 'DELETE', url: '/v1/connections/conn-1' });
    expect(response.statusCode).toBe(502);
    expect(store.setConnectionStatus).not.toHaveBeenCalled();
    await app.close();
  });

  it('answers 404 for a connection that is not the caller’s, touching nothing', async () => {
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const response = await app.inject({ method: 'DELETE', url: '/v1/connections/conn-2' });
    expect(response.statusCode).toBe(404);
    expect(calls).toEqual([]);
    await app.close();
  });
});
