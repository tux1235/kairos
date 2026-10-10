import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { EmailSender, OutgoingEmail, SendResult } from '../src/email.js';

// #459: invitation emails to a roster, in dev mode (in-memory stores, no auth). The sender is a
// double that records what it was asked to send; `refuse` makes it refuse one address.
const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date(Math.ceil(Date.now() / DAY_MS) * DAY_MS);
const spec = {
  horizon: {
    start: start.toISOString(),
    end: new Date(start.getTime() + 5 * DAY_MS).toISOString(),
    tz: 'Europe/Zagreb',
  },
  sessions: [{ id: 'retro', duration_minutes: 60, participants: [] }],
  participants: [],
  objective: { kind: 'min_violations' },
};
const SECRET = `whsec_${Buffer.from('a webhook secret of some length').toString('base64')}`;

function recordingSender(refuse?: string) {
  const sent: OutgoingEmail[] = [];
  let next = 0;
  const sender: EmailSender = {
    async send(emails) {
      sent.push(...emails);
      return emails.map((email): SendResult =>
        email.to === refuse
          ? { ok: false, error: 'Invalid `to` field' }
          : { ok: true, id: `msg-${(next += 1)}` },
      );
    },
  };
  return { sender, sent };
}

let solver: Server;
let solverUrl: string;

