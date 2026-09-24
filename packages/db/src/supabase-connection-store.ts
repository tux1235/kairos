import { createClient } from '@supabase/supabase-js';
import { decryptTokens, encryptTokens } from './token-crypto.js';
import type {
  AccountConnection,
  ConnectionStore,
  NewProviderCalendar,
  ProviderTokens,
  SyncCalendar,
  SyncConflict,
} from './connection-store.js';

const CONNECTION_COLUMNS = 'id, provider, status, account_email, created_at';
const CALENDAR_COLUMNS =
  'id, account_connection_id, provider_calendar_id, name, colour, writable, sync_token, pushed_at';
const SYNC_CONFLICT_COLUMNS = 'id, event_id, account_connection_id, reason, occurred_at';

/** `account_connection.tokens`/`calendar` insert policies (`0002_rls_policies.sql`) check
 * `user_id = auth.uid()`/`owner_id = auth.uid()` — Postgres verifies the JWT and is the actual
 * authority; this just needs *a* value to put in the insert for that check to compare against.
 * An unverified decode is safe here the same way the fake PostgREST test double's is (see its own
 * comment): a wrong or spoofed `sub` only ever produces a rejected insert, never a written row. */
export function subjectFromToken(accessToken: string): string | undefined {
  try {
    const payload = accessToken.split('.')[1];
    if (!payload) return undefined;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
    };
    return claims.sub;
  } catch {
    return undefined;
  }
}

/** Postgres's default `bytea_output` is `hex`, which PostgREST mirrors on the wire: a `\x`
 * prefix followed by hex digits, both reading and writing. */
function encodeBytea(base64Ciphertext: string): string {
  return '\\x' + Buffer.from(base64Ciphertext, 'base64').toString('hex');
}

function decodeBytea(pgHex: string): string {
  const hex = pgHex.startsWith('\\x') ? pgHex.slice(2) : pgHex;
  return Buffer.from(hex, 'hex').toString('base64');
}

/**
 * A Supabase-backed connection store, scoped to one caller's access token — same shape as
 * `createSupabaseEventStore`. Pass a service-role key (and that key again as `accessToken`,
 * Supabase's own convention for a service-role JWT) instead of the anon key + a user's token to
 * get the background sync loop's cross-user view (`listActiveConnections`) — RLS is what
 * makes that distinction, not this file (see `connection-store.ts`'s own doc comment).
 */
