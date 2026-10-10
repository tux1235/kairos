/**
 * Emailing a group's roster a job's link or feed (#580, client side of #459): the API calls, a
 * pasted roster read as CSV, and what became of each person's email.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  importRoster,
  latestInvitations,
  makeGroup,
  pastedRoster,
  sendInvitations,
  statusWords,
  type EmailInvitation,
} from '../src/roster-email';

const API_URL = 'http://api.test';

let calls: { url: string; method: string; body: unknown }[];

function answer(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
      });
      return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
    }),
  );
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  calls = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

function invitation(overrides: Partial<EmailInvitation> = {}): EmailInvitation {
  return {
    id: 'i1',
    group_id: 'g1',
    membership_id: 'm1',
    job_id: 'job-1',
    email: 'ana@example.com',
    kind: 'availability_link',
    url: 'https://kairos.test/availability/tok',
    status: 'sent',
    error: null,
    created_at: '2026-10-10T10:00:00Z',
    updated_at: '2026-10-10T10:00:00Z',
    ...overrides,
  };
}

describe('pastedRoster', () => {
  it('reads a name and an address a line, however they are separated', () => {
    expect(
      pastedRoster(
        'Ana Horvat, ana@example.com\nBen\tben@example.com\nCleo Marić <cleo@example.com>',
      ),
    ).toBe(
      'name,email\nAna Horvat,ana@example.com\nBen,ben@example.com\nCleo Marić,cleo@example.com\n',
    );
  });

  it('keeps someone with no address, and skips blank lines', () => {
    expect(pastedRoster('\nDan\n\n')).toBe('name,email\nDan,\n');
  });

  it('quotes a name with a comma or a quote in it', () => {
    expect(pastedRoster('Horvat, Ana, ana@example.com')).toBe(
      'name,email\n"Horvat, Ana",ana@example.com\n',
    );
    expect(pastedRoster('Ana "Nana" H ana@example.com')).toBe(
      'name,email\n"Ana ""Nana"" H",ana@example.com\n',
    );
  });

  it('passes a pasted CSV with its own heading through as it is', () => {
    const csv = 'Name,Email,Class\nAna,ana@example.com,3B\n';
    expect(pastedRoster(csv)).toBe(csv);
  });
});

describe('the calls', () => {
  it('makes a group, then imports its roster', async () => {
    answer(201, { data: { id: 'g1', name: 'Year 9', created_at: '2026-10-10T10:00:00Z' } });
    expect(await makeGroup('tok', 'Year 9')).toEqual({
      ok: true,
      value: { id: 'g1', name: 'Year 9', created_at: '2026-10-10T10:00:00Z' },
    });
    expect(calls[0]).toEqual({
      url: `${API_URL}/v1/groups`,
      method: 'POST',
      body: { name: 'Year 9' },
    });

    answer(201, { data: { imported: [], skipped: [] } });
    await importRoster('tok', 'g1', 'name,email\n');
    expect(calls[1]).toEqual({
      url: `${API_URL}/v1/groups/g1/roster`,
      method: 'POST',
      body: { csv: 'name,email\n' },
    });
  });

  it('says a file that is not a roster is not one', async () => {
    answer(400, { code: 'invalid_roster', detail: 'No name column.' });
    expect(await importRoster('tok', 'g1', 'x')).toEqual({ ok: false, reason: 'not-a-roster' });
  });

  it('sends a link to the chosen members, and hands back each one’s outcome', async () => {
    answer(201, { data: [invitation()] });
    const sent = await sendInvitations('tok', 'g1', {
      job_id: 'job-1',
      kind: 'availability_link',
      link_id: 'link-1',
      member_ids: ['m1'],
    });
    expect(sent).toEqual({ ok: true, value: [invitation()] });
    expect(calls[0]).toEqual({
      url: `${API_URL}/v1/groups/g1/invitations`,
      method: 'POST',
      body: { job_id: 'job-1', kind: 'availability_link', link_id: 'link-1', member_ids: ['m1'] },
    });
  });

  it('says when the day’s emails are used up, or the server can’t send email', async () => {
    answer(429, {}, { 'Retry-After': '3600' });
    expect(await sendInvitations('tok', 'g1', { job_id: 'job-1', kind: 'published_feed' })).toEqual(
      { ok: false, reason: 'limit' },
    );
    answer(503);
    expect(await sendInvitations('tok', 'g1', { job_id: 'job-1', kind: 'published_feed' })).toEqual(
      { ok: false, reason: 'no-email' },
    );
  });
});

describe('what became of each email', () => {
  it('keeps each person’s newest, for this job and kind only', () => {
    const latest = latestInvitations(
      [
        invitation({
          id: 'new',
          status: 'bounced',
          error: 'Mailbox full',
          created_at: '2026-10-10T12:00:00Z',
        }),
        invitation({ id: 'old', status: 'sent', created_at: '2026-10-10T10:00:00Z' }),
        invitation({ id: 'feed', membership_id: 'm2', kind: 'published_feed' }),
        invitation({ id: 'other', membership_id: 'm3', job_id: 'job-2' }),
      ],
      'job-1',
      'availability_link',
    );
    expect(Object.keys(latest)).toEqual(['m1']);
    expect(latest.m1!.id).toBe('new');
  });

  it('says each status in words, with the reason where there is one', () => {
    expect(statusWords(invitation({ status: 'queued' }))).toBe('Sending');
    expect(statusWords(invitation({ status: 'sent' }))).toBe('Sent');
    expect(statusWords(invitation({ status: 'delivered' }))).toBe('Delivered');
    expect(statusWords(invitation({ status: 'failed', error: 'Invalid address' }))).toBe(
      'Not sent: Invalid address',
    );
    expect(statusWords(invitation({ status: 'bounced', error: 'Mailbox full' }))).toBe(
      'Bounced: Mailbox full',
    );
    expect(statusWords(invitation({ status: 'complained' }))).toBe('Marked as spam');
    expect(statusWords(invitation({ status: 'suppressed' }))).toBe(
      'Not emailed: unsubscribed or bounced before',
    );
  });
});
