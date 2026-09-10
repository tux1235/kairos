import { afterAll, describe, expect, it } from 'vitest';
import { seedUser } from '@kairos/db';
import { buildApp } from '../src/app.js';

const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });

afterAll(async () => {
  await app.close();
});

describe('GET /v1/me (dev store, Supabase unconfigured)', () => {
  it("returns the caller's profile, no bearer token required in dev mode", async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/me' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual(seedUser);
  });
});

describe('GET /v1/me, Supabase configured', () => {
  // Port 1 is never listening; the request fails on the missing bearer token before any network
  // call happens, so an unreachable Supabase project doesn't affect the result — same trick as
  // events-write.test.ts's auth-requirement suite.
  const authApp = buildApp({
    solverUrl: 'http://127.0.0.1:1',
    supabaseUrl: 'http://127.0.0.1:1',
    supabaseAnonKey: 'test-anon-key',
  });

  afterAll(async () => {
    await authApp.close();
  });

  it('rejects a request without a bearer token', async () => {
    const response = await authApp.inject({ method: 'GET', url: '/v1/me' });
    expect(response.statusCode).toBe(401);
  });
});
