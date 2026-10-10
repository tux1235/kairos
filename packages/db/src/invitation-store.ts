import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

/**
 * Mirrors `email_invitation` and `email_suppression` (`0023_email_invitation.sql`, #459): one
 * email to one address on a group's roster, carrying a job's availability link or its feed, and
 * what became of it.
 */
export type InvitationKind = 'availability_link' | 'published_feed';

export type InvitationStatus =
  'queued' | 'sent' | 'delivered' | 'failed' | 'bounced' | 'complained' | 'suppressed';

/** An invitation, as its coordinator sees it: never its unsubscribe token. */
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

/** A just-queued invitation, with the token its email's unsubscribe link carries. */
export interface QueuedInvitation extends EmailInvitation {
  unsubscribe_token: string;
}

export interface NewInvitations {
  job_id: string;
  kind: InvitationKind;
  url: string;
  recipients: { membership_id: string | null; email: string }[];
}

export type EmailEvent = 'delivered' | 'bounced' | 'complained';

/**
 * The coordinator's calls (`queueInvitations` to `countSince`) are scoped by their own token
 * through RLS and `0023`'s ownership checks; `unsubscribe` goes signed out, by token only;
 * `recordEvent` is the service role's, from the provider's webhook.
 */
export interface InvitationStore {
  /** One row per recipient, `suppressed` for an address that must not be emailed and `queued`
   * for the rest. `undefined` when the group or the job is not the caller's. */
  queueInvitations(groupId: string, input: NewInvitations): Promise<QueuedInvitation[] | undefined>;
  recordSent(id: string, providerMessageId: string): Promise<void>;
  recordFailed(id: string, error: string): Promise<void>;
  /** The group's invitations, newest first. */
  listInvitations(groupId: string): Promise<EmailInvitation[]>;
  /** How many invitations the caller has made since `since` (an ISO instant), suppressed ones
   * included: the rate limit counts what was asked for. */
  countSince(since: string): Promise<number>;
  /** Puts the address behind an unsubscribe token on the suppression list. `false` for an
   * unknown token. */
  unsubscribe(token: string): Promise<boolean>;
  /** What the provider says became of a sent email. `false` when the message isn't ours. */
  recordEvent(
    providerMessageId: string,
    event: EmailEvent,
    detail: string | null,
  ): Promise<boolean>;
}

const INVITATION_COLUMNS =
  'id, group_id, membership_id, job_id, email, kind, url, status, error, created_at, updated_at';

function invitationOf(row: EmailInvitation): EmailInvitation {
  const { id, group_id, membership_id, job_id, email, kind, url, status, error } = row;
  return {
    id,
    group_id,
    membership_id,
    job_id,
    email,
    kind,
    url,
    status,
    error,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** 244 random bits, the same form `0023` makes. */
function newToken(): string {
  return `${randomUUID()}${randomUUID()}`.replace(/-/g, '');
}

/** PostgREST's answer to `0023`'s `P0002`: no such group or job of the caller's. */
const NOT_FOUND = 'P0002';

type Row = QueuedInvitation & { provider_message_id: string | null };

/** The dev-mode counterpart: dev mode has one user and no auth, so every group and job is the
 * caller's. */
export function createInMemoryInvitationStore(now: () => number = Date.now): InvitationStore {
  const rows: Row[] = [];
  const suppressed = new Set<string>();
  const stamp = () => new Date(now()).toISOString();
  const patch = (id: string, change: Partial<Row>) => {
    const row = rows.find((each) => each.id === id);
    if (row) Object.assign(row, change, { updated_at: stamp() });
  };

  return {
    async queueInvitations(groupId, input) {
      const created = input.recipients.map((recipient): Row => {
        const email = recipient.email.toLowerCase();
        return {
          id: randomUUID(),
          group_id: groupId,
          membership_id: recipient.membership_id,
          job_id: input.job_id,
          email,
          kind: input.kind,
          url: input.url,
          status: suppressed.has(email) ? 'suppressed' : 'queued',
          error: null,
          created_at: stamp(),
          updated_at: stamp(),
          unsubscribe_token: newToken(),
          provider_message_id: null,
        };
      });
      rows.push(...created);
      return created.map((row) => ({
        ...invitationOf(row),
        unsubscribe_token: row.unsubscribe_token,
      }));
    },

    async recordSent(id, providerMessageId) {
      patch(id, { status: 'sent', provider_message_id: providerMessageId, error: null });
    },

    async recordFailed(id, error) {
      patch(id, { status: 'failed', error });
    },

    async listInvitations(groupId) {
      return rows
        .filter((row) => row.group_id === groupId)
        .reverse()
        .map(invitationOf);
    },

    async countSince(since) {
      return rows.filter((row) => Date.parse(row.created_at) >= Date.parse(since)).length;
    },

    async unsubscribe(token) {
      const row = rows.find((each) => each.unsubscribe_token === token);
      if (row === undefined) return false;
      suppressed.add(row.email);
      return true;
    },

    async recordEvent(providerMessageId, event, detail) {
      const row = rows.find((each) => each.provider_message_id === providerMessageId);
      if (row === undefined) return false;
      const keep = event === 'delivered' && ['bounced', 'complained'].includes(row.status);
      patch(row.id, { status: keep ? row.status : event, error: detail ?? row.error });
      if (event !== 'delivered') suppressed.add(row.email);
      return true;
    },
  };
}

/**
 * Supabase-backed, scoped to one access token: the coordinator's for their calls, the anon key
 * (passed again as `accessToken`) for `unsubscribe`, the service-role key for `recordEvent`.
 */
export function createSupabaseInvitationStore(
  url: string,
  key: string,
  accessToken: string,
): InvitationStore {
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  async function update(id: string, change: Record<string, unknown>) {
    const { error } = await client
      .from('email_invitation')
      .update({ ...change, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  return {
    async queueInvitations(groupId, input) {
      const { data, error } = await client.rpc('queue_email_invitations', {
        target_group: groupId,
        target_job: input.job_id,
        invite_kind: input.kind,
        invite_url: input.url,
        recipients: input.recipients,
      });
      if (error?.code === NOT_FOUND) return undefined;
      if (error) throw new Error(error.message);
      return ((data ?? []) as QueuedInvitation[]).map((row) => ({
        ...invitationOf(row),
        unsubscribe_token: row.unsubscribe_token,
      }));
    },

    async recordSent(id, providerMessageId) {
      await update(id, { status: 'sent', provider_message_id: providerMessageId, error: null });
    },

    async recordFailed(id, error) {
      await update(id, { status: 'failed', error });
    },

    async listInvitations(groupId) {
      const { data, error } = await client
        .from('email_invitation')
        .select(INVITATION_COLUMNS)
        .eq('group_id', groupId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data ?? []) as EmailInvitation[]).map(invitationOf);
    },

    async countSince(since) {
      const { count, error } = await client
        .from('email_invitation')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', since);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },

    async unsubscribe(token) {
      const { data, error } = await client.rpc('unsubscribe_email', { token });
      if (error) throw new Error(error.message);
      return data as boolean;
    },

    async recordEvent(providerMessageId, event, detail) {
      const { data, error } = await client.rpc('record_email_event', {
        message_id: providerMessageId,
        event,
        detail,
      });
      if (error) throw new Error(error.message);
      return data as boolean;
    },
  };
}
