import { createServer } from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { seedCalendars } from '@kairos/db';
import { buildApp } from '../src/app.js';

// Port 1 is never listening, so the solver-unreachable paths are deterministic.
const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });

afterAll(async () => {
  await app.close();
});

describe('GET /health', () => {
  it('reports degraded, not ok, when the solver is unreachable', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);

    const body = response.json();
    expect(body.service).toBe('api');
    // NFR-9: failures are visible, never silent. A health check that returns ok while a
    // dependency is down is worse than no health check.
    expect(body.status).toBe('degraded');
    expect(body.dependencies.solver).toBe('unreachable');
  });

  it('reports the database as skipped when Supabase is not configured', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.json().dependencies.database).toBe('skipped');
  });

  it('reports the database as unreachable, and degrades, when Supabase is configured but unreachable', async () => {
    // Port 1 is never listening, same trick as the solver-unreachable app above.
    const supabaseApp = buildApp({
      solverUrl: 'http://127.0.0.1:1',
      supabaseUrl: 'http://127.0.0.1:1',
      supabaseAnonKey: 'test-anon-key',
    });
    try {
      const response = await supabaseApp.inject({ method: 'GET', url: '/health' });
      const body = response.json();
      expect(body.status).toBe('degraded');
      expect(body.dependencies.database).toBe('unreachable');
    } finally {
      await supabaseApp.close();
    }
  });

  it('reports the database as ok on a real table even when the PostgREST root 401s (#81)', async () => {
    // A live, healthy PostgREST project answers 401 at the bare /rest/v1/ root (no table
    // requested) but 200 on a known table with the same apikey — this double reproduces exactly
    // that split, so the regression is the path checkDatabase probes, not its error handling.
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname === '/rest/v1/app_user') {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end('[]');
      }
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'no table requested' }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('fake PostgREST root failed to bind');
    }

    const supabaseApp = buildApp({
      solverUrl: 'http://127.0.0.1:1',
      supabaseUrl: `http://127.0.0.1:${address.port}`,
      supabaseAnonKey: 'test-anon-key',
    });
    try {
      const response = await supabaseApp.inject({ method: 'GET', url: '/health' });
      expect(response.json().dependencies.database).toBe('ok');
    } finally {
      await supabaseApp.close();
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    }
  });
});

describe('GET /v1/calendars', () => {
  it('returns the seeded calendars', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/calendars' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toHaveLength(seedCalendars.length);
  });

  it('marks a mirrored provider calendar as not writable (SSD §6.6)', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/calendars' });
    const mirrored = response.json().data.find((c: { source: string }) => c.source === 'google');
    expect(mirrored.writable).toBe(false);
  });
});

describe('GET /v1/events', () => {
  const range = 'from=2026-09-01T00:00:00Z&to=2026-09-30T00:00:00Z';

  it('returns events overlapping the requested range', async () => {
    const response = await app.inject({ method: 'GET', url: `/v1/events?${range}` });
    expect(response.statusCode).toBe(200);

    const ids = response.json().data.map((event: { id: string }) => event.id);
    expect(ids).toContain('00000000-0000-4000-8000-000000000201'); // coffee, 10 Sep
    expect(ids).not.toContain('00000000-0000-4000-8000-000000000203'); // holiday, 1 Nov
  });

  it('always returns recurring series, whose occurrences the client expands', async () => {
    // The standup master ends on 7 Sep but recurs forever; a range far in the future must still
    // return it or the client has nothing to expand (FR-5).
    const response = await app.inject({
      method: 'GET',
      url: '/v1/events?from=2027-03-01T00:00:00Z&to=2027-03-08T00:00:00Z',
    });
    const ids = response.json().data.map((event: { id: string }) => event.id);
    expect(ids).toContain('00000000-0000-4000-8000-000000000202');
  });

  it('filters by calendar', async () => {
    const personal = seedCalendars[0]!.id;
    const response = await app.inject({
      method: 'GET',
      url: `/v1/events?${range}&calendar_id=${personal}`,
    });
    const sources = response.json().data.map((event: { calendar_id: string }) => event.calendar_id);
    expect(new Set(sources)).toEqual(new Set([personal]));
  });

  it('rejects a missing or unparseable range', async () => {
    const missing = await app.inject({ method: 'GET', url: '/v1/events' });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().code).toBe('validation_error');

    const unparseable = await app.inject({
      method: 'GET',
      url: '/v1/events?from=tuesday&to=friday',
    });
    expect(unparseable.statusCode).toBe(400);
    expect(unparseable.json().code).toBe('validation_error');
  });

  it('rejects an inverted range — well-formed dates, a different code from a malformed one', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/events?from=2026-09-30T00:00:00Z&to=2026-09-01T00:00:00Z',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('invalid_range');
  });
});

describe('POST /v1/schedule-jobs/validate', () => {
  it('returns 502 rather than a fabricated answer when the solver is down', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs/validate',
      payload: { objective: 'compact' },
    });
    expect(response.statusCode).toBe(502);
    expect(response.json().title).toBe('Solver unavailable');
  });
});
