/**
 * Checking an address before a sign-in link goes to it (dogfooding, 2026-09-15).
 *
 * A link sent to `you@gmial.com` used to go out as if it had worked, and the sheet said it was on
 * its way. What is pinned here is the three answers the check can give: the address is not
 * shaped like one, its domain cannot take mail, or it looks fine — and that **a lookup that could
 * not run never blocks a sign-in**, because an offline phone is not a mistyped address.
 */
import { describe, expect, it, vi } from 'vitest';
import { checkEmailAddress } from '../src/auth/email-address';

type Answers = Record<string, { Status: number; Answer?: { type: number; data: string }[] }>;

/** A DNS-over-HTTPS resolver answering from a table keyed `domain/TYPE`. */
function resolver(answers: Answers) {
  return vi.fn(async (input: string) => {
    const url = new URL(input);
    const body = answers[`${url.searchParams.get('name')}/${url.searchParams.get('type')}`] ?? {
      Status: 0,
    };
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

const MX = 15;
const A = 1;

describe('checkEmailAddress', () => {
  it.each(['dev', 'dev@', '@kairos.app', 'dev@kairos', 'dev@kairos.', 'd ev@kairos.app'])(
    'refuses %j as not an address, without asking the network',
    async (address) => {
      const fetch = resolver({});

      expect(await checkEmailAddress(address, fetch)).toBe(
        `“${address}” isn’t a complete email address.`,
      );
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('passes an address whose domain has a mail server', async () => {
    const fetch = resolver({
      'gmail.com/MX': { Status: 0, Answer: [{ type: MX, data: '5 gmail-smtp-in.l.google.com.' }] },
    });

    expect(await checkEmailAddress('dev@gmail.com', fetch)).toBeNull();
  });

  it('refuses a domain that does not exist, and names it', async () => {
    const fetch = resolver({ 'gmial.con/MX': { Status: 3 } });

    expect(await checkEmailAddress('dev@gmial.con', fetch)).toBe(
      'Nothing at gmial.con can receive mail. Check the address for a typo.',
    );
  });

  it('refuses a domain that says outright it takes no mail', async () => {
    // RFC 7505's null MX: `0 .` is a domain declaring it accepts nothing.
    const fetch = resolver({
      'example.com/MX': { Status: 0, Answer: [{ type: MX, data: '0 .' }] },
    });

    expect(await checkEmailAddress('dev@example.com', fetch)).toMatch(/^Nothing at example\.com/);
  });

  it('passes a domain with no mail server but an address, which mail falls back to', async () => {
    // RFC 5321 §5.1: with no MX, mail goes to the domain's own A/AAAA record.
    const fetch = resolver({
      'kairos.app/A': { Status: 0, Answer: [{ type: A, data: '192.0.2.1' }] },
    });

    expect(await checkEmailAddress('dev@kairos.app', fetch)).toBeNull();
  });

  it('refuses a domain that exists but has nowhere for mail to go', async () => {
    const fetch = resolver({});

    expect(await checkEmailAddress('dev@kairos.app', fetch)).toMatch(/^Nothing at kairos\.app/);
  });

  it('lets the link go when the lookup cannot run', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('Network request failed');
    });

    expect(await checkEmailAddress('dev@kairos.app', fetch)).toBeNull();
  });

  it('lets the link go when the resolver answers with something it cannot read', async () => {
    const fetch = vi.fn(async () => new Response('<html>', { status: 502 }));

    expect(await checkEmailAddress('dev@kairos.app', fetch)).toBeNull();
  });

  it('sends only the domain to the resolver, never the whole address', async () => {
    const fetch = resolver({
      'gmail.com/MX': { Status: 0, Answer: [{ type: MX, data: '5 mx.' }] },
    });

    await checkEmailAddress('someone.private@gmail.com', fetch);

    for (const [url] of fetch.mock.calls) expect(url).not.toContain('someone.private');
  });
});
