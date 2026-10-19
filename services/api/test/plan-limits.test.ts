import { createServer, type Server } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCalendars, type ActiveSubscription } from '@kairos/db';
import { loadFixture, type SolveRequest } from '@kairos/contracts';
import { buildApp } from '../src/app.js';
import { participantCount } from '../src/entitlements.js';

// #712: §9.2's limits, refused by the server against the caller's plan (ADR-034), with
// `planLimits` on; every other suite runs with it off, as production does until it is switched
// on. Dev mode's caller is Free unless `subscriptions` gives them a plan. The solver double never
// answers unless `answering` is set, so a job dev mode starts solving stays `running` for the
// whole test.
const request = loadFixture<SolveRequest>('solve-request.valid.json');
const personal: ActiveSubscription = {
  plan: 'personal',
  source: 'manual',
  renews_at: null,
  ends_at: null,
  group_id: null,
};

let solver: Server;
let solverUrl: string;
let answering = false;

beforeAll(async () => {
  solver = createServer((req, res) => {
    if (!answering) return;
    req.resume();
    req.on('end', () => {
      res.writeHead(req.method === 'POST' ? 202 : 200, { 'content-type': 'application/json' });
      if (req.method === 'POST') {
        return res.end(JSON.stringify({ job_id: 'solver-1', solver_version: '0.7.0' }));
      }
      res.end(
        JSON.stringify({
          job_id: 'solver-1',
          status: 'succeeded',
          progress: 1,
          solver_version: '0.7.0',
          solutions: [
            {
              rank: 1,
              score: 1,
              assignments: [
                {
                  session_id: 'exam-maths',
                  start: '2026-09-08T06:00:00.000Z',
                  end: '2026-09-08T08:00:00.000Z',
                  resource_id: 'hall',
                },
              ],
              explanation: { violations: [], most_valuable_relaxation: 'None needed.' },
            },
          ],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => solver.listen(0, '127.0.0.1', resolve));
  const address = solver.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  solverUrl = `http://127.0.0.1:${address.port}`;
});

const apps: ReturnType<typeof buildApp>[] = [];
function appWith(subscriptions: ActiveSubscription[] = []) {
  const app = buildApp({ solverUrl, planLimits: true, subscriptions });
  apps.push(app);
  return app;
}

afterAll(async () => {
  await Promise.all(apps.map((app) => app.close()));
  solver.closeAllConnections();
  await new Promise((resolve) => solver.close(resolve));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function withPeople(count: number): SolveRequest {
  const participants = Array.from({ length: count }, (_, index) => ({ id: `p${index}` }));
  return { ...request, participants } as SolveRequest;
}

describe('participantCount', () => {
  it("counts the request's participants, and nothing for a body without them", () => {
    expect(participantCount(withPeople(11))).toBe(11);
    expect(participantCount({})).toBe(0);
  });
});

describe('KAIROS_PLAN_LIMITS (#712)', () => {
  it('refuses nothing while it is off', async () => {
    const app = buildApp({ solverUrl });
    apps.push(app);
    const response = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs?solve=false',
      payload: withPeople(30),
    });
    expect(response.statusCode).toBe(201);
  });
});

describe('a job over the plan’s people (#712)', () => {
  it('refuses Free an 11th person, as a draft or a solve', async () => {
    const app = appWith();
    for (const url of ['/v1/schedule-jobs', '/v1/schedule-jobs?solve=false']) {
      const response = await app.inject({ method: 'POST', url, payload: withPeople(11) });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        code: 'plan_limit_participants_per_job',
        detail: 'Free plan: 10 people a job',
      });
    }
    const ten = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs?solve=false',
      payload: withPeople(10),
    });
    expect(ten.statusCode).toBe(201);
  });

  it('gives Personal 25 people and refuses the 26th', async () => {
    const app = appWith([personal]);
    const post = (count: number) =>
      app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs?solve=false',
        payload: withPeople(count),
      });
    expect((await post(25)).statusCode).toBe(201);
    const over = await post(26);
    expect(over.statusCode).toBe(403);
    expect(over.json().detail).toBe('Personal plan: 25 people a job');
  });

  it('keeps a job saved on a bigger plan readable, but neither edited over the limit nor solved', async () => {
    const subscriptions = [personal];
    const app = appWith(subscriptions);
    const saved = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs?solve=false',
      payload: withPeople(20),
    });
    const id = saved.json().data.id as string;

    subscriptions.length = 0; // the plan lapses: Free again
    expect((await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${id}` })).statusCode).toBe(
      200,
    );
    const edit = await app.inject({
      method: 'PATCH',
      url: `/v1/schedule-jobs/${id}`,
      payload: { spec: withPeople(12) },
    });
    expect(edit.json().code).toBe('plan_limit_participants_per_job');
    const solve = await app.inject({ method: 'POST', url: `/v1/schedule-jobs/${id}/solve` });
    expect(solve.json().code).toBe('plan_limit_participants_per_job');

    // Brought within the limit, it is the person's to edit and solve again.
    const fitted = await app.inject({
      method: 'PATCH',
      url: `/v1/schedule-jobs/${id}`,
      payload: { spec: withPeople(10) },
    });
    expect(fitted.statusCode).toBe(200);
  });
});

describe('active jobs (#712)', () => {
  it('refuses Free a second job being solved, but not a draft', async () => {
    const app = appWith();
    const first = await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request });
    expect(first.statusCode).toBe(202);

    const second = await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request });
    expect(second.statusCode).toBe(403);
    expect(second.json()).toMatchObject({
      code: 'plan_limit_active_jobs',
      detail: 'Free plan: 1 job solved at a time',
    });

    const draft = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs?solve=false',
      payload: request,
    });
    expect(draft.statusCode).toBe(201);
    const solve = await app.inject({
      method: 'POST',
      url: `/v1/schedule-jobs/${draft.json().data.id}/solve`,
    });
    expect(solve.json().code).toBe('plan_limit_active_jobs');
  });

  it('lets Personal solve several at once', async () => {
    const app = appWith([personal]);
    for (let job = 0; job < 3; job += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/schedule-jobs',
        payload: request,
      });
      expect(response.statusCode).toBe(202);
    }
  });
});

/** A fake iCloud that accepts any Apple ID and finds one empty calendar. */
function icloud() {
  const home = 'https://p42-caldav.icloud.com/123456/calendars/';
  const multistatus = (inner: string) =>
    new Response(
      `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${inner}</d:multistatus>`,
      { status: 207 },
    );
  return vi.fn((url: string, init: RequestInit) => {
    if (init.method === 'PROPFIND' && url === 'https://caldav.icloud.com/') {
      return Promise.resolve(
        multistatus(
          '<d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/123456/principal/</d:href></d:current-user-principal></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>',
        ),
      );
    }
    if (init.method === 'PROPFIND' && url.endsWith('/123456/principal/')) {
      return Promise.resolve(
        multistatus(
          `<d:response><d:href>/123456/principal/</d:href><d:propstat><d:prop><c:calendar-home-set><d:href>${home}</d:href></c:calendar-home-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
        ),
      );
    }
    if (init.method === 'PROPFIND' && url === home) {
      return Promise.resolve(
        multistatus(
          '<d:response><d:href>/123456/calendars/home/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Home</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>',
        ),
      );
    }
    if (init.method === 'REPORT')
      return Promise.resolve(multistatus('<d:sync-token>t</d:sync-token>'));
    return Promise.resolve(new Response('unexpected', { status: 500 }));
  });
}

