import { randomUUID } from 'node:crypto';
import type {
  AccountConnection,
  ConnectionStore,
  NewProviderCalendar,
  ProviderTokens,
  SyncCalendar,
  SyncConflict,
} from './connection-store.js';

/** In-process connection store, mirroring `createInMemoryEventStore` — the local-dev/test
 * fallback used whenever no Supabase project is configured. Single-user (like the rest of the
 * dev store), so `listConnections` and `listActiveGoogleConnections` return the same thing here;
 * they diverge only under RLS vs. the service role (see `connection-store.ts`). */
export function createInMemoryConnectionStore(): ConnectionStore {
  const connections = new Map<string, AccountConnection>();
  const tokens = new Map<string, ProviderTokens>();
  const calendars = new Map<string, SyncCalendar>();
  const syncConflicts = new Map<string, SyncConflict>();

  return {
    async listConnections() {
      return [...connections.values()];
    },

    async listActiveGoogleConnections() {
      return [...connections.values()].filter(
        (connection) => connection.provider === 'google' && connection.status === 'active',
      );
    },

    async upsertGoogleConnection(providerTokens: ProviderTokens, accountEmail: string) {
      const existing = [...connections.values()].find(
        (c) => c.provider === 'google' && c.account_email === accountEmail,
      );
      const connection: AccountConnection = existing ?? {
        id: randomUUID(),
        provider: 'google',
        status: 'active',
        account_email: accountEmail,
        created_at: new Date().toISOString(),
      };
      connection.status = 'active';
      connections.set(connection.id, connection);
      tokens.set(connection.id, providerTokens);
      return connection;
    },

    async updateConnectionTokens(id, providerTokens) {
      tokens.set(id, providerTokens);
    },

    async setConnectionStatus(id, status) {
      const connection = connections.get(id);
      if (!connection) return { ok: false, error: 'not_found' };
      connection.status = status;
      return { ok: true, value: undefined };
    },

    async getConnectionTokens(id) {
      return tokens.get(id) ?? null;
    },

    async upsertGoogleCalendars(connectionId, newCalendars: NewProviderCalendar[]) {
      const saved: SyncCalendar[] = [];
      for (const input of newCalendars) {
        const existing = [...calendars.values()].find(
          (c) =>
            c.account_connection_id === connectionId &&
            c.provider_calendar_id === input.providerCalendarId,
        );
        const calendar: SyncCalendar = existing ?? {
          id: randomUUID(),
          account_connection_id: connectionId,
          provider_calendar_id: input.providerCalendarId,
          name: input.name,
          colour: input.colour ?? '#3B82F6',
          writable: input.writable ?? true,
          sync_token: null,
          pushed_at: null,
        };
        calendar.name = input.name;
        calendars.set(calendar.id, calendar);
        saved.push(calendar);
      }
      return saved;
    },

    async pruneProviderCalendars(connectionId, providerCalendarIds) {
      if (providerCalendarIds.length === 0) return 0;
      const keep = new Set(providerCalendarIds);
      let removed = 0;
      for (const [id, calendar] of calendars) {
        if (
          calendar.account_connection_id === connectionId &&
          !keep.has(calendar.provider_calendar_id)
        ) {
          calendars.delete(id);
          removed += 1;
        }
      }
      return removed;
    },

    async listSyncCalendars(connectionId) {
      return [...calendars.values()].filter((c) => c.account_connection_id === connectionId);
    },

    async setCalendarSyncToken(calendarId, token) {
      const calendar = calendars.get(calendarId);
      if (calendar) calendar.sync_token = token;
    },

    async setCalendarPushedAt(calendarId, pushedAt) {
      const calendar = calendars.get(calendarId);
      if (calendar) calendar.pushed_at = pushedAt;
    },

    async recordProviderWon(connectionId, eventId) {
      const id = randomUUID();
      syncConflicts.set(id, {
        id,
        event_id: eventId,
        account_connection_id: connectionId,
        reason: 'provider_won',
        occurred_at: new Date().toISOString(),
      });
    },

    async listSyncConflicts(connectionId) {
      return [...syncConflicts.values()].filter((c) => c.account_connection_id === connectionId);
    },

    async clearConnectionTokens(id) {
      tokens.delete(id);
    },

    async deleteConnectionCalendars(connectionId) {
      for (const [id, calendar] of calendars) {
        if (calendar.account_connection_id === connectionId) calendars.delete(id);
      }
    },
  };
}
