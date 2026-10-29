import { describe, expect, it } from 'vitest';
import { seedCalendars } from '@kairos/db';
import { buildApp } from '../src/app.js';

// #458, in dev mode: the seed user shares their free/busy with a job through its link, and the
// job's owner reads busy intervals only. The horizon starts tomorrow and runs five days.
const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date(Math.ceil(Date.now() / DAY_MS) * DAY_MS);
const iso = (offsetMs: number) => new Date(start.getTime() + offsetMs).toISOString();
const horizon = { start: iso(0), end: iso(5 * DAY_MS), tz: 'Europe/Zagreb' };
const spec = {
  horizon,
  sessions: [{ id: 'retro', duration_minutes: 60, participants: [] }],
  participants: [],
  objective: { kind: 'min_violations' },
};

function app() {
  return buildApp({ solverUrl: 'http://127.0.0.1:1' });
}

async function jobWithLink(server: ReturnType<typeof buildApp>) {
  const jobId = (
    await server.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: spec })
  ).json().data.id as string;
  const token = (
    await server.inject({
      method: 'POST',
      url: `/v1/schedule-jobs/${jobId}/availability-links`,
      payload: { name: 'Team retro', window: { start: '08:00', end: '20:00' } },
    })
  ).json().data.token as string;
  return { jobId, token };
}

async function addEvent(server: ReturnType<typeof buildApp>, fields: object) {
  const response = await server.inject({
    method: 'POST',
    url: '/v1/events',
    payload: {
      calendar_id: seedCalendars[0]!.id,
      title: 'Dentist',
      location: 'Main Street 1',
      notes: 'bring the card',
      start_utc: iso(DAY_MS + 10 * 60 * 60 * 1000),
      end_utc: iso(DAY_MS + 11 * 60 * 60 * 1000),
      tz: 'Europe/Zagreb',
      all_day: false,
      ...fields,
    },
  });
  expect(response.statusCode).toBe(201);
}

describe('sharing free/busy through a link (#458)', () => {
  it('shares, and the owner reads busy intervals only, never what the events are', async () => {
    const server = app();
    const { jobId, token } = await jobWithLink(server);
    await addEvent(server, {});
    await addEvent(server, {
      title: 'Lunch maybe',
      start_utc: iso(2 * DAY_MS + 12 * 60 * 60 * 1000),
      end_utc: iso(2 * DAY_MS + 13 * 60 * 60 * 1000),
      busy_status: 'tentative',
    });

    const before = await server.inject({
      method: 'GET',
      url: `/v1/availability/${token}/free-busy`,
    });
    expect(before.json().data).toEqual({ shared_at: null });
    expect(
      (await server.inject({ method: 'GET', url: `/v1/schedule-jobs/${jobId}/free-busy` })).json()
        .data,
    ).toEqual([]);

    const shared = await server.inject({
      method: 'PUT',
      url: `/v1/availability/${token}/free-busy`,
    });
    expect(shared.statusCode).toBe(200);
    const sharedAt = shared.json().data.shared_at;
    expect(sharedAt).toEqual(expect.any(String));

    const read = await server.inject({
      method: 'GET',
      url: `/v1/schedule-jobs/${jobId}/free-busy`,
    });
    expect(read.statusCode).toBe(200);
    const [sharer] = read.json().data;
    expect(sharer).toMatchObject({ display_name: 'Local Developer', shared_at: sharedAt });
    expect(sharer.busy).toContainEqual({
      start: iso(DAY_MS + 10 * 60 * 60 * 1000),
      end: iso(DAY_MS + 11 * 60 * 60 * 1000),
    });
    expect(sharer.busy).not.toContainEqual({
      start: iso(2 * DAY_MS + 12 * 60 * 60 * 1000),
      end: iso(2 * DAY_MS + 13 * 60 * 60 * 1000),
    });
    expect(Object.keys(sharer).sort()).toEqual(
      ['busy', 'display_name', 'email', 'shared_at', 'user_id'].sort(),
    );
    for (const secret of ['Dentist', 'Main Street', 'bring the card', 'Lunch maybe']) {
      expect(read.body).not.toContain(secret);
    }
  });

  it('takes the answer this page made, for the funnel (#716), and refuses a non-string', async () => {
    const server = app();
    const { token } = await jobWithLink(server);
    const answered = await server.inject({
      method: 'POST',
      url: `/v1/availability/${token}/responses`,
      payload: { respondent_label: 'Ana', slots: '' },
    });
    const respondent = answered.json().data?.respondent_token as string | undefined;
    const shared = await server.inject({
      method: 'PUT',
      url: `/v1/availability/${token}/free-busy`,
      payload: { respondent_token: respondent ?? 'unknown' },
    });
    expect(shared.statusCode).toBe(200);
    const refused = await server.inject({
      method: 'PUT',
      url: `/v1/availability/${token}/free-busy`,
      payload: { respondent_token: 42 },
    });
    expect(refused.statusCode).toBe(400);
  });

  it('stops sharing when revoked', async () => {
    const server = app();
    const { jobId, token } = await jobWithLink(server);
    await server.inject({ method: 'PUT', url: `/v1/availability/${token}/free-busy` });
    const revoked = await server.inject({
      method: 'DELETE',
      url: `/v1/availability/${token}/free-busy`,
    });
    expect(revoked.statusCode).toBe(204);
    expect(
      (await server.inject({ method: 'GET', url: `/v1/schedule-jobs/${jobId}/free-busy` })).json()
        .data,
    ).toEqual([]);
  });

  it('404s an unknown link and an unknown job', async () => {
    const server = app();
    for (const method of ['PUT', 'GET'] as const) {
      const response = await server.inject({ method, url: '/v1/availability/nope/free-busy' });
      expect(response.statusCode, method).toBe(404);
    }
    const job = await server.inject({
      method: 'GET',
      url: '/v1/schedule-jobs/00000000-0000-4000-8000-000000000000/free-busy',
    });
    expect(job.statusCode).toBe(404);
  });

  it('needs a bearer token to share, see, revoke or read shared free/busy', async () => {
    const server = buildApp({
      solverUrl: 'http://127.0.0.1:1',
      supabaseUrl: 'http://127.0.0.1:1',
      supabaseAnonKey: 'anon',
    });
    for (const [method, url] of [
      ['PUT', '/v1/availability/x/free-busy'],
      ['GET', '/v1/availability/x/free-busy'],
      ['DELETE', '/v1/availability/x/free-busy'],
      ['GET', '/v1/schedule-jobs/00000000-0000-4000-8000-000000000000/free-busy'],
    ] as const) {
      expect((await server.inject({ method, url })).statusCode, `${method} ${url}`).toBe(401);
    }
  });
});
