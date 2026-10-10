/**
 * Emailing a group's roster a job's availability link or its live feed (#580, D-2, D-3; the
 * client side of #459, ADR-030).
 *
 * A group (`/v1/groups`) is a school, club or team, and its roster is who is on it. The app has
 * no other place rosters live, so one is made here, from lines pasted or a CSV file picked
 * (`POST …/roster`). Each email's outcome is the server's record (`GET …/invitations`), which a
 * bounce or a complaint changes later: the sheet reads it again when it opens (NFR-9).
 */
import { apiFetch } from './auth/api';

export interface Group {
  id: string;
  name: string;
  created_at: string;
}

/** `Member`: one person on a roster. Most have no Kairos account. */
export interface Member {
  id: string;
  user_id: string | null;
  name: string;
  email: string | null;
  role: string;
  attributes: Record<string, string>;
}

export type InvitationKind = 'availability_link' | 'published_feed';

export type InvitationStatus =
  'queued' | 'sent' | 'delivered' | 'failed' | 'bounced' | 'complained' | 'suppressed';

/** `EmailInvitation`: one email, as its coordinator sees it. */
export interface EmailInvitation {
  id: string;
  group_id: string;
  membership_id: string | null;
  job_id: string;
  email: string;
  kind: InvitationKind;
  url: string;
  status: InvitationStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvitationRequest {
  job_id: string;
  kind: InvitationKind;
  /** Required for `availability_link`: one of the job's links, still open. */
  link_id?: string;
  /** Only these members. Left out, everyone on the roster with an email. */
  member_ids?: string[];
}

export type RosterResult<T> =
  | { ok: true; value: T }
  /** No API in this build. */
  | { ok: false; reason: 'unconfigured' }
  /** A file with no `name` column, a column named twice, an unclosed quote (`400`). */
  | { ok: false; reason: 'not-a-roster' }
  /** 100 emails a day per coordinator (`429`). */
  | { ok: false; reason: 'limit' }
  /** The server has no email provider, or no web address for links (`503`). */
  | { ok: false; reason: 'no-email' }
  | { ok: false; reason: 'unavailable' };

async function call<T>(token: string, path: string, init?: RequestInit): Promise<RosterResult<T>> {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch(
      path,
      token,
      init?.body === undefined
        ? init
        : { ...init, headers: { 'content-type': 'application/json', ...init.headers } },
    );
    if (response.status === 429) return { ok: false, reason: 'limit' };
    if (response.status === 503) return { ok: false, reason: 'no-email' };
    if (response.status === 400 && path.endsWith('/roster')) {
      return { ok: false, reason: 'not-a-roster' };
    }
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    return { ok: true, value: ((await response.json()) as { data: T }).data };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

const groupPath = (id: string, rest: string) => `/v1/groups/${encodeURIComponent(id)}/${rest}`;

export function listGroups(token: string): Promise<RosterResult<Group[]>> {
  return call(token, '/v1/groups');
}

export function makeGroup(token: string, name: string): Promise<RosterResult<Group>> {
  return call(token, '/v1/groups', { method: 'POST', body: JSON.stringify({ name }) });
}

export function listMembers(token: string, groupId: string): Promise<RosterResult<Member[]>> {
  return call(token, groupPath(groupId, 'members'));
}

export function importRoster(
  token: string,
  groupId: string,
  csv: string,
): Promise<RosterResult<{ imported: Member[]; skipped: unknown[] }>> {
  return call(token, groupPath(groupId, 'roster'), {
    method: 'POST',
    body: JSON.stringify({ csv }),
  });
}

export function sendInvitations(
  token: string,
  groupId: string,
  request: InvitationRequest,
): Promise<RosterResult<EmailInvitation[]>> {
  return call(token, groupPath(groupId, 'invitations'), {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

export function listInvitations(
  token: string,
  groupId: string,
): Promise<RosterResult<EmailInvitation[]>> {
  return call(token, groupPath(groupId, 'invitations'));
}

/** An address somewhere in a line: the last thing in it shaped like one. */
const ADDRESS = /<?([^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+)>?\s*$/;

function csvField(text: string): string {
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Lines pasted from a spreadsheet or an email, as the roster import's CSV: a name and an address
 * a line, separated by a comma, a tab or spaces, or `Name <address>`. A line with no address is a
 * person who can't be emailed, kept all the same. Text that already starts with a `name` heading
 * is a CSV, and goes as it is.
 */
export function pastedRoster(text: string): string {
  const first = text.trimStart().split('\n', 1)[0] ?? '';
  if (/^"?name"?\s*(,|$)/i.test(first.trim())) return text;
  let csv = 'name,email\n';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    const found = ADDRESS.exec(line);
    const email = found?.[1] ?? '';
    const name = (found === null ? line : line.slice(0, found.index))
      .replace(/[\s,;\t]+$/, '')
      .trim();
    csv += `${csvField(name)},${email}\n`;
  }
  return csv;
}

/** Each member's newest email for this job and kind, by membership id. */
export function latestInvitations(
  invitations: readonly EmailInvitation[],
  jobId: string,
  kind: InvitationKind,
): Record<string, EmailInvitation> {
  const latest: Record<string, EmailInvitation> = {};
  for (const it of invitations) {
    if (it.job_id !== jobId || it.kind !== kind || it.membership_id === null) continue;
    const held = latest[it.membership_id];
    if (held === undefined || it.created_at > held.created_at) latest[it.membership_id] = it;
  }
  return latest;
}

/** What became of an email, in words, with the provider's reason where there is one. */
export function statusWords(invitation: EmailInvitation): string {
  const why = invitation.error === null ? '' : `: ${invitation.error}`;
  switch (invitation.status) {
    case 'queued':
      return 'Sending';
    case 'sent':
      return 'Sent';
    case 'delivered':
      return 'Delivered';
    case 'failed':
      return `Not sent${why}`;
    case 'bounced':
      return `Bounced${why}`;
    case 'complained':
      return 'Marked as spam';
    case 'suppressed':
      return 'Not emailed: unsubscribed or bounced before';
  }
}

export type UnsubscribeResult = 'done' | 'not-found' | 'unavailable';

/**
 * `POST /v1/email/unsubscribe/{token}`, signed out (#459): the address goes on the suppression
 * list for every coordinator. Only ever on a person's press, never on load: a mail scanner
 * follows links, and must not unsubscribe anyone.
 */
export async function unsubscribeEmail(token: string): Promise<UnsubscribeResult> {
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (base === undefined) return 'unavailable';
  try {
    const response = await fetch(
      new URL(`/v1/email/unsubscribe/${encodeURIComponent(token)}`, base).toString(),
      { method: 'POST' },
    );
    if (response.ok) return 'done';
    return response.status === 404 ? 'not-found' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