describe('connected accounts (#712)', () => {
  const connect = (app: ReturnType<typeof buildApp>, username: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/connections/caldav',
      payload: { username, password: 'abcd-efgh-ijkl-mnop' },
    });

  it('refuses Free a third account, but reconnects one it has', async () => {
    vi.stubGlobal('fetch', icloud());
    const app = appWith();
    expect((await connect(app, 'one@icloud.com')).statusCode).toBe(201);
    expect((await connect(app, 'two@icloud.com')).statusCode).toBe(201);

    const third = await connect(app, 'three@icloud.com');
    expect(third.statusCode).toBe(403);
    expect(third.json()).toMatchObject({
      code: 'plan_limit_connected_accounts',
      detail: 'Free plan: 2 connected accounts',
    });
    expect((await connect(app, 'two@icloud.com')).statusCode).toBe(201);
    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(listed.json().data).toHaveLength(2);
  });

  it('counts no disconnected account', async () => {
    vi.stubGlobal('fetch', icloud());
    const app = appWith();
    await connect(app, 'one@icloud.com');
    const two = await connect(app, 'two@icloud.com');
    await app.inject({ method: 'DELETE', url: `/v1/connections/${two.json().data.id}` });
    expect((await connect(app, 'three@icloud.com')).statusCode).toBe(201);
  });

  it('gives Personal unlimited accounts', async () => {
    vi.stubGlobal('fetch', icloud());
    const app = appWith([personal]);
    for (const name of ['one', 'two', 'three', 'four']) {
      expect((await connect(app, `${name}@icloud.com`)).statusCode).toBe(201);
    }
  });
});

