import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createResendSender, invitationEmail, verifyWebhook } from '../src/email.js';

// #459: the Resend sender, the webhook's signature check and the emails' text.
const SECRET = `whsec_${Buffer.from('another secret').toString('base64')}`;

function sign(id: string, timestamp: string, body: string) {
  const key = Buffer.from(SECRET.slice('whsec_'.length), 'base64');
  return createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('verifyWebhook', () => {
  const now = 1_700_000_000_000;
  const timestamp = String(now / 1000);

  it('accepts any one valid v1 signature among several', () => {
    const signature = `v1,${sign('m1', timestamp, '{}')}`;
    expect(
      verifyWebhook(SECRET, { id: 'm1', timestamp, signature: `v1,AAAA ${signature}` }, '{}', now),
    ).toBe(true);
  });

  it('refuses a changed body, a missing header and a timestamp five minutes out', () => {
    const signature = `v1,${sign('m1', timestamp, '{}')}`;
    expect(verifyWebhook(SECRET, { id: 'm1', timestamp, signature }, '{"a":1}', now)).toBe(false);
    expect(verifyWebhook(SECRET, { id: 'm1', timestamp }, '{}', now)).toBe(false);
    expect(verifyWebhook(SECRET, { id: 'm1', timestamp, signature }, '{}', now + 301_000)).toBe(
      false,
    );
  });
});

describe('createResendSender', () => {
  const email = {
    to: 'ana@example.com',
    subject: 'Hi',
    text: 'Hello',
    unsubscribeUrl: 'https://api.example/v1/email/unsubscribe/t',
  };

  it('sends a batch with one-click unsubscribe headers and returns each id', async () => {
    const fetch = vi.fn(async () => Response.json({ data: [{ id: 'm1' }] }));
    vi.stubGlobal('fetch', fetch);
    const results = await createResendSender('key', 'Kairos <hi@example.org>').send([email]);
    expect(results).toEqual([{ ok: true, id: 'm1' }]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails/batch');
    const sent = JSON.parse(String(init.body))[0];
    expect(sent).toMatchObject({ from: 'Kairos <hi@example.org>', to: ['ana@example.com'] });
    expect(sent.headers).toEqual({
      'List-Unsubscribe': '<https://api.example/v1/email/unsubscribe/t>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });

  it('fails every email of a refused batch with the provider’s reason', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ message: 'The domain is not verified' }, { status: 403 }),
    );
    const [result] = await createResendSender('key', 'from').send([email]);
    expect(result).toEqual({
      ok: false,
      error: 'Email provider refused the batch (403): The domain is not verified',
    });
  });

  it('fails every email when the provider can’t be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('ECONNRESET');
    });
    const [result] = await createResendSender('key', 'from').send([email]);
    expect(result).toEqual({ ok: false, error: 'Email provider unreachable: ECONNRESET' });
  });
});

describe('invitationEmail', () => {
  it('names the sender and the job, and ends with how to stop the emails', () => {
    const email = invitationEmail({
      kind: 'availability_link',
      jobName: 'Team retro',
      senderName: 'Marko',
      url: 'https://web.example/availability/t',
      unsubscribeUrl: 'https://api.example/v1/email/unsubscribe/u',
      unsubscribePageUrl: 'https://web.example/unsubscribe/u',
    });
    expect(email.subject).toBe('When are you free? Team retro');
    expect(email.text).toContain('Marko is planning “Team retro”');
    expect(email.text).toContain('https://web.example/availability/t');
    expect(email.text.trim().endsWith('https://web.example/unsubscribe/u')).toBe(true);
    expect(email.unsubscribeUrl).toBe('https://api.example/v1/email/unsubscribe/u');
  });
});
