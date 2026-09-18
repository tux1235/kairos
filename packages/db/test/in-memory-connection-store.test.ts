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
    expect(await store.listActiveGoogleConnections()).toEqual([]);
  });

  it('creates a Google connection and lists it as active', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertGoogleConnection(tokens);
    expect(connection.provider).toBe('google');
    expect(connection.status).toBe('active');
    expect(await store.listConnections()).toEqual([connection]);
    expect(await store.listActiveGoogleConnections()).toEqual([connection]);
  });

  it('reconnecting the same provider updates the existing row rather than creating a second one', async () => {
    const store = createInMemoryConnectionStore();
    const first = await store.upsertGoogleConnection(tokens);
    const second = await store.upsertGoogleConnection({ ...tokens, accessToken: 'access-2' });
    expect(second.id).toBe(first.id);
    expect(await store.listConnections()).toHaveLength(1);
    expect(await store.getConnectionTokens(first.id)).toEqual({
      ...tokens,
      accessToken: 'access-2',
    });
  });

  it('setConnectionStatus reports not_found for an unknown id', async () => {
    const store = createInMemoryConnectionStore();
    expect(await store.setConnectionStatus('nope', 'revoked')).toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('a revoked connection drops out of listActiveGoogleConnections but stays in listConnections', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertGoogleConnection(tokens);
    await store.setConnectionStatus(connection.id, 'revoked');
    expect(await store.listActiveGoogleConnections()).toEqual([]);
    expect(await store.listConnections()).toHaveLength(1);
  });

  it('getConnectionTokens returns null for a connection with none', async () => {
    const store = createInMemoryConnectionStore();
    expect(await store.getConnectionTokens('nope')).toBeNull();
  });

  it('upserts calendars for a connection, keyed on provider_calendar_id', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertGoogleConnection(tokens);
    const first = await store.upsertGoogleCalendars(connection.id, [
      { providerCalendarId: 'primary', name: 'Work' },
    ]);
    expect(first).toHaveLength(1);
    expect(first[0]!.sync_token).toBeNull();

    const second = await store.upsertGoogleCalendars(connection.id, [
      { providerCalendarId: 'primary', name: 'Work (renamed)' },
    ]);
    expect(second[0]!.id).toBe(first[0]!.id);
    expect(second[0]!.name).toBe('Work (renamed)');
    expect(await store.listSyncCalendars(connection.id)).toHaveLength(1);
  });

  it('persists a sync token onto its calendar', async () => {
    const store = createInMemoryConnectionStore();
    const connection = await store.upsertGoogleConnection(tokens);
    const [calendar] = await store.upsertGoogleCalendars(connection.id, [
      { providerCalendarId: 'primary', name: 'Work' },
    ]);
    await store.setCalendarSyncToken(calendar!.id, 'token-abc');
    const [reread] = await store.listSyncCalendars(connection.id);
    expect(reread!.sync_token).toBe('token-abc');
  });
});