beforeAll(async () => {
  // Every job solves at once, with one rank, so it can be published.
  solver = createServer((req, res) => {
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
              score: 0,
              assignments: [],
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

afterAll(async () => {
  await new Promise((resolve) => solver.close(resolve));
});

function app(sender?: EmailSender, options: Parameters<typeof buildApp>[0] = {}) {
  return buildApp({
    solverUrl,
    linkBaseUrl: 'https://web.example',
    apiBaseUrl: 'https://api.example',
    emailWebhookSecret: SECRET,
    ...(sender === undefined ? {} : { emailSender: sender }),
    ...options,
  });
}

type App = ReturnType<typeof buildApp>;

/** A group with three people: two with addresses, one without. */
async function roster(server: App): Promise<{ groupId: string; memberIds: string[] }> {
  const groupId = (
    await server.inject({ method: 'POST', url: '/v1/groups', payload: { name: 'Team' } })
  ).json().data.id;
  await server.inject({
    method: 'POST',
    url: `/v1/groups/${groupId}/roster`,
    payload: { csv: 'name,email\nAna,ana@example.com\nBo,BO@example.com\nCyn,\n' },
  });
  const members = (await server.inject({ method: 'GET', url: `/v1/groups/${groupId}/members` }))
    .json()
    .data.map((member: { id: string }) => member.id);
  return { groupId, memberIds: members };
}

async function linkedJob(server: App): Promise<{ jobId: string; linkId: string; url: string }> {
  const jobId = (
    await server.inject({ method: 'POST', url: '/v1/schedule-jobs?solve=false', payload: spec })
  ).json().data.id;
  const link = (
    await server.inject({
      method: 'POST',
      url: `/v1/schedule-jobs/${jobId}/availability-links`,
      payload: { name: 'Team retro', window: { start: '08:00', end: '20:00' } },
    })
  ).json().data;
  return { jobId, linkId: link.id, url: link.url };
}

function invite(server: App, groupId: string, payload: object) {
  return server.inject({ method: 'POST', url: `/v1/groups/${groupId}/invitations`, payload });
}

function signed(body: string, timestamp = Math.floor(Date.now() / 1000)) {
  const key = Buffer.from(SECRET.slice('whsec_'.length), 'base64');
  const signature = createHmac('sha256', key).update(`evt-1.${timestamp}.${body}`).digest('base64');
  return {
    'content-type': 'application/json',
    'svix-id': 'evt-1',
    'svix-timestamp': String(timestamp),
    'svix-signature': `v1,${signature}`,
  };
}

describe('POST /v1/groups/{id}/invitations (#459)', () => {
  it('emails everyone with an address the link, once each, and records each outcome', async () => {
    const { sender, sent } = recordingSender();
    const server = app(sender);
    const { groupId } = await roster(server);
    const { jobId, linkId, url } = await linkedJob(server);

    const response = await invite(server, groupId, {
      job_id: jobId,
      kind: 'availability_link',
      link_id: linkId,
    });
    expect(response.statusCode).toBe(201);
    const data = response.json().data;
    expect(data.map((each: { email: string }) => each.email).sort()).toEqual([
      'ana@example.com',
      'bo@example.com',
    ]);
    expect(data.every((each: { status: string }) => each.status === 'sent')).toBe(true);
    expect(JSON.stringify(data)).not.toContain('unsubscribe_token');

    expect(sent).toHaveLength(2);
    expect(sent[0]!.text).toContain(url);
    expect(sent[0]!.subject).toContain('Team retro');
    expect(sent[0]!.unsubscribeUrl).toMatch(
      /^https:\/\/api\.example\/v1\/email\/unsubscribe\/\w+$/,
    );
    const token = sent[0]!.unsubscribeUrl.split('/').at(-1);
    expect(sent[0]!.text).toContain(`https://web.example/unsubscribe/${token}`);

    const listed = await server.inject({ method: 'GET', url: `/v1/groups/${groupId}/invitations` });
    expect(listed.json().data).toHaveLength(2);
  });

  it('emails only the chosen members', async () => {
    const { sender, sent } = recordingSender();
    const server = app(sender);
    const { groupId, memberIds } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    const response = await invite(server, groupId, {
      job_id: jobId,
      kind: 'availability_link',
      link_id: linkId,
      member_ids: [memberIds[1]],
    });
    expect(response.statusCode).toBe(201);
    expect(sent.map((email) => email.to)).toEqual(['bo@example.com']);
  });

  it('records a refused address as failed with the provider’s reason, never silently', async () => {
    const { sender } = recordingSender('bo@example.com');
    const server = app(sender);
    const { groupId } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    const data = (
      await invite(server, groupId, { job_id: jobId, kind: 'availability_link', link_id: linkId })
    ).json().data;
    expect(data.find((each: { email: string }) => each.email === 'bo@example.com')).toMatchObject({
      status: 'failed',
      error: 'Invalid `to` field',
    });
    const listed = (
      await server.inject({ method: 'GET', url: `/v1/groups/${groupId}/invitations` })
    ).json().data;
    expect(listed.find((each: { email: string }) => each.email === 'bo@example.com').status).toBe(
      'failed',
    );
  });

  it('emails the published feed as a webcal link', async () => {
    const { sender, sent } = recordingSender();
    const server = app(sender);
    const { groupId } = await roster(server);
    const jobId = (
      await server.inject({ method: 'POST', url: '/v1/schedule-jobs', payload: spec })
    ).json().data.id;
    expect(
      (await invite(server, groupId, { job_id: jobId, kind: 'published_feed' })).json().detail,
    ).toBe('The job has no live feed');

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const job = (await server.inject({ method: 'GET', url: `/v1/schedule-jobs/${jobId}` })).json()
        .data;
      if (job.status === 'succeeded') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const published = await server.inject({
      method: 'POST',
      url: `/v1/schedule-jobs/${jobId}/publish`,
      payload: { rank: 1, name: 'Mock exams', sessions: {}, rooms: {} },
    });
    expect(published.statusCode).toBe(201);
    const token = published.json().data.ics_feed_token;

    const response = await invite(server, groupId, { job_id: jobId, kind: 'published_feed' });
    expect(response.statusCode).toBe(201);
    expect(response.json().data[0].url).toBe(`https://api.example/v1/feeds/${token}.ics`);
    expect(sent[0]!.text).toContain(`webcal://api.example/v1/feeds/${token}.ics`);
    expect(sent[0]!.subject).toContain('Mock exams');
  });

  it('never emails an address that unsubscribed', async () => {
    const { sender, sent } = recordingSender();
    const server = app(sender);
    const { groupId } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    const body = { job_id: jobId, kind: 'availability_link', link_id: linkId };
    await invite(server, groupId, body);
    const token = sent
      .find((email) => email.to === 'ana@example.com')!
      .unsubscribeUrl.split('/')
      .at(-1);

    const unsubscribed = await server.inject({
      method: 'POST',
      url: `/v1/email/unsubscribe/${token}`,
    });
    expect(unsubscribed.statusCode).toBe(204);
    expect(
      (await server.inject({ method: 'POST', url: '/v1/email/unsubscribe/nope' })).statusCode,
    ).toBe(404);

    sent.length = 0;
    const again = (await invite(server, groupId, body)).json().data;
    expect(sent.map((email) => email.to)).toEqual(['bo@example.com']);
    expect(again.find((each: { email: string }) => each.email === 'ana@example.com').status).toBe(
      'suppressed',
    );
  });

  it('stops a coordinator at the day’s limit', async () => {
    const { sender } = recordingSender();
    const server = app(sender, { invitationDailyLimit: 3 });
    const { groupId } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    const body = { job_id: jobId, kind: 'availability_link', link_id: linkId };
    expect((await invite(server, groupId, body)).statusCode).toBe(201);
    const refused = await invite(server, groupId, body);
    expect(refused.statusCode).toBe(429);
    expect(refused.headers['retry-after']).toBeDefined();
  });

  it.each([
    [{}],
    [{ job_id: 'nope', kind: 'published_feed' }],
    [{ job_id: '00000000-0000-4000-8000-000000000000', kind: 'carrier pigeon' }],
    [{ job_id: '00000000-0000-4000-8000-000000000000', kind: 'availability_link' }],
    [{ job_id: '00000000-0000-4000-8000-000000000000', kind: 'published_feed', member_ids: [] }],
  ])('refuses %j', async (payload) => {
    const server = app(recordingSender().sender);
    const { groupId } = await roster(server);
    const response = await invite(server, groupId, payload);
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('validation_error');
  });

  it('refuses a member who is not on the roster, and a roster with no addresses', async () => {
    const server = app(recordingSender().sender);
    const { groupId } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    const body = { job_id: jobId, kind: 'availability_link', link_id: linkId };
    const stranger = await invite(server, groupId, {
      ...body,
      member_ids: ['00000000-0000-4000-8000-000000000000'],
    });
    expect(stranger.statusCode).toBe(400);

    const members = (
      await server.inject({ method: 'GET', url: `/v1/groups/${groupId}/members` })
    ).json().data;
    const cyn = members.find((member: { name: string }) => member.name === 'Cyn').id;
    const nobody = await invite(server, groupId, { ...body, member_ids: [cyn] });
    expect(nobody.json().detail).toBe('Nobody chosen has an email address');
  });

  it('404s an unknown group, job or link', async () => {
    const server = app(recordingSender().sender);
    const { groupId } = await roster(server);
    const { jobId } = await linkedJob(server);
    const missing = '00000000-0000-4000-8000-000000000000';
    expect(
      (await invite(server, missing, { job_id: jobId, kind: 'published_feed' })).statusCode,
    ).toBe(404);
    expect(
      (await invite(server, groupId, { job_id: missing, kind: 'published_feed' })).statusCode,
    ).toBe(404);
    expect(
      (
        await invite(server, groupId, {
          job_id: jobId,
          kind: 'availability_link',
          link_id: missing,
        })
      ).statusCode,
    ).toBe(404);
  });

  it('answers 503 when no email provider is configured', async () => {
    const server = app();
    const { groupId } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    const response = await invite(server, groupId, {
      job_id: jobId,
      kind: 'availability_link',
      link_id: linkId,
    });
    expect(response.statusCode).toBe(503);
  });
});

describe('POST /v1/webhooks/email (#459)', () => {
  async function sentTo(server: App, sent: OutgoingEmail[]) {
    const { groupId } = await roster(server);
    const { jobId, linkId } = await linkedJob(server);
    await invite(server, groupId, { job_id: jobId, kind: 'availability_link', link_id: linkId });
    return { groupId, body: { job_id: jobId, kind: 'availability_link', link_id: linkId }, sent };
  }

  it('records a bounce, shows it to the coordinator, and never emails that address again', async () => {
    const { sender, sent } = recordingSender();
    const server = app(sender);
    const { groupId, body } = await sentTo(server, sent);
    const bounced = sent.findIndex((email) => email.to === 'bo@example.com');
    const payload = JSON.stringify({
      type: 'email.bounced',
      data: { email_id: `msg-${bounced + 1}`, bounce: { message: 'Mailbox does not exist' } },
    });
    const response = await server.inject({
      method: 'POST',
      url: '/v1/webhooks/email',
      headers: signed(payload),
      payload,
    });
    expect(response.statusCode).toBe(204);

    const listed = (
      await server.inject({ method: 'GET', url: `/v1/groups/${groupId}/invitations` })
    ).json().data;
    expect(listed.find((each: { email: string }) => each.email === 'bo@example.com')).toMatchObject(
      {
        status: 'bounced',
        error: 'Mailbox does not exist',
      },
    );

    sent.length = 0;
    await invite(server, groupId, body);
    expect(sent.map((email) => email.to)).toEqual(['ana@example.com']);
  });

  it('refuses a bad signature and an old timestamp', async () => {
    const server = app(recordingSender().sender);
    const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: 'msg-1' } });
    const forged = await server.inject({
      method: 'POST',
      url: '/v1/webhooks/email',
      headers: { ...signed(payload), 'svix-signature': 'v1,AAAA' },
      payload,
    });
    expect(forged.statusCode).toBe(401);
    const stale = await server.inject({
      method: 'POST',
      url: '/v1/webhooks/email',
      headers: signed(payload, Math.floor(Date.now() / 1000) - 3600),
      payload,
    });
    expect(stale.statusCode).toBe(401);
  });

  it('acknowledges an event it doesn’t track', async () => {
    const server = app(recordingSender().sender);
    const payload = JSON.stringify({ type: 'email.opened', data: { email_id: 'msg-1' } });
    const response = await server.inject({
      method: 'POST',
      url: '/v1/webhooks/email',
      headers: signed(payload),
      payload,
    });
    expect(response.statusCode).toBe(204);
  });
});
