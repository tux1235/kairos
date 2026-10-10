import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * #459's email (ADR-030): Resend, over its HTTP API. Plain text only — an email is a sentence
 * and a link, and an HTML template would be a design (Dev A's, through Impeccable).
 */
export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  /** RFC 8058 one-click unsubscribe: a mail app's own Unsubscribe button posts here. */
  unsubscribeUrl: string;
}

/** One result per email, in order: the provider's message id, or why it wasn't taken. */
export type SendResult = { ok: true; id: string } | { ok: false; error: string };

export interface EmailSender {
  /** At most `MAX_BATCH` emails. */
  send(emails: OutgoingEmail[]): Promise<SendResult[]>;
}

/** Resend's batch limit. */
export const MAX_BATCH = 100;

export function createResendSender(apiKey: string, from: string): EmailSender {
  return {
    async send(emails) {
      if (emails.length === 0) return [];
      let response: Response;
      try {
        response = await fetch('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify(
            emails.map((email) => ({
              from,
              to: [email.to],
              subject: email.subject,
              text: email.text,
              headers: {
                'List-Unsubscribe': `<${email.unsubscribeUrl}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              },
            })),
          ),
          signal: AbortSignal.timeout(15_000),
        });
      } catch (err) {
        const error = `Email provider unreachable: ${err instanceof Error ? err.message : String(err)}`;
        return emails.map(() => ({ ok: false, error }));
      }
      const body = (await response.json().catch(() => ({}))) as {
        data?: { id: string }[];
        message?: string;
      };
      if (!response.ok || !Array.isArray(body.data) || body.data.length !== emails.length) {
        const error = `Email provider refused the batch (${response.status}): ${body.message ?? 'no reason given'}`;
        return emails.map(() => ({ ok: false, error }));
      }
      return body.data.map((each) => ({ ok: true, id: each.id }));
    },
  };
}

/**
 * Resend signs its webhooks the Svix way: HMAC-SHA256 over `${id}.${timestamp}.${body}` with
 * the secret after its `whsec_` prefix, base64; the header holds space-separated `v1,<sig>`
 * entries. A timestamp more than five minutes off is refused, so a captured call can't be
 * replayed later.
 */
export function verifyWebhook(
  secret: string,
  headers: { id?: string; timestamp?: string; signature?: string },
  body: string,
  nowMs = Date.now(),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(nowMs / 1000 - seconds) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest();
  return signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',');
    if (version !== 'v1' || value === undefined) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Resend's webhook event types, as the `email_invitation` status each one becomes. */
export const WEBHOOK_EVENTS: Record<string, 'delivered' | 'bounced' | 'complained'> = {
  'email.delivered': 'delivered',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
};

/** The email for one invitation: who sent it, what it is, the link, and how to stop them.
 * `unsubscribePageUrl` is the page a person opens from the text (the web app's, where they
 * confirm); `unsubscribeUrl` is the one-click POST a mail app's own button sends. */
export function invitationEmail(input: {
  kind: 'availability_link' | 'published_feed';
  jobName: string;
  senderName: string;
  url: string;
  unsubscribeUrl: string;
  unsubscribePageUrl: string;
}): Omit<OutgoingEmail, 'to'> {
  const { kind, jobName, senderName, url, unsubscribeUrl, unsubscribePageUrl } = input;
  const footer = [
    '',
    '—',
    `You got this because ${senderName} has your address on a roster in Kairos.`,
    `To get no more email from Kairos: ${unsubscribePageUrl}`,
  ];
  if (kind === 'availability_link') {
    return {
      subject: `When are you free? ${jobName}`,
      text: [
        `${senderName} is planning “${jobName}” and asks when you’re busy.`,
        '',
        `Mark your busy times here (no account needed):`,
        url,
        ...footer,
      ].join('\n'),
      unsubscribeUrl,
    };
  }
  return {
    subject: `Schedule: ${jobName}`,
    text: [
      `${senderName} published the schedule “${jobName}”.`,
      '',
      'Add it to your calendar app (no account needed); it stays up to date when the schedule changes:',
      url.replace(/^https?:\/\//, 'webcal://'),
      '',
      `Or open the feed directly: ${url}`,
      ...footer,
    ].join('\n'),
    unsubscribeUrl,
  };
}
