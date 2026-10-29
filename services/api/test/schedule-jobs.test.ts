import { createServer, type Server } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createInMemoryScheduleJobStore, type QueuedJob, type ScheduleJobStore } from '@kairos/db';
import { loadFixture, type SolveRequest, type SolveResult } from '@kairos/contracts';
import { buildApp, toPublicJob } from '../src/app.js';
import {
  INTERRUPTED_ERROR,
  MAX_FREE_WAIT_MS,
  SOLVER_UNREACHABLE_ERROR,
  STALE_RUNNING_MS,
  nextJob,
  runQueuedScheduleJobs,
  startScheduleWorker,
} from '../src/schedule-worker.js';

// #360: a job is queued by the API and run by the worker against the solver's SSD §6.5 surface.
// This double answers POST /solve with an id and GET /solve/{id} with whatever `next` says.
const request = loadFixture<SolveRequest>('solve-request.valid.json');

let next: Omit<SolveResult, 'job_id'> = {
  status: 'succeeded',
  progress: 1,
  solver_version: '0.2.0',
  solutions: [
    {
      rank: 1,
      score: 4,
      assignments: [
        {
          session_id: 'exam-maths',
          start: '2026-09-08T06:00:00.000Z',
          end: '2026-09-08T08:00:00.000Z',
        },
      ],
      explanation: { violations: [], most_valuable_relaxation: 'None needed.' },
    },
  ],
};
const received: unknown[] = [];

let solver: Server;
let solverUrl: string;

beforeAll(async () => {
  solver = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      res.writeHead(req.method === 'POST' ? 202 : 200, { 'content-type': 'application/json' });
      if (req.method === 'POST' && req.url === '/solve') {
        received.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        return res.end(JSON.stringify({ job_id: 'solver-1', solver_version: '0.2.0' }));
      }
      res.end(JSON.stringify({ job_id: 'solver-1', ...next }));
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

afterEach(() => {
  received.length = 0;
});

async function settled(app: ReturnType<typeof buildApp>, id: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${id}` });
    const job = response.json().data;
    if (job.status !== 'queued' && job.status !== 'running') return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('job never finished');
}

describe('POST /v1/schedule-jobs (#360)', () => {
  it('answers 202 with a queued job, then the job runs to its solutions', async () => {
    const app = buildApp({ solverUrl });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs',
        payload: request,
      });
      expect(response.statusCode).toBe(202);
      const queued = response.json().data;
      expect(queued).toMatchObject({ status: 'queued', progress: 0, solver_version: null });

      const job = await settled(app, queued.id);
      expect(job).toMatchObject({
        id: queued.id,
        status: 'succeeded',
        progress: 1,
        solver_version: '0.2.0',
        error: null,
        spec: request,
        solutions: next.solutions,
      });
      expect(received).toEqual([request]);
    } finally {
      await app.close();
    }
  });

  it('refuses a body that is not a request object', async () => {
    const app = buildApp({ solverUrl });
    try {
      for (const payload of [[request], 'text']) {
        const response = await app.inject({
          method: 'POST',
          url: '/v1/schedule-jobs',
          headers: { 'content-type': 'application/json' },
          payload: JSON.stringify(payload),
        });
        expect(response.statusCode).toBe(400);
        expect(response.json().code).toBe('validation_error');
      }
    } finally {
      await app.close();
    }
  });

  it("records an infeasible job with the solver's reason and no solutions", async () => {
    const app = buildApp({ solverUrl });
    const saved = next;
    next = {
      status: 'infeasible',
      progress: 1,
      solver_version: '0.2.0',
      solutions: [],
      error: 'CP-SAT proved no schedule satisfies every hard constraint.',
    };
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs',
        payload: request,
      });
      const job = await settled(app, response.json().data.id);
      expect(job).toMatchObject({
        status: 'infeasible',
        error: 'CP-SAT proved no schedule satisfies every hard constraint.',
        solutions: [],
      });
    } finally {
      next = saved;
      await app.close();
    }
  });

  it('fails the job, saying so, when the solver cannot be reached', async () => {
    // Port 1 is never listening.
    const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs',
        payload: request,
      });
      const job = await settled(app, response.json().data.id);
      expect(job).toMatchObject({ status: 'failed', error: SOLVER_UNREACHABLE_ERROR });
    } finally {
      await app.close();
    }
  });

  it('needs a bearer token once Supabase is configured', async () => {
    const app = buildApp({
      solverUrl,
      supabaseUrl: 'http://127.0.0.1:1',
      supabaseAnonKey: 'anon',
    });
    try {
      for (const [method, url] of [
        ['POST', '/v1/schedule-jobs'],
        ['GET', '/v1/schedule-jobs'],
        ['GET', '/v1/schedule-jobs/00000000-0000-4000-8000-000000000000'],
      ] as const) {
        const response = await app.inject({
          method,
          url,
          payload: method === 'POST' ? request : undefined,
        });
        expect(response.statusCode, `${method} ${url}`).toBe(401);
      }
    } finally {
      await app.close();
    }
  });
});

describe('GET /v1/schedule-jobs and /v1/schedule-jobs/{id} (#360)', () => {
  it('lists jobs newest first, without spec or solutions', async () => {
    const app = buildApp({ solverUrl });
    try {
      const first = (
        await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request })
      ).json().data;
      const second = (
        await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request })
      ).json().data;
      await settled(app, second.id);
      const jobs = (await app.inject({ method: 'GET', url: '/v1/schedule-jobs' })).json().data;
      expect(jobs.map((job: { id: string }) => job.id)).toEqual([second.id, first.id]);
      expect(jobs[0]).not.toHaveProperty('spec');
      expect(jobs[0]).not.toHaveProperty('solutions');
      expect(jobs[0]).toHaveProperty('progress');
    } finally {
      await app.close();
    }
  });

  it('answers 404 for no such job, and for an id that is not one', async () => {
    const app = buildApp({ solverUrl });
    try {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'not-a-uuid']) {
        const response = await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${id}` });
        expect(response.statusCode, id).toBe(404);
      }
    } finally {
      await app.close();
    }
  });
});

