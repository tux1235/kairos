import { describe, expect, it } from 'vitest';
import { createInMemoryConnectionStore } from '../src/in-memory-connection-store.js';

const tokens = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: '2026-09-19T00:00:00Z',
};

describe('createInMemoryConnectionStore', () => {
  it('has no connections until one is upserted', async () => {
    const store = createInMemoryConnectionStore();
    expect(await store.listConnections()).toEqual([]);
    expect(await store.listActiveConnections()).toEqual([]);
  });

  it('creates a Google connection and lists it as active', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    expect(connection.provider).toBe('google');
    expect(connection.status).toBe('active');
    expect(connection.account_email).toBe('me@gmail.com');
    expect(await store.listConnections()).toEqual([connection]);
    expect(await store.listActiveConnections()).toEqual([connection]);
  });

  it('reconnecting the same account updates the existing row rather than creating a second one', async () => {
    const store = createInMemoryConnectionStore();
    const first = await store.upsertConnection('google', tokens, 'me@gmail.com');
    const second = await store.upsertConnection(
      'google',
      { ...tokens, accessToken: 'access-2' },
      'me@gmail.com',
    );
    expect(second.id).toBe(first.id);
    expect(await store.listConnections()).toHaveLength(1);
    expect(await store.getConnectionTokens(first.id)).toEqual({
      ...tokens,
      accessToken: 'access-2',
    });
  });

  it('#211: a second Google account creates a second connection rather than overwriting the first', async () => {
    const store = createInMemoryConnectionStore();
    const first = await store.upsertConnection('google', tokens, 'work@gmail.com');
    const second = await store.upsertConnection(
      'google',
      { ...tokens, accessToken: 'access-2' },
      'personal@gmail.com',
    );
    expect(second.id).not.toBe(first.id);
    expect(await store.listConnections()).toHaveLength(2);
    expect(await store.getConnectionTokens(first.id)).toEqual(tokens);
    expect(await store.getConnectionTokens(second.id)).toEqual({
      ...tokens,
      accessToken: 'access-2',
    });
  });

  it('updateConnectionTokens persists a refresh against the connection by id, not by account', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    await store.updateConnectionTokens(connection.id, { ...tokens, accessToken: 'refreshed' });
    expect(await store.getConnectionTokens(connection.id)).toEqual({
      ...tokens,
      accessToken: 'refreshed',
    });
    // The connection's own identity is untouched by a refresh.
    expect((await store.listConnections())[0]!.account_email).toBe('me@gmail.com');
  });

  it('setConnectionStatus reports not_found for an unknown id', async () => {
    const store = createInMemoryConnectionStore();
    expect(await store.setConnectionStatus('nope', 'revoked')).toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('a revoked connection drops out of listActiveConnections but stays in listConnections', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    await store.setConnectionStatus(connection.id, 'revoked');
    expect(await store.listActiveConnections()).toEqual([]);
    expect(await store.listConnections()).toHaveLength(1);
  });

  it('getConnectionTokens returns null for a connection with none', async () => {
    const store = createInMemoryConnectionStore();
    expect(await store.getConnectionTokens('nope')).toBeNull();
  });

  it('upserts calendars for a connection, keyed on provider_calendar_id', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    const first = await store.upsertProviderCalendars(connection.id, [
      { providerCalendarId: 'primary', name: 'Work' },
    ]);
    expect(first).toHaveLength(1);
    expect(first[0]!.sync_token).toBeNull();

    const second = await store.upsertProviderCalendars(connection.id, [
      { providerCalendarId: 'primary', name: 'Work (renamed)' },
    ]);
    expect(second[0]!.id).toBe(first[0]!.id);
    expect(second[0]!.name).toBe('Work (renamed)');
    expect(await store.listSyncCalendars(connection.id)).toHaveLength(1);
  });

  it('persists a sync token onto its calendar', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    const [calendar] = await store.upsertProviderCalendars(connection.id, [
      { providerCalendarId: 'primary', name: 'Work' },
    ]);
    await store.setCalendarSyncToken(calendar!.id, 'token-abc');
    const [reread] = await store.listSyncCalendars(connection.id);
    expect(reread!.sync_token).toBe('token-abc');
  });

  it('#210: records a provider win and lists it back, scoped to its connection', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    const other = await store.upsertConnection(
      'google',
      { ...tokens, accessToken: 'access-2' },
      'other@gmail.com',
    );

    await store.recordProviderWon(connection.id, 'event-1');
    await store.recordProviderWon(other.id, 'event-2');

    const mine = await store.listSyncConflicts(connection.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      event_id: 'event-1',
      account_connection_id: connection.id,
      reason: 'provider_won',
    });
    expect(await store.listSyncConflicts(other.id)).toHaveLength(1);
  });

  it('#212: clearConnectionTokens removes the stored tokens without touching the connection row', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');
    await store.clearConnectionTokens(connection.id);
    expect(await store.getConnectionTokens(connection.id)).toBeNull();
    expect(await store.listConnections()).toHaveLength(1);
  });

  it("#212: deleteConnectionCalendars removes this connection's calendars, not another's", async () => {
    const store = createInMemoryConnectionStore();
    const mine = await store.upsertConnection('google', tokens, 'me@gmail.com');
    const other = await store.upsertConnection(
      'google',
      { ...tokens, accessToken: 'access-2' },
      'other@gmail.com',
    );
    await store.upsertProviderCalendars(mine.id, [{ providerCalendarId: 'primary', name: 'Work' }]);
    await store.upsertProviderCalendars(other.id, [
      { providerCalendarId: 'primary', name: 'Other' },
    ]);

    await store.deleteConnectionCalendars(mine.id);

    expect(await store.listSyncCalendars(mine.id)).toEqual([]);
    expect(await store.listSyncCalendars(other.id)).toHaveLength(1);
  });
  it('#235: pruneProviderCalendars removes a calendar gone from the provider, keeps the rest', async () => {
    const store = createInMemoryConnectionStore();
    const mine = await store.upsertConnection('google', tokens, 'me@gmail.com');
    const other = await store.upsertConnection(
      'google',
      { ...tokens, accessToken: 'access-2' },
      'other@gmail.com',
    );
    await store.upsertProviderCalendars(mine.id, [
      { providerCalendarId: 'primary', name: 'Work' },
      { providerCalendarId: 'gone', name: 'Deleted at Google' },
    ]);
    await store.upsertProviderCalendars(other.id, [{ providerCalendarId: 'gone', name: 'Other' }]);

    expect(await store.pruneProviderCalendars(mine.id, ['primary'])).toBe(1);

    expect((await store.listSyncCalendars(mine.id)).map((c) => c.provider_calendar_id)).toEqual([
      'primary',
    ]);
    expect(await store.listSyncCalendars(other.id)).toHaveLength(1);
  });

  it('#235: pruneProviderCalendars removes nothing when handed an empty list', async () => {
    const store = createInMemoryConnectionStore();
    const mine = await store.upsertConnection('google', tokens, 'me@gmail.com');
    await store.upsertProviderCalendars(mine.id, [{ providerCalendarId: 'primary', name: 'Work' }]);

    expect(await store.pruneProviderCalendars(mine.id, [])).toBe(0);
    expect(await store.listSyncCalendars(mine.id)).toHaveLength(1);
  });

  it('#158: keys a connection by provider and address, so Google and iCloud under one address stay two', async () => {
    const store = createInMemoryConnectionStore();
    const google = await store.upsertConnection('google', tokens, 'me@example.com');
    const icloud = await store.upsertConnection('caldav', tokens, 'me@example.com');
    expect(icloud.id).not.toBe(google.id);
    expect(icloud.provider).toBe('caldav');
    expect((await store.listActiveConnections()).map((c) => c.provider).sort()).toEqual([
      'caldav',
      'google',
    ]);
  });
});
