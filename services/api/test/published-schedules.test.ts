import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadFixture, type SolveRequest } from '@kairos/contracts';
import { buildApp } from '../src/app.js';

// #456: a job's solution published as a versioned ICS feed. The solver double answers every job
// with two ranks, the second moving the exam a day later.
const request = loadFixture<SolveRequest>('solve-request.valid.json');

let solver: Server;
let solverUrl: string;

beforeAll(async () => {
  solver = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(req.method === 'POST' ? 202 : 200, { 'content-type': 'application/json' });
      if (req.method === 'POST') {
        return res.end(JSON.stringify({ job_id: 'solver-1', solver_version: '0.7.0' }));
      }
      const solution = (rank: number, day: string) => ({
        rank,
        score: rank,
        assignments: [
          {
            session_id: 'exam-maths',
            start: `${day}T06:00:00.000Z`,
            end: `${day}T08:00:00.000Z`,
            resource_id: 'hall',
          },
        ],
        explanation: { violations: [], most_valuable_relaxation: 'None needed.' },
      });
      res.end(
        JSON.stringify({
          job_id: 'solver-1',
          status: 'succeeded',
          progress: 1,
          solver_version: '0.7.0',
          solutions: [solution(1, '2026-09-08'), solution(2, '2026-09-09')],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => solver.listen(0, '127.0.0.1', resolve));
  const address = solver.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  solverUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise((resolve) => solver.close(resolve));
});

const names = { name: 'Mock exams', sessions: { 'exam-maths': 'Maths' }, rooms: { hall: 'Hall' } };

async function solvedJob(app: ReturnType<typeof buildApp>): Promise<string> {
  const { id } = (
    await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request })
  ).json().data;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const job = (await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${id}` })).json().data;
    if (job.status === 'succeeded') return id;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('job never succeeded');
}

function publish(app: ReturnType<typeof buildApp>, id: string, body: object) {
  return app.inject({ method: 'POST', url: `/v1/schedule-jobs/${id}/publish`, payload: body });
}

describe('POST /v1/schedule-jobs/{id}/publish (#456)', () => {
  it('publishes a rank as version 1, with the feed’s path', async () => {
    const app = buildApp({ solverUrl });
    try {
      const id = await solvedJob(app);
      const response = await publish(app, id, { rank: 1, ...names });
      expect(response.statusCode).toBe(201);
      const published = response.json().data;
      expect(published).toMatchObject({
        job_id: id,
        rank: 1,
        version: 1,
        name: 'Mock exams',
        revoked_at: null,
      });
      expect(published.ics_feed_token).toMatch(/^[0-9a-f]{64}$/);
      expect(published.feed_path).toBe(`/v1/feeds/${published.ics_feed_token}.ics`);
    } finally {
      await app.close();
    }
  });

  it('refuses a body without a rank or with names that are not text', async () => {
    const app = buildApp({ solverUrl });
    try {
      const id = await solvedJob(app);
      for (const body of [
        { ...names },
        { ...names, rank: 0 },
        { ...names, rank: 1.5 },
        { rank: 1, sessions: 'Maths' },
        { rank: 1, sessions: { 'exam-maths': 3 } },
        { rank: 1, sessions: {}, rooms: [] },
        { rank: 1, sessions: {}, name: 7 },
      ]) {
        const response = await publish(app, id, body);
        expect(response.statusCode, JSON.stringify(body)).toBe(400);
        expect(response.json().code).toBe('validation_error');
      }
    } finally {
      await app.close();
    }
  });

  it('answers 400 for a rank the job does not have, 404 for no such job', async () => {
    const app = buildApp({ solverUrl });
    try {
      const id = await solvedJob(app);
      expect((await publish(app, id, { rank: 3, ...names })).statusCode).toBe(400);
      for (const other of ['00000000-0000-4000-8000-000000000000', 'not-a-uuid']) {
        expect((await publish(app, other, { rank: 1, ...names })).statusCode, other).toBe(404);
      }
    } finally {
      await app.close();
    }
  });
});

describe('GET /v1/feeds/{token}.ics (#456)', () => {
  it('serves the newest version signed out, and an earlier one by its number', async () => {
    const app = buildApp({ solverUrl });
    try {
      const id = await solvedJob(app);
      const first = (await publish(app, id, { rank: 1, ...names })).json().data;
      const second = (await publish(app, id, { rank: 2, ...names })).json().data;
      expect(second).toMatchObject({ version: 2, ics_feed_token: first.ics_feed_token });

      const latest = await app.inject({ method: 'GET', url: first.feed_path });
      expect(latest.statusCode).toBe(200);
      expect(latest.headers['content-type']).toBe('text/calendar; charset=utf-8');
      expect(latest.body).toContain('X-WR-CALNAME:Mock exams\r\n');
      expect(latest.body).toContain('DTSTART:20260909T060000Z\r\n');
      expect(latest.body).toContain('SUMMARY:Maths\r\nLOCATION:Hall\r\n');
      expect(latest.body).toContain('SEQUENCE:1\r\n');

      const earlier = await app.inject({ method: 'GET', url: `${first.feed_path}?version=1` });
      expect(earlier.body).toContain('DTSTART:20260908T060000Z\r\n');
      expect(earlier.body).toContain('SEQUENCE:0\r\n');

      const listed = await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${id}/published` });
      expect(listed.json().data.map((row: { version: number }) => row.version)).toEqual([2, 1]);
    } finally {
      await app.close();
    }
  });

  it('answers 404 for an unknown token, a missing version and a path without .ics', async () => {
    const app = buildApp({ solverUrl });
    try {
      const id = await solvedJob(app);
      const { ics_feed_token: token } = (await publish(app, id, { rank: 1, ...names })).json().data;
      for (const url of [
        `/v1/feeds/${'0'.repeat(64)}.ics`,
        `/v1/feeds/${token}.ics?version=2`,
        `/v1/feeds/${token}`,
      ]) {
        expect((await app.inject({ method: 'GET', url })).statusCode, url).toBe(404);
      }
      const bad = await app.inject({ method: 'GET', url: `/v1/feeds/${token}.ics?version=x` });
      expect(bad.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('stops serving a withdrawn feed; the next publish has a new token', async () => {
    const app = buildApp({ solverUrl });
    try {
      const id = await solvedJob(app);
      const first = (await publish(app, id, { rank: 1, ...names })).json().data;
      const revoked = await app.inject({ method: 'DELETE', url: `/v1/schedule-jobs/${id}/feed` });
      expect(revoked.statusCode).toBe(204);
      expect((await app.inject({ method: 'GET', url: first.feed_path })).statusCode).toBe(404);

      const next = (await publish(app, id, { rank: 1, ...names })).json().data;
      expect(next.version).toBe(2);
      expect(next.ics_feed_token).not.toBe(first.ics_feed_token);
      expect((await app.inject({ method: 'GET', url: next.feed_path })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('needs a bearer token to publish, list or withdraw, but none to read a feed', async () => {
    const app = buildApp({
      solverUrl,
      supabaseUrl: 'http://127.0.0.1:1',
      supabaseAnonKey: 'anon',
    });
    try {
      const job = '00000000-0000-4000-8000-000000000000';
      for (const [method, url] of [
        ['POST', `/v1/schedule-jobs/${job}/publish`],
        ['GET', `/v1/schedule-jobs/${job}/published`],
        ['DELETE', `/v1/schedule-jobs/${job}/feed`],
        ['GET', '/v1/published-schedules'],
      ] as const) {
        const response = await app.inject({
          method,
          url,
          payload: method === 'POST' ? { rank: 1, ...names } : undefined,
        });
        expect(response.statusCode, `${method} ${url}`).toBe(401);
      }
      // Signed out, the feed reaches the database (here, nothing listening): 502, not 401.
      const feed = await app.inject({ method: 'GET', url: `/v1/feeds/${'0'.repeat(64)}.ics` });
      expect(feed.statusCode).toBe(502);
    } finally {
      await app.close();
    }
  });
});

describe('GET /v1/published-schedules (#503)', () => {
  it('lists each live feed once, by name, as its newest version', async () => {
    const app = buildApp({ solverUrl });
    try {
      const first = await solvedJob(app);
      await publish(app, first, { rank: 1, ...names });
      await publish(app, first, { rank: 2, ...names, name: 'Mock exams, moved' });
      const unnamed = await solvedJob(app);
      await publish(app, unnamed, { rank: 1, ...names, name: '  ' });
      const withdrawn = await solvedJob(app);
      await publish(app, withdrawn, { rank: 1, ...names });
      await app.inject({ method: 'DELETE', url: `/v1/schedule-jobs/${withdrawn}/feed` });

      const response = await app.inject({ method: 'GET', url: '/v1/published-schedules' });
      expect(response.statusCode).toBe(200);
      const feeds = response.json().data as { job_id: string; version: number; name: unknown }[];
      expect(feeds.map(({ job_id, version, name }) => [job_id, version, name])).toEqual([
        [unnamed, 1, null],
        [first, 2, 'Mock exams, moved'],
      ]);
      expect(feeds[0]).toHaveProperty('feed_path');
    } finally {
      await app.close();
    }
  });
});