describe('draft jobs, edited and solved again in place (#469)', () => {
  it('saves a draft without solving it, edits it, then solves it as revision 2', async () => {
    const app = buildApp({ solverUrl });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs?solve=false',
        payload: request,
      });
      expect(created.statusCode).toBe(201);
      const draft = created.json().data;
      expect(draft).toMatchObject({ status: 'draft', revision: 1, progress: 0 });
      expect(received).toEqual([]);

      const edited = { ...request, objectives: [] };
      const patched = await app.inject({
        method: 'PATCH',
        url: `/v1/schedule-jobs/${draft.id}`,
        payload: { spec: edited },
      });
      expect(patched.statusCode).toBe(200);
      expect(patched.json().data).toMatchObject({ id: draft.id, status: 'draft' });

      const solving = await app.inject({
        method: 'POST',
        url: `/v1/schedule-jobs/${draft.id}/solve`,
      });
      expect(solving.statusCode).toBe(202);
      expect(solving.json().data).toMatchObject({ id: draft.id, status: 'queued', revision: 2 });

      const job = await settled(app, draft.id);
      expect(job).toMatchObject({ status: 'succeeded', spec: edited, solutions: next.solutions });
      expect(received).toEqual([edited]);
    } finally {
      await app.close();
    }
  });

  it('solves a finished job again under the same id, after an edit', async () => {
    const app = buildApp({ solverUrl });
    try {
      const first = (
        await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request })
      ).json().data;
      await settled(app, first.id);
      await app.inject({
        method: 'PATCH',
        url: `/v1/schedule-jobs/${first.id}`,
        payload: { spec: request },
      });
      const draft = (
        await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${first.id}` })
      ).json().data;
      expect(draft).toMatchObject({ status: 'draft', solutions: next.solutions });

      await app.inject({ method: 'POST', url: `/v1/schedule-jobs/${first.id}/solve` });
      expect(await settled(app, first.id)).toMatchObject({ status: 'succeeded', revision: 2 });
      const list = (await app.inject({ method: 'GET', url: '/v1/schedule-jobs' })).json().data;
      expect(list).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('answers 409 while the job is queued or running', async () => {
    const app = buildApp({ solverUrl });
    try {
      const job = (
        await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request })
      ).json().data;
      // Straight after the POST, before the solver double has answered.
      const edit = await app.inject({
        method: 'PATCH',
        url: `/v1/schedule-jobs/${job.id}`,
        payload: { spec: request },
      });
      const solve = await app.inject({ method: 'POST', url: `/v1/schedule-jobs/${job.id}/solve` });
      expect([edit.statusCode, solve.statusCode]).toEqual([409, 409]);
      expect(solve.json()).toMatchObject({ status: 409 });
      await settled(app, job.id);
    } finally {
      await app.close();
    }
  });

  it('answers 400 for an edit without a spec object, and 404 for no such job', async () => {
    const app = buildApp({ solverUrl });
    try {
      const draft = (
        await app.inject({ method: 'POST', url: '/v1/schedule-jobs?solve=false', payload: request })
      ).json().data;
      const bad = await app.inject({
        method: 'PATCH',
        url: `/v1/schedule-jobs/${draft.id}`,
        payload: request,
      });
      expect(bad.statusCode).toBe(400);
      const missing = '00000000-0000-4000-8000-000000000000';
      for (const call of [
        { method: 'PATCH' as const, url: `/v1/schedule-jobs/${missing}`, payload: { spec: {} } },
        { method: 'POST' as const, url: `/v1/schedule-jobs/${missing}/solve` },
        { method: 'POST' as const, url: '/v1/schedule-jobs/not-a-uuid/solve' },
      ]) {
        expect((await app.inject(call)).statusCode).toBe(404);
      }
    } finally {
      await app.close();
    }
  });
});

describe('a running job’s progress (#415)', () => {
  const started = '2026-10-01T10:00:00.000Z';
  const running = {
    id: '00000000-0000-4000-8000-000000000000',
    status: 'running' as const,
    revision: 1,
    solver_version: null,
    error: null,
    created_at: started,
    started_at: started,
    finished_at: null,
  };

  it('counts against #413’s 40 s solve, reaching its cap only at the end', () => {
    const at = (seconds: number) => toPublicJob(running, Date.parse(started) + seconds * 1000);
    expect(at(20).progress).toBeCloseTo(0.5);
    expect(at(36).progress).toBeCloseTo(0.9);
    expect(at(40).progress).toBe(0.95);
  });
});

describe('runQueuedScheduleJobs (#360)', () => {
  it('fails a job a restart left running, and runs what is still queued', async () => {
    const store = createInMemoryScheduleJobStore();
    const stale = await store.createJob(request as unknown as Record<string, unknown>);
    await store.claimNextQueued();
    const queued = await store.createJob(request as unknown as Record<string, unknown>);

    await runQueuedScheduleJobs(
      store,
      solverUrl,
      undefined,
      () => Date.now() + STALE_RUNNING_MS + 1,
    );

    expect(await store.getJob(stale.id)).toMatchObject({
      status: 'failed',
      error: INTERRUPTED_ERROR,
    });
    expect((await store.getJob(queued.id))?.status).toBe('succeeded');
  });
});

describe('the priority queue (#724, SSD §9.2)', () => {
  const now = Date.parse('2026-10-29T12:00:00Z');
  const queuedAt = (secondsAgo: number) => new Date(now - secondsAgo * 1000).toISOString();
  const job = (id: string, secondsAgo: number, plans: QueuedJob['plans'] = []): QueuedJob => ({
    id,
    created_at: queuedAt(secondsAgo),
    plans,
  });

  it('claims an Organisation job ahead of three Free ones queued before it', () => {
    const queue = [
      job('free-1', 30),
      job('free-2', 20),
      job('free-3', 10),
      job('org', 5, ['organisation']),
    ];
    expect(nextJob(queue, now).id).toBe('org');
  });

  it('serves each tier first come, first served', () => {
    expect(nextJob([job('free-1', 30), job('free-2', 20)], now).id).toBe('free-1');
    const paid = [job('inst', 30, ['institution']), job('org', 20, ['organisation'])];
    expect(nextJob(paid, now).id).toBe('inst');
  });

  it('gives Personal and Lifetime no priority: §9.2 lists it under Organisation', () => {
    const queue = [
      job('free', 30),
      job('personal', 20, ['personal']),
      job('lifetime', 10, ['lifetime']),
    ];
    expect(nextJob(queue, now).id).toBe('free');
  });

  it('lets a Free job past the longest wait go ahead of a paid one', () => {
    const waited = MAX_FREE_WAIT_MS / 1000 + 1;
    const queue = [job('free-old', waited), job('free', 30), job('org', 5, ['organisation'])];
    expect(nextJob(queue, now).id).toBe('free-old');
  });
});

describe('the worker, woken on submit (#807)', () => {
  it('is told when a job is queued, not when a draft is saved', async () => {
    let queued = 0;
    const app = buildApp({ solverUrl, onJobQueued: () => (queued += 1) });
    try {
      const draft = await app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs?solve=false',
        payload: request,
      });
      expect(queued).toBe(0);
      await app.inject({ method: 'POST', url: `/v1/schedule-jobs/${draft.json().data.id}/solve` });
      expect(queued).toBe(1);
      await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request });
      expect(queued).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('runs a pass when woken, and otherwise only every interval', async () => {
    vi.useFakeTimers();
    let passes = 0;
    const store = {
      failStaleRunning: async () => 0,
      claimNextQueued: async () => {
        passes += 1;
        return undefined;
      },
    } as unknown as ScheduleJobStore;
    const worker = startScheduleWorker({ store, solverUrl, intervalMs: 30_000 });
    try {
      await vi.advanceTimersByTimeAsync(29_000);
      expect(passes).toBe(0);
      worker.wake();
      await vi.advanceTimersByTimeAsync(0);
      expect(passes).toBe(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(passes).toBe(2);
    } finally {
      worker.stop();
      vi.useRealTimers();
    }
  });

  it('runs one more pass for a wake that comes during a pass', async () => {
    let release = () => {};
    let passes = 0;
    const store = {
      failStaleRunning: async () => 0,
      claimNextQueued: async () => {
        passes += 1;
        if (passes === 1) await new Promise<void>((resolve) => (release = resolve));
        return undefined;
      },
    } as unknown as ScheduleJobStore;
    const worker = startScheduleWorker({ store, solverUrl, intervalMs: 60_000 });
    try {
      worker.wake();
      await new Promise((resolve) => setTimeout(resolve, 0));
      worker.wake();
      worker.wake();
      expect(passes).toBe(1);
      release();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(passes).toBe(2);
    } finally {
      worker.stop();
    }
  });
});
