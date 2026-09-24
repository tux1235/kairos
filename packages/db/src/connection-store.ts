/** Mirrors `account_connection` (0001_init.sql), minus `tokens` — never handed back to a caller,
 * only decrypted internally for a provider call (SSD §12.2: never sent to the client). */
export interface AccountConnection {
  id: string;
  provider: 'google' | 'microsoft' | 'caldav';
  status: 'active' | 'reauth_required' | 'revoked' | 'error';
  /** The provider account's own display address (0008, #211) — for Google, its primary
   * calendar's id. `null` until #158 gives a non-Google provider its own way to key one. */
  account_email: string | null;
  created_at: string;
}

/**
 * What `account_connection.tokens` holds, encrypted. OAuth providers (Google, Microsoft) use all
 * three as named. **CalDAV (#158) has no OAuth**: `accessToken` is the app-specific password,
 * `refreshToken` is empty, and `expiresAt` is far future (it never expires; a revoked password is
 * a `401`). The username is `account_email`.
 */
export interface ProviderTokens {
  accessToken: string;
  refreshToken: string;
  /** UTC instant the access token expires. */
  expiresAt: string;
}

/** A `calendar` row that mirrors a provider calendar — the columns #157's sync engine needs that
 * `EventStore.listCalendars()`'s public `Calendar` shape (openapi.yaml) deliberately omits. */
export interface SyncCalendar {
  id: string;
  account_connection_id: string;
  provider_calendar_id: string;
  name: string;
  colour: string;
  writable: boolean;
  /** This calendar's own incremental sync token (0007: Google issues one per calendar, not per
   * connection). `null` means the next sync must be a full sync. */
  sync_token: string | null;
  /** The local-changes push watermark (0007): the last time a push sweep for this calendar
   * completed. `null` means every linked event is still eligible for its first push sweep. */
  pushed_at: string | null;
}

export interface NewProviderCalendar {
  providerCalendarId: string;
  name: string;
  colour?: string;
  writable?: boolean;
}

/** Mirrors `sync_conflict` (0009, #210/ADR-012) — one row per provider win, replicated to the
 * client via PowerSync (infra/powersync/sync-streams.yaml), never over REST (ADR-012 decision 2).
 * `reason` only ever carries `'provider_won'` today; see the ADR for why the column stays open. */
export interface SyncConflict {
  id: string;
  event_id: string;
  account_connection_id: string;
  reason: 'provider_won';
  occurred_at: string;
}

export type ConnectionResult<T> = { ok: true; value: T } | { ok: false; error: 'not_found' };

/**
 * The data layer #157's OAuth routes and sync engine write through. Same dual-implementation
 * pattern as `EventStore`: `createInMemoryConnectionStore` for local dev/tests, a Supabase-backed
 * one for a configured project. Token encryption (`token-crypto.ts`) happens inside the
 * implementation, never at the caller — `upsertConnection`/`getConnectionTokens` speak
 * plaintext `ProviderTokens` either way.
 *
 * `listActiveConnections` (every provider since #158) exists alongside `listConnections` for one
 * reason: the former is
 * what the background sync loop (`services/api`'s interval, running under the service-role key —
 * see `main.ts`) uses to see every user's active connections, which is exactly what RLS would
 * otherwise refuse a normal caller. A user-scoped call to it just returns that caller's own, same
 * as `listConnections`; the RLS policy is what makes it safe to expose as one method rather than
 * two, not this file.
 */
export interface ConnectionStore {
  listConnections(): Promise<AccountConnection[]>;
  listActiveConnections(): Promise<AccountConnection[]>;
  /** Finds or creates the row for *this* Google account (`accountEmail`, #211) — not just any
   * Google row the caller happens to have. Always sets `status: 'active'`. */
  upsertConnection(
    provider: AccountConnection['provider'],
    tokens: ProviderTokens,
    accountEmail: string,
  ): Promise<AccountConnection>;
  /** Updates an already-known connection's stored tokens (a refresh) without touching
   * `account_email` or looking one up — the counterpart `upsertConnection` doesn't cover
   * once a connection can no longer be found by "the caller's one Google row" alone (#211). */
  updateConnectionTokens(id: string, tokens: ProviderTokens): Promise<void>;
  setConnectionStatus(
    id: string,
    status: AccountConnection['status'],
  ): Promise<ConnectionResult<void>>;
  /** `null` when the connection has no row, is not the caller's, or carries no tokens yet. */
  getConnectionTokens(id: string): Promise<ProviderTokens | null>;
  /** Mirrors a connection's provider calendars, `source` being the connection's own provider. */
  upsertProviderCalendars(
    connectionId: string,
    calendars: NewProviderCalendar[],
  ): Promise<SyncCalendar[]>;
  /** #235: deletes this connection's mirrored calendars whose provider id is not in
   * `providerCalendarIds` — a calendar deleted at the provider goes with its events (the same
   * cascade as `deleteConnectionCalendars`), because the provider owns a mirrored calendar (owner,
   * 2026-09-24). An empty list prunes nothing: every provider account has at least one calendar,
   * so an empty list means a bad read, not "delete everything". Returns how many were removed. */
  pruneProviderCalendars(connectionId: string, providerCalendarIds: string[]): Promise<number>;
  listSyncCalendars(connectionId: string): Promise<SyncCalendar[]>;
  setCalendarSyncToken(calendarId: string, token: string | null): Promise<void>;
  setCalendarPushedAt(calendarId: string, pushedAt: string): Promise<void>;
  /** #210/ADR-012: persists one provider win — `pushCalendar`'s `onProviderWon` callback, wired
   * by every caller (services/api's manual sync route, sync-loop.ts's automatic sweep). */
  recordProviderWon(connectionId: string, eventId: string): Promise<void>;
  /** Read path for tests and any future caller that isn't the client's own PowerSync
   * subscription (ADR-012 decision 2 — the client reads the replicated table directly). */
  listSyncConflicts(connectionId: string): Promise<SyncConflict[]>;
  /** #212: clears the encrypted-at-rest tokens once a disconnect has revoked their standing at
   * the provider — a revoked connection should carry nothing left to leak or reuse. */
  clearConnectionTokens(id: string): Promise<void>;
  /** #212: removes every calendar this connection mirrors — the existing calendar -> event ->
   * event_exception/participant cascade (0001_init.sql) takes their events with them. The
   * `account_connection` row itself and its `revoked` status are untouched, so the connection's
   * own history (and #165's account list) still has a row to show. */
  deleteConnectionCalendars(connectionId: string): Promise<void>;
}