export function createSupabaseConnectionStore(
  url: string,
  key: string,
  accessToken: string,
  encryptionKey: string,
): ConnectionStore {
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async listConnections() {
      const { data, error } = await client.from('account_connection').select(CONNECTION_COLUMNS);
      if (error) throw new Error(error.message);
      return (data ?? []) as AccountConnection[];
    },

    async listActiveConnections() {
      const { data, error } = await client
        .from('account_connection')
        .select(CONNECTION_COLUMNS)
        .eq('status', 'active');
      if (error) throw new Error(error.message);
      return (data ?? []) as AccountConnection[];
    },

    async upsertConnection(provider, tokens: ProviderTokens, accountEmail: string) {
      const encrypted = encodeBytea(encryptTokens(JSON.stringify(tokens), encryptionKey));
      const { data: existing, error: findError } = await client
        .from('account_connection')
        .select('id')
        .eq('provider', provider)
        .eq('account_email', accountEmail);
      if (findError) throw new Error(findError.message);
      let existingId = (existing ?? [])[0]?.id as string | undefined;

      // #233: `0008_google_account_identity.sql` added `account_email` without backfilling it,
      // so a connection made before that migration still carries `account_email: null` —
      // `.eq('account_email', accountEmail)` above can never match NULL (SQL, not a PostgREST
      // quirk), so the first reconnect after the migration found no row and inserted a
      // duplicate. Before #211, a user had at most one Google connection, so a lone NULL row
      // here is that legacy connection: reuse and backfill it instead of creating a second one.
      if (existingId === undefined && provider === 'google') {
        const { data: legacy, error: legacyError } = await client
          .from('account_connection')
          .select('id')
          .eq('provider', 'google')
          .is('account_email', null);
        if (legacyError) throw new Error(legacyError.message);
        existingId = (legacy ?? [])[0]?.id as string | undefined;
      }

      if (existingId !== undefined) {
        const { data, error } = await client
          .from('account_connection')
          .update({ tokens: encrypted, status: 'active', account_email: accountEmail })
          .eq('id', existingId)
          .select(CONNECTION_COLUMNS)
          .single();
        if (error) throw new Error(error.message);
        return data as AccountConnection;
      }

      const { data, error } = await client
        .from('account_connection')
        .insert({
          provider,
          tokens: encrypted,
          status: 'active',
          account_email: accountEmail,
          user_id: subjectFromToken(accessToken),
        })
        .select(CONNECTION_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return data as AccountConnection;
    },

    async updateConnectionTokens(id, tokens) {
      const encrypted = encodeBytea(encryptTokens(JSON.stringify(tokens), encryptionKey));
      const { error } = await client
        .from('account_connection')
        .update({ tokens: encrypted })
        .eq('id', id);
      if (error) throw new Error(error.message);
    },

    async setConnectionStatus(id, status) {
      const { data, error } = await client
        .from('account_connection')
        .update({ status })
        .eq('id', id)
        .select('id');
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) return { ok: false, error: 'not_found' };
      return { ok: true, value: undefined };
    },

    async getConnectionTokens(id) {
      const { data, error } = await client.from('account_connection').select('tokens').eq('id', id);
      if (error) throw new Error(error.message);
      const row = (data ?? [])[0] as { tokens: string | null } | undefined;
      if (!row?.tokens) return null;
      return JSON.parse(decryptTokens(decodeBytea(row.tokens), encryptionKey)) as ProviderTokens;
    },

    async upsertProviderCalendars(connectionId, newCalendars: NewProviderCalendar[]) {
      // A mirrored calendar's `source` is its connection's provider (#158).
      const { data: owner, error: ownerError } = await client
        .from('account_connection')
        .select('provider')
        .eq('id', connectionId);
      if (ownerError) throw new Error(ownerError.message);
      const source = ((owner ?? [])[0] as { provider?: string } | undefined)?.provider ?? 'google';
      const saved: SyncCalendar[] = [];
      for (const input of newCalendars) {
        const { data: existing, error: findError } = await client
          .from('calendar')
          .select(CALENDAR_COLUMNS)
          .eq('account_connection_id', connectionId)
          .eq('provider_calendar_id', input.providerCalendarId);
        if (findError) throw new Error(findError.message);
        const existingRow = (existing ?? [])[0] as { id: string } | undefined;

        if (existingRow !== undefined) {
          const { data, error } = await client
            .from('calendar')
            .update({ name: input.name })
            .eq('id', existingRow.id)
            .select(CALENDAR_COLUMNS)
            .single();
          if (error) throw new Error(error.message);
          saved.push(data as SyncCalendar);
          continue;
        }

        const { data, error } = await client
          .from('calendar')
          .insert({
            account_connection_id: connectionId,
            provider_calendar_id: input.providerCalendarId,
            source,
            name: input.name,
            colour: input.colour ?? '#3B82F6',
            writable: input.writable ?? true,
            owner_id: subjectFromToken(accessToken),
          })
          .select(CALENDAR_COLUMNS)
          .single();
        if (error) throw new Error(error.message);
        saved.push(data as SyncCalendar);
      }
      return saved;
    },

    async pruneProviderCalendars(connectionId, providerCalendarIds) {
      if (providerCalendarIds.length === 0) return 0;
      // Filtered here rather than with PostgREST's `not.in.(...)`: Google calendar ids carry `@`,
      // `#` and `.`, which that list syntax would need quoting for.
      const keep = new Set(providerCalendarIds);
      const { data, error } = await client
        .from('calendar')
        .select('id, provider_calendar_id')
        .eq('account_connection_id', connectionId);
      if (error) throw new Error(error.message);
      const gone = ((data ?? []) as { id: string; provider_calendar_id: string }[]).filter(
        (row) => !keep.has(row.provider_calendar_id),
      );
      for (const row of gone) {
        const { error: deleteError } = await client.from('calendar').delete().eq('id', row.id);
        if (deleteError) throw new Error(deleteError.message);
      }
      return gone.length;
    },

    async listSyncCalendars(connectionId) {
      const { data, error } = await client
        .from('calendar')
        .select(CALENDAR_COLUMNS)
        .eq('account_connection_id', connectionId);
      if (error) throw new Error(error.message);
      return (data ?? []) as SyncCalendar[];
    },

    async setCalendarSyncToken(calendarId, token) {
      const { error } = await client
        .from('calendar')
        .update({ sync_token: token })
        .eq('id', calendarId);
      if (error) throw new Error(error.message);
    },

    async setCalendarPushedAt(calendarId, pushedAt) {
      const { error } = await client
        .from('calendar')
        .update({ pushed_at: pushedAt })
        .eq('id', calendarId);
      if (error) throw new Error(error.message);
    },

    async recordProviderWon(connectionId, eventId) {
      const { error } = await client.from('sync_conflict').insert({
        event_id: eventId,
        account_connection_id: connectionId,
        reason: 'provider_won',
      });
      if (error) throw new Error(error.message);
    },

    async listSyncConflicts(connectionId) {
      const { data, error } = await client
        .from('sync_conflict')
        .select(SYNC_CONFLICT_COLUMNS)
        .eq('account_connection_id', connectionId);
      if (error) throw new Error(error.message);
      return (data ?? []) as SyncConflict[];
    },

    async clearConnectionTokens(id) {
      const { error } = await client
        .from('account_connection')
        .update({ tokens: null })
        .eq('id', id);
      if (error) throw new Error(error.message);
    },

    async deleteConnectionCalendars(connectionId) {
      const { error } = await client
        .from('calendar')
        .delete()
        .eq('account_connection_id', connectionId);
      if (error) throw new Error(error.message);
    },
  };
}
