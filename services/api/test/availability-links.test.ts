import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

// #457: availability links, in dev mode (in-memory stores, no auth). The job's horizon starts
// tomorrow and runs five days, so the default expiry (the horizon's end) is in the future. The
// solver is unreachable: a link needs a job, not a solved one.
const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date(Math.ceil(Date.now() / DAY_MS) * DAY_MS);
const horizon = {
  start: start.toISOString(),
  end: new Date(start.getTime() + 5 * DAY_MS).toISOString(),
  tz: 'Europe/Zagreb',
};
const spec = {
  horizon,
  sessions: [{ id: 'retro', duration_minutes: 60, participants: [] }],
  participants: [],
  objective: { kind: 'min_violations' },
};
/** Five days of 30-minute slots: 240 bits, 30 bytes. */
const empty = Buffer.alloc(30).toString('base64');
const someBusy = Buffer.from([0x80, ...Array(29).fill(0)]).toString('base64');

function app(options: Parameters<typeof buildApp>[0] = {}) {
  return buildApp({
    solverUrl: 'http://127.0.0.1:1',
    linkBaseUrl: 'https://web.example/',
    ...options,
  });
}

async function job(server: ReturnType<typeof buildApp>): Promise<string> {
  return (await server.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: spec })).json()
    .data.id;
}

async function link(server: ReturnType<typeof buildApp>, jobId: string, body: object = {}) {
  return server.inject({
    method: 'POST',
    url: `/v1/schedule-jobs/${jobId}/availability-links`,
    payload: { name: 'Team retro', window: { start: '08:00', end: '20:00' }, ...body },
  });
}

