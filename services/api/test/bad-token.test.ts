import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

// #406: a token Supabase rejects used to answer 502 "Database unavailable", because every store
// throws the same way for a rejected JWT and for a database that is down. This fake Supabase
// tells the two apart the way the real one does: PostgREST refuses a bad token (and, for the
// good one, fails as a broken database would), and Auth's `/user` judges the token itself.
const GOOD = 'good-token';
const JOB_ID = '00000000-0000-4000-8000-000000000001';

let server: Server;
let app: FastifyInstance;

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const good = req.headers.authorization === `Bearer ${GOOD}`;
    res.setHeader('content-type', 'application/json');
    if (url.pathname === '/auth/v1/user') {
      if (good) return res.writeHead(200).end(JSON.stringify({ id: 'user-1' }));
      return res.writeHead(403).end(JSON.stringify({ code: 403, error_code: 'bad_jwt' }));
    }
    if (good) {
      return res
        .writeHead(500)
        .end(JSON.stringify({ code: 'PGRST000', message: 'Could not connect to the database' }));
    }
    res.writeHead(401).end(JSON.stringify({ code: 'PGRST301', message: 'JWSError' }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('fake Supabase failed');
  app = buildApp({
    solverUrl: 'http://127.0.0.1:1',
    supabaseUrl: `http://127.0.0.1:${address.port}`,
    supabaseAnonKey: 'test-anon-key',
    tokenEncryptionKey: Buffer.alloc(32).toString('base64'),
  });
});

afterAll(async () => {
  await app.close();
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
});

function get(url: string, token: string) {
  return app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
}

describe('a token Supabase rejects answers 401, not 502 (#406)', () => {
  for (const url of [
    '/v1/me',
    `/v1/schedule-jobs/${JOB_ID}`,
    '/v1/schedule-jobs',
    '/v1/connections',
  ]) {
    it(`GET ${url}`, async () => {
      const response = await get(url, 'nonsense');
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ title: 'Unauthorized', status: 401 });
    });
  }

  it('POST /v1/events', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/events',
      headers: { authorization: 'Bearer undefined' },
      payload: {
        calendar_id: '00000000-0000-4000-8000-000000000101',
        title: 'Coffee',
        start_utc: '2026-10-01T09:00:00Z',
        end_utc: '2026-10-01T10:00:00Z',
        tz: 'Europe/Zagreb',
        all_day: false,
      },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('a real database failure still answers 502, with the cause logged (#406)', () => {
  for (const url of ['/v1/me', `/v1/schedule-jobs/${JOB_ID}`]) {
    it(`GET ${url}`, async () => {
      const errorSpy = vi.spyOn(app.log, 'error');
      try {
        const response = await get(url, GOOD);
        expect(response.statusCode).toBe(502);
        expect(response.json()).toMatchObject({ title: 'Database unavailable', status: 502 });
        expect(errorSpy).toHaveBeenCalledTimes(1);
        const logged = String(errorSpy.mock.calls[0]![0]);
        expect(logged).toContain('Could not connect to the database');
        expect(logged).toMatch(/request req-\w+/);
      } finally {
        errorSpy.mockRestore();
      }
    });
  }
});
