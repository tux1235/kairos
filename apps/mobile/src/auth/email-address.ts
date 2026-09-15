/**
 * Whether an address can take a sign-in link, checked before one is sent to it.
 *
 * Two questions, in order: is it shaped like an address at all, and **can its domain receive
 * mail** — a DNS lookup for the domain's MX records, falling back to A/AAAA as mail itself does
 * (RFC 5321 §5.1). That catches `gmial.com` and `kairos.con`, which are the typos that matter.
 *
 * It does not ask whether the mailbox exists: no provider worth signing in with answers that
 * honestly, and probing for it is what spam does.
 *
 * The lookup goes to Cloudflare's DNS-over-HTTPS resolver with **only the domain**, never the
 * whole address. **A lookup that cannot run never blocks a sign-in** — offline, blocked, or an
 * answer that cannot be read all let the link go, because the server is the one that finally
 * decides and a phone without DNS is not a mistyped address.
 */

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const RESOLVER = 'https://cloudflare-dns.com/dns-query';
const TIMEOUT_MS = 3000;
const NXDOMAIN = 3;
const TYPE = { A: 1, MX: 15, AAAA: 28 } as const;

const SHAPE = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/;

interface DnsAnswer {
  Status: number;
  Answer?: { type: number; data: string }[];
}

/** The sentence to show for an address that cannot take a link, or `null` to send it. */
export async function checkEmailAddress(
  address: string,
  fetchImpl: Fetch = fetch,
): Promise<string | null> {
  if (!SHAPE.test(address)) return `“${address}” isn’t a complete email address.`;

  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase();
  const noMail = `Nothing at ${domain} can receive mail. Check the address for a typo.`;

  const mx = await lookup(domain, 'MX', fetchImpl);
  if (mx === null) return null;
  if (mx.Status === NXDOMAIN) return noMail;

  const servers = (mx.Answer ?? []).filter((record) => record.type === TYPE.MX);
  if (servers.length > 0) {
    // RFC 7505's null MX, `0 .`, is a domain saying outright that it takes no mail.
    return servers.every((record) => record.data.trim() === '0 .') ? noMail : null;
  }

  const [a, aaaa] = await Promise.all([
    lookup(domain, 'A', fetchImpl),
    lookup(domain, 'AAAA', fetchImpl),
  ]);
  if (a === null || aaaa === null) return null;
  const hosts = [...(a.Answer ?? []), ...(aaaa.Answer ?? [])].some(
    (record) => record.type === TYPE.A || record.type === TYPE.AAAA,
  );
  return hosts ? null : noMail;
}

/** One DNS question. `null` means it could not be answered, which is not the same as "no". */
async function lookup(domain: string, type: keyof typeof TYPE, fetchImpl: Fetch) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(
      `${RESOLVER}?name=${encodeURIComponent(domain)}&type=${type}`,
      { headers: { accept: 'application/dns-json' }, signal: abort.signal },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<DnsAnswer>;
    return typeof body.Status === 'number' ? (body as DnsAnswer) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