describe('POST /v1/schedule-jobs/{id}/availability-links (#457)', () => {
  it('makes a link with its token, URL and the horizon’s end as its expiry', async () => {
    const server = app();
    const response = await link(server, await job(server));
    expect(response.statusCode).toBe(201);
    const created = response.json().data;
    expect(created).toMatchObject({
      job_name: 'Team retro',
      window: { start: '08:00', end: '20:00' },
      slot_minutes: 30,
      expires_at: horizon.end,
      path: `/availability/${created.token}`,
      url: `https://web.example/availability/${created.token}`,
    });
    expect(created.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('answers url null when no web base URL is configured', async () => {
    const server = buildApp({ solverUrl: 'http://127.0.0.1:1' });
    const created = (await link(server, await job(server))).json().data;
    expect(created.url).toBeNull();
  });

  it.each([
    [{ name: '' }],
    [{ window: { start: '20:00', end: '08:00' } }],
    [{ window: { start: '8:00', end: '20:00' } }],
    [{ window: { start: '22:00', end: '24:30' } }],
    [{ expires_at: 'soon' }],
    [{ expires_at: new Date(Date.now() - 1000).toISOString() }],
    [{ expires_at: new Date(Date.now() + 100 * DAY_MS).toISOString() }],
  ])('refuses %j', async (body) => {
    const server = app();
    const response = await link(server, await job(server), body);
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('404s an unknown job', async () => {
    const response = await link(app(), '00000000-0000-4000-8000-000000000000');
    expect(response.statusCode).toBe(404);
  });

  it('lists the job’s links', async () => {
    const server = app();
    const jobId = await job(server);
    const created = (await link(server, jobId)).json().data;
    const listed = await server.inject({
      method: 'GET',
      url: `/v1/schedule-jobs/${jobId}/availability-links`,
    });
    expect(listed.json().data).toEqual([created]);
  });
});

describe('the public availability routes (#457)', () => {
  async function liveLink(server: ReturnType<typeof buildApp>) {
    const jobId = await job(server);
    return { jobId, token: (await link(server, jobId)).json().data.token as string };
  }

  it('shows a respondent the link’s name, horizon, window and slot length, and nothing else', async () => {
    const server = app();
    const { token } = await liveLink(server);
    const response = await server.inject({ method: 'GET', url: `/v1/availability/${token}` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      data: {
        job_name: 'Team retro',
        horizon,
        window: { start: '08:00', end: '20:00' },
        slot_minutes: 30,
      },
    });
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('404s an unknown link and 410s an expired one', async () => {
    const server = app();
    const unknown = await server.inject({ method: 'GET', url: '/v1/availability/nope' });
    expect(unknown.statusCode).toBe(404);

    const jobId = await job(server);
    const soon = new Date(Date.now() + 50).toISOString();
    const { token } = (await link(server, jobId, { expires_at: soon })).json().data;
    await new Promise((resolve) => setTimeout(resolve, 80));
    const closed = await server.inject({ method: 'GET', url: `/v1/availability/${token}` });
    expect(closed.statusCode).toBe(410);
    const answer = await server.inject({
      method: 'POST',
      url: `/v1/availability/${token}/responses`,
      payload: { respondent_label: 'Ana', slots: empty },
    });
    expect(answer.statusCode).toBe(410);
  });

  it('takes an answer, reads it back and changes it; the owner lists it without the token', async () => {
    const server = app();
    const { jobId, token } = await liveLink(server);
    const created = await server.inject({
      method: 'POST',
      url: `/v1/availability/${token}/responses`,
      payload: { respondent_label: '  Ana ', slots: empty },
    });
    expect(created.statusCode).toBe(201);
    const respondent = created.json().data.respondent_token;
    const path = `/v1/availability/${token}/responses/${respondent}`;

    const read = await server.inject({ method: 'GET', url: path });
    expect(read.json().data).toEqual({ respondent_label: 'Ana', slots: empty, avoid: null });

    const changed = await server.inject({
      method: 'PUT',
      url: path,
      payload: { respondent_label: 'Ana K.', slots: someBusy },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().data).toEqual({
      respondent_label: 'Ana K.',
      slots: someBusy,
      avoid: null,
    });

    const listed = (
      await server.inject({
        method: 'GET',
        url: `/v1/schedule-jobs/${jobId}/availability-responses`,
      })
    ).json().data;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ respondent_label: 'Ana K.', slots: someBusy, avoid: null });
    expect(JSON.stringify(listed)).not.toContain(respondent);
  });

  it('keeps an answer’s avoid-times, for the respondent and the owner (#571)', async () => {
    const server = app();
    const { jobId, token } = await liveLink(server);
    const created = await server.inject({
      method: 'POST',
      url: `/v1/availability/${token}/responses`,
      payload: { respondent_label: 'Ana', slots: empty, avoid: someBusy },
    });
    expect(created.statusCode).toBe(201);
    const path = `/v1/availability/${token}/responses/${created.json().data.respondent_token}`;
    expect((await server.inject({ method: 'GET', url: path })).json().data).toEqual({
      respondent_label: 'Ana',
      slots: empty,
      avoid: someBusy,
    });
    const responses = `/v1/schedule-jobs/${jobId}/availability-responses`;
    expect((await server.inject({ method: 'GET', url: responses })).json().data[0].avoid).toBe(
      someBusy,
    );

    // Sending `null`, or leaving it out, means nothing is avoided.
    const cleared = await server.inject({
      method: 'PUT',
      url: path,
      payload: { respondent_label: 'Ana', slots: empty, avoid: null },
    });
    expect(cleared.json().data.avoid).toBeNull();
    expect(
      (await server.inject({ method: 'GET', url: responses })).json().data[0].avoid,
    ).toBeNull();
  });

  it('404s changing or reading an answer that isn’t there, so the page sends it afresh', async () => {
    const server = app();
    const { token } = await liveLink(server);
    const path = `/v1/availability/${token}/responses/nope`;
    expect((await server.inject({ method: 'GET', url: path })).statusCode).toBe(404);
    const put = await server.inject({
      method: 'PUT',
      url: path,
      payload: { respondent_label: 'Ana', slots: empty },
    });
    expect(put.statusCode).toBe(404);
  });

  it.each([
    [{ respondent_label: '', slots: empty }],
    [{ respondent_label: 'x'.repeat(81), slots: empty }],
    [{ respondent_label: 'Ana' }],
    [{ respondent_label: 'Ana', slots: 'not base64!' }],
    [{ respondent_label: 'Ana', slots: Buffer.alloc(29).toString('base64') }],
    [{ respondent_label: 'Ana', slots: empty, avoid: Buffer.alloc(29).toString('base64') }],
    [{ respondent_label: 'Ana', slots: empty, avoid: 'not base64!' }],
    [{ respondent_label: 'Ana', slots: empty, avoid: 7 }],
  ])('refuses the answer %j', async (payload) => {
    const server = app();
    const { token } = await liveLink(server);
    const response = await server.inject({
      method: 'POST',
      url: `/v1/availability/${token}/responses`,
      payload,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('rate-limits one address on the public routes, and not another', async () => {
    const server = app({ publicRateLimit: 2 });
    const { token } = await liveLink(server);
    const from = (address: string) =>
      server.inject({
        method: 'GET',
        url: `/v1/availability/${token}`,
        headers: { 'x-forwarded-for': `203.0.113.9, ${address}` },
      });
    expect((await from('198.51.100.1')).statusCode).toBe(200);
    expect((await from('198.51.100.1')).statusCode).toBe(200);
    const limited = await from('198.51.100.1');
    expect(limited.statusCode).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((await from('198.51.100.2')).statusCode).toBe(200);
  });

  it('allows PUT from a configured web origin', async () => {
    const server = app({ webOrigins: ['https://web.example'] });
    const preflight = await server.inject({
      method: 'OPTIONS',
      url: '/v1/availability/x/responses/y',
      headers: { origin: 'https://web.example', 'access-control-request-method': 'PUT' },
    });
    expect(preflight.headers['access-control-allow-methods']).toContain('PUT');
  });
});
