import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KairosDb from '@kairos/db';
import type * as KairosIntegrations from '@kairos/integrations';

const connectionStoreMock = {
  listActiveGoogleConnections: vi.fn(),
  getConnectionTokens: vi.fn(),
  listSyncCalendars: vi.fn(),
  setCalendarSyncToken: vi.fn().mockResolvedValue(undefined),
  setCalendarPushedAt: vi.fn().mockResolvedValue(undefined),
  upsertGoogleConnection: vi.fn(),
};
const eventStoreMock = { listEvents: vi.fn().mockResolvedValue([]) };

vi.mock('@kairos/db', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosDb>();
  return {
    ...actual,
    createSupabaseConnectionStore: vi.fn(() => connectionStoreMock),
    createSupabaseEventStore: vi.fn(() => eventStoreMock),
  };
});

const pullCalendarMock = vi.fn().mockResolvedValue({
  created: 0,
  updated: 0,
  deleted: 0,
  skippedInstances: 0,
  readOnlyProviderEventIds: new Set<string>(),
});
const pushCalendarMock = vi
  .fn()
  .mockResolvedValue({ pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 });
const refreshGoogleAccessTokenMock = vi.fn();

vi.mock('@kairos/integrations', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosIntegrations>();
  return {
    ...actual,
    pullCalendar: pullCalendarMock,
    pushCalendar: pushCalendarMock,
    refreshGoogleAccessToken: refreshGoogleAccessTokenMock,
  };
});

const { runSyncSweep } = await import('../src/sync-loop.js');

const options = {
  supabaseUrl: 'https://example.supabase.co',
  supabaseServiceRoleKey: 'service-role-key',
  tokenEncryptionKey: 'encryption-key',
  googleOAuth: {
    clientId: 'client-id',
    clientSecret: 'client-secret',
    redirectUri: 'http://127.0.0.1:3001/v1/connections/google/callback',
  },
};

const activeTokens = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('runSyncSweep', () => {
  it('pulls then pushes every calendar of every active connection', async () => {
    connectionStoreMock.listActiveGoogleConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue(activeTokens);
    connectionStoreMock.listSyncCalendars.mockResolvedValue([
      {
        id: 'cal-1',
        account_connection_id: 'conn-1',
        provider_calendar_id: 'primary',
        name: 'Work',
        colour: '#fff',
        writable: true,
        sync_token: null,
        pushed_at: null,
      },
    ]);

    await runSyncSweep(options);

    expect(pullCalendarMock).toHaveBeenCalledTimes(1);
    expect(pushCalendarMock).toHaveBeenCalledTimes(1);
    expect(pullCalendarMock.mock.calls[0]![0]).toBe('access-1');
    expect(refreshGoogleAccessTokenMock).not.toHaveBeenCalled();
  });

  it('skips a connection with no stored tokens', async () => {
    connectionStoreMock.listActiveGoogleConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue(null);

    await runSyncSweep(options);
    expect(pullCalendarMock).not.toHaveBeenCalled();
  });

  it('refreshes a near-expired access token and persists it before syncing', async () => {
    connectionStoreMock.listActiveGoogleConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue({
      ...activeTokens,
      expiresAt: new Date(Date.now() + 1000).toISOString(),
    });
    connectionStoreMock.listSyncCalendars.mockResolvedValue([
      {
        id: 'cal-1',
        account_connection_id: 'conn-1',
        provider_calendar_id: 'primary',
        name: 'Work',
        colour: '#fff',
        writable: true,
        sync_token: null,
        pushed_at: null,
      },
    ]);
    refreshGoogleAccessTokenMock.mockResolvedValue({
      accessToken: 'access-2',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });

    await runSyncSweep(options);

    expect(refreshGoogleAccessTokenMock).toHaveBeenCalled();
    expect(connectionStoreMock.upsertGoogleConnection).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: 'access-2', refreshToken: 'refresh-1' }),
    );
    expect(pullCalendarMock.mock.calls[0]![0]).toBe('access-2');
  });

  it("one connection's failure does not stop the sweep from reaching the next one", async () => {
    connectionStoreMock.listActiveGoogleConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
      { id: 'conn-2', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(activeTokens);
    connectionStoreMock.listSyncCalendars.mockResolvedValue([]);
    const onError = vi.fn();

    await runSyncSweep({ ...options, onError });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(connectionStoreMock.getConnectionTokens).toHaveBeenCalledTimes(2);
  });
});