describe('§9.3: never paywalled (#712)', () => {
  it('answers a link, serves a feed and exports for a Free user at every limit', async () => {
    const app = appWith();
    answering = true;
    const solved = await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request });
    const id = solved.json().data.id as string;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const job = (await app.inject({ method: 'GET', url: `/v1/schedule-jobs/${id}` })).json().data;
      if (job.status === 'succeeded') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const published = await app.inject({
      method: 'POST',
      url: `/v1/schedule-jobs/${id}/publish`,
      payload: { rank: 1, name: 'Mock exams', sessions: {}, rooms: {} },
    });
    answering = false;

    // Free's one job being solved is taken, so nothing below may read the plan and refuse.
    const running = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs',
      payload: request,
    });
    expect(running.statusCode).toBe(202);
    expect(
      (await app.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: request })).statusCode,
    ).toBe(403);

    const feed = await app.inject({ method: 'GET', url: published.json().data.feed_path });
    expect(feed.statusCode).toBe(200);

    // A link closes at its job's horizon, and the fixture's is past: a draft that starts tomorrow.
    const day = 24 * 60 * 60 * 1000;
    const start = Math.ceil(Date.now() / day) * day;
    const linked = await app.inject({
      method: 'POST',
      url: '/v1/schedule-jobs?solve=false',
      payload: {
        ...request,
        horizon: {
          start: new Date(start).toISOString(),
          end: new Date(start + 5 * day).toISOString(),
          tz: 'Europe/Zagreb',
        },
      },
    });
    const { token } = (
      await app.inject({
        method: 'POST',
        url: `/v1/schedule-jobs/${linked.json().data.id}/availability-links`,
        payload: { name: 'Mock exams', window: { start: '08:00', end: '20:00' } },
      })
    ).json().data;
    const slots = Buffer.alloc(30).toString('base64');
    const answer = await app.inject({
      method: 'POST',
      url: `/v1/availability/${token}/responses`,
      payload: { respondent_label: 'Ana', slots },
    });
    expect(answer.statusCode).toBe(201);

    const exported = await app.inject({
      method: 'GET',
      url: `/v1/calendars/${seedCalendars[0]!.id}/ics`,
    });
    expect(exported.statusCode).toBe(200);
  });
});

describe('a third Google account on Free (#712)', () => {
  it('redirects the browser with the refusal’s code, and stores nothing', async () => {
    const app = buildApp({
      solverUrl,
      planLimits: true,
      googleOAuth: {
        clientId: 'client-id',
        clientSecret: 'client-secret',
        redirectUri: 'http://127.0.0.1:3001/v1/connections/google/callback',
      },
    });
    apps.push(app);
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    async function connect(email: string) {
      const started = await app.inject({
        method: 'POST',
        url: '/v1/connections/google/start',
        payload: { redirect_to: 'kairos://settings/accounts' },
      });
      const state = new URL(started.json().data.url as string).searchParams.get('state')!;
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }))
          .mockResolvedValueOnce(
            json({ items: [{ id: email, summary: 'Work', accessRole: 'owner', primary: true }] }),
          )
          .mockResolvedValue(json({ items: [], nextSyncToken: 'sync-1' })),
      );
      const callback = await app.inject({
        method: 'GET',
        url: `/v1/connections/google/callback?code=auth-code&state=${state}`,
      });
      await new Promise((resolve) => setTimeout(resolve, 20)); // the first sync, after the answer
      return callback.headers.location;
    }

    expect(await connect('one@gmail.com')).toBe('kairos://settings/accounts?status=connected');
    expect(await connect('two@gmail.com')).toBe('kairos://settings/accounts?status=connected');
    expect(await connect('three@gmail.com')).toBe(
      'kairos://settings/accounts?status=failed&code=plan_limit_connected_accounts',
    );
    const listed = await app.inject({ method: 'GET', url: '/v1/connections' });
    expect(listed.json().data).toHaveLength(2);
  });
});
