import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KairosDb from '@kairos/db';
import type * as KairosIntegrations from '@kairos/integrations';

const connectionStoreMock = {
  listActiveConnections: vi.fn(),
  getConnectionTokens: vi.fn(),
  listSyncCalendars: vi.fn(),
  setCalendarSyncToken: vi.fn().mockResolvedValue(undefined),
  setCalendarPushedAt: vi.fn().mockResolvedValue(undefined),
  upsertConnection: vi.fn(),
  updateConnectionTokens: vi.fn().mockResolvedValue(undefined),
  setConnectionStatus: vi.fn().mockResolvedValue(undefined),
  recordProviderWon: vi.fn().mockResolvedValue(undefined),
  upsertProviderCalendars: vi.fn().mockResolvedValue([]),
  pruneProviderCalendars: vi.fn().mockResolvedValue(0),
};
const eventStoreMock = {
  listEvents: vi.fn().mockResolvedValue([]),
  listFeedCalendars: vi.fn().mockResolvedValue([]),
};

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
  exceptions: 0,
  providerWon: 0,
  readOnlyProviderEventIds: new Set<string>(),
  pulledIds: new Set<string>(),
});
const pushCalendarMock = vi
  .fn()
  .mockResolvedValue({ pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 });
const refreshGoogleAccessTokenMock = vi.fn();
const listGoogleCalendarsMock = vi.fn().mockResolvedValue([]);
const refreshIcsFeedMock = vi.fn().mockResolvedValue({ status: 'ok' });
const pullCalDavCalendarMock = vi.fn().mockResolvedValue({
  created: 0,
  updated: 0,
  deleted: 0,
  skippedInstances: 0,
  exceptions: 0,
  providerWon: 0,
  readOnlyProviderEventIds: new Set<string>(),
  pulledIds: new Set<string>(),
});
const pushCalDavCalendarMock = vi
  .fn()
  .mockResolvedValue({ pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 });
const discoverCalDavCalendarsMock = vi.fn().mockResolvedValue([]);
const pullMicrosoftCalendarMock = vi.fn().mockResolvedValue({
  created: 0,
  updated: 0,
  deleted: 0,
  skippedInstances: 0,
  exceptions: 0,
  providerWon: 0,
  readOnlyProviderEventIds: new Set<string>(),
  pulledIds: new Set<string>(),
});
const pushMicrosoftCalendarMock = vi
  .fn()
  .mockResolvedValue({ pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 });
const listMicrosoftCalendarsMock = vi.fn().mockResolvedValue([]);
const refreshMicrosoftAccessTokenMock = vi.fn();
const drained = { told: 0, dropped: 0, pending: 0 };
const drainGoogleTombstonesMock = vi.fn().mockResolvedValue(drained);
const drainCalDavTombstonesMock = vi.fn().mockResolvedValue(drained);
const drainMicrosoftTombstonesMock = vi.fn().mockResolvedValue(drained);

vi.mock('@kairos/integrations', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosIntegrations>();
  return {
    ...actual,
    pullCalendar: pullCalendarMock,
    pushCalendar: pushCalendarMock,
    refreshGoogleAccessToken: refreshGoogleAccessTokenMock,
    listGoogleCalendars: listGoogleCalendarsMock,
    refreshIcsFeed: refreshIcsFeedMock,
    pullCalDavCalendar: pullCalDavCalendarMock,
    pushCalDavCalendar: pushCalDavCalendarMock,
    discoverCalDavCalendars: discoverCalDavCalendarsMock,
    pullMicrosoftCalendar: pullMicrosoftCalendarMock,
    pushMicrosoftCalendar: pushMicrosoftCalendarMock,
    listMicrosoftCalendars: listMicrosoftCalendarsMock,
    refreshMicrosoftAccessToken: refreshMicrosoftAccessTokenMock,
    drainGoogleTombstones: drainGoogleTombstonesMock,
    drainCalDavTombstones: drainCalDavTombstonesMock,
    drainMicrosoftTombstones: drainMicrosoftTombstonesMock,
  };
});

const { runSyncSweep, syncConnection, DISCOVERY_INTERVAL_MS, FEED_REFRESH_INTERVAL_MS } =
  await import('../src/sync-loop.js');
// A dynamic import, not a static one: `@kairos/integrations` is mocked above, and a static
// import of it here would force that module (and the `pullCalendarMock` etc. its factory
// closes over) to evaluate before those `const`s are initialised — a TDZ error, not a mocking
// one. `actual`'s `GoogleAuthError` passes through the mock factory's `...actual` spread
// unchanged, so this is the same class `sync-loop.ts` checks `instanceof` against.
const { GoogleAuthError } = await import('@kairos/integrations');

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
    connectionStoreMock.listActiveConnections.mockResolvedValue([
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

  // #285: what was deleted in Kairos goes to the provider before the pull, which would otherwise
  // bring it straight back.
  it('drains the calendar before it pulls, and skips it while a tombstone waits', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue(activeTokens);
    const calendar = {
      id: 'cal-1',
      account_connection_id: 'conn-1',
      provider_calendar_id: 'primary',
      name: 'Work',
      colour: '#fff',
      writable: true,
      sync_token: null,
      pushed_at: null,
    };
    connectionStoreMock.listSyncCalendars.mockResolvedValue([calendar]);

    await runSyncSweep(options);
    expect(drainGoogleTombstonesMock).toHaveBeenCalledWith('access-1', calendar, eventStoreMock);
    expect(drainGoogleTombstonesMock.mock.invocationCallOrder[0]).toBeLessThan(
      pullCalendarMock.mock.invocationCallOrder[0]!,
    );

    vi.clearAllMocks();
    drainGoogleTombstonesMock.mockResolvedValueOnce({ told: 0, dropped: 0, pending: 1 });
    const onError = vi.fn();
    await runSyncSweep({ ...options, onError });
    expect(pullCalendarMock).not.toHaveBeenCalled();
    expect(pushCalendarMock).not.toHaveBeenCalled();
    expect(String(onError.mock.calls[0]![0])).toContain('cal-1');
    // Not a failed connection: the next sweep tries again.
    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
  });

  it('skips a connection with no stored tokens', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue(null);

    await runSyncSweep(options);
    expect(pullCalendarMock).not.toHaveBeenCalled();
  });

  it('refreshes a near-expired access token and persists it before syncing', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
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
    // #211: a refresh persists against the connection by id (updateConnectionTokens), not by
    // re-finding "the caller's Google row" (upsertConnection) — the latter now needs an
    // account to key by, which a refresh doesn't have and shouldn't need.
    expect(connectionStoreMock.updateConnectionTokens).toHaveBeenCalledWith(
      'conn-1',
      expect.objectContaining({ accessToken: 'access-2', refreshToken: 'refresh-1' }),
    );
    expect(pullCalendarMock.mock.calls[0]![0]).toBe('access-2');
  });

  it("one connection's failure does not stop the sweep from reaching the next one", async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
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

  it('#209: a sweep that completes without throwing marks the connection active', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue(activeTokens);
    connectionStoreMock.listSyncCalendars.mockResolvedValue([]);

    await runSyncSweep(options);

    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith('conn-1', 'active');
  });

  it('#209: a GoogleAuthError sets reauth_required — the grant itself is gone', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockRejectedValue(new GoogleAuthError('401 revoked'));

    await runSyncSweep({ ...options, onError: vi.fn() });

    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith(
      'conn-1',
      'reauth_required',
    );
  });

  it('#257: tokens that no longer decrypt also set reauth_required — same way out', async () => {
    const { TokenDecryptError } = await import('@kairos/db');
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockRejectedValue(new TokenDecryptError('bad tag'));

    await runSyncSweep({ ...options, onError: vi.fn() });

    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith(
      'conn-1',
      'reauth_required',
    );
  });

  it('#210: threads pushCalendar a callback that records a provider win against this connection', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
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
    pushCalendarMock.mockImplementationOnce(async (...args: unknown[]) => {
      const onProviderWon = args[6] as ((eventId: string) => Promise<void>) | undefined;
      await onProviderWon?.('event-1');
      return { pushed: 0, providerWon: 1, skippedReadOnly: 0, failed: 0 };
    });

    await runSyncSweep(options);

    expect(connectionStoreMock.recordProviderWon).toHaveBeenCalledWith('conn-1', 'event-1');
  });

  it('#209: any other repeated failure sets error, not reauth_required', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' },
    ]);
    connectionStoreMock.getConnectionTokens.mockRejectedValue(new Error('transient outage'));

    await runSyncSweep({ ...options, onError: vi.fn() });

    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith('conn-1', 'error');
  });

  // #235 criterion 3 (owner, 2026-09-24): the sweep rediscovers calendars about once an hour per
  // connection — one calendarList call an hour, not one every 30-second sweep.
  describe('calendar rediscovery (#235)', () => {
    const connection = { id: 'conn-1', provider: 'google', status: 'active', created_at: 'now' };

    function arrange() {
      connectionStoreMock.listActiveConnections.mockResolvedValue([connection]);
      connectionStoreMock.getConnectionTokens.mockResolvedValue(activeTokens);
      connectionStoreMock.listSyncCalendars.mockResolvedValue([]);
      listGoogleCalendarsMock.mockResolvedValue([
        { id: 'primary', summary: 'Work', accessRole: 'owner' },
        { id: 'shared', summary: 'Team', accessRole: 'reader' },
      ]);
    }

    it('mirrors new calendars and prunes deleted ones on a connection it has not seen yet', async () => {
      arrange();
      await runSyncSweep(options, new Map(), 1_000_000);

      expect(listGoogleCalendarsMock).toHaveBeenCalledWith('access-1');
      expect(connectionStoreMock.upsertProviderCalendars).toHaveBeenCalledWith('conn-1', [
        { providerCalendarId: 'primary', name: 'Work', writable: true },
        { providerCalendarId: 'shared', name: 'Team', writable: false },
      ]);
      expect(connectionStoreMock.pruneProviderCalendars).toHaveBeenCalledWith('conn-1', [
        'primary',
        'shared',
      ]);
    });

    it('does not rediscover again within the hour', async () => {
      arrange();
      const discoveredAt = new Map<string, number>();
      await runSyncSweep(options, discoveredAt, 1_000_000);
      await runSyncSweep(options, discoveredAt, 1_000_000 + DISCOVERY_INTERVAL_MS - 1);

      expect(listGoogleCalendarsMock).toHaveBeenCalledTimes(1);
    });

    it('rediscovers once the hour has passed', async () => {
      arrange();
      const discoveredAt = new Map<string, number>();
      await runSyncSweep(options, discoveredAt, 1_000_000);
      await runSyncSweep(options, discoveredAt, 1_000_000 + DISCOVERY_INTERVAL_MS);

      expect(listGoogleCalendarsMock).toHaveBeenCalledTimes(2);
    });
  });

  // #160: subscribed feeds refresh on the same sweep, each about every 15 minutes, scheduled from
  // `feed_refreshed_at` in the database rather than process memory.
  describe('ICS feeds (#160)', () => {
    const NOW = Date.parse('2026-09-24T08:00:00.000Z');
    const feed = (id: string, refreshedAt: string | null) => ({
      id,
      name: id,
      feed_url: `https://example.com/${id}.ics`,
      feed_etag: null,
      feed_last_modified: null,
      feed_refreshed_at: refreshedAt,
      feed_error: null,
      home_tz: 'Europe/Zagreb',
    });

    it('refreshes a feed never refreshed or refreshed long enough ago, and skips a fresh one', async () => {
      connectionStoreMock.listActiveConnections.mockResolvedValue([]);
      eventStoreMock.listFeedCalendars.mockResolvedValue([
        feed('never', null),
        feed('stale', new Date(NOW - FEED_REFRESH_INTERVAL_MS).toISOString()),
        feed('fresh', new Date(NOW - 60_000).toISOString()),
      ]);

      await runSyncSweep(options, new Map(), NOW);

      expect(refreshIcsFeedMock.mock.calls.map(([f]) => (f as { id: string }).id)).toEqual([
        'never',
        'stale',
      ]);
    });

    it("one feed's failure does not stop the next", async () => {
      connectionStoreMock.listActiveConnections.mockResolvedValue([]);
      eventStoreMock.listFeedCalendars.mockResolvedValue([feed('a', null), feed('b', null)]);
      refreshIcsFeedMock.mockRejectedValueOnce(new Error('database blip'));
      const onError = vi.fn();

      await runSyncSweep({ ...options, onError }, new Map(), NOW);

      expect(refreshIcsFeedMock).toHaveBeenCalledTimes(2);
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'database blip' }));
    });
  });

  // #158: the sweep runs every provider's connections, not only Google's.
  it('syncs an iCloud connection through CalDAV with its stored app-specific password', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      {
        id: 'conn-icloud',
        provider: 'caldav',
        status: 'active',
        account_email: 'me@icloud.com',
        created_at: 'now',
      },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue({
      accessToken: 'app-password',
      refreshToken: '',
      expiresAt: '9999-12-31T23:59:59.000Z',
    });
    connectionStoreMock.listSyncCalendars.mockResolvedValue([
      {
        id: 'cal-icloud',
        account_connection_id: 'conn-icloud',
        provider_calendar_id: 'https://p42-caldav.icloud.com/1/calendars/home/',
        name: 'Home',
        colour: '#fff',
        writable: true,
        sync_token: null,
        pushed_at: null,
      },
    ]);
    eventStoreMock.listFeedCalendars.mockResolvedValue([]);

    await runSyncSweep(options);

    expect(discoverCalDavCalendarsMock).toHaveBeenCalledWith(
      { username: 'me@icloud.com', password: 'app-password' },
      'https://caldav.icloud.com',
    );
    expect(pullCalDavCalendarMock).toHaveBeenCalledTimes(1);
    expect(pushCalDavCalendarMock).toHaveBeenCalledTimes(1);
    expect(pullCalendarMock).not.toHaveBeenCalled();
    expect(refreshGoogleAccessTokenMock).not.toHaveBeenCalled();
    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith('conn-icloud', 'active');
  });

  it('syncs a Microsoft connection through Graph, refreshing and keeping the rotated token', async () => {
    connectionStoreMock.listActiveConnections.mockResolvedValue([
      {
        id: 'conn-ms',
        provider: 'microsoft',
        status: 'active',
        account_email: 'me@outlook.com',
        created_at: 'now',
      },
    ]);
    connectionStoreMock.getConnectionTokens.mockResolvedValue({
      accessToken: 'ms-old',
      refreshToken: 'ms-r1',
      expiresAt: new Date(Date.now() + 1000).toISOString(),
    });
    connectionStoreMock.listSyncCalendars.mockResolvedValue([
      {
        id: 'cal-ms',
        account_connection_id: 'conn-ms',
        provider_calendar_id: 'outlook-cal',
        name: 'Calendar',
        colour: '#fff',
        writable: true,
        sync_token: null,
        pushed_at: null,
      },
    ]);
    refreshMicrosoftAccessTokenMock.mockResolvedValue({
      accessToken: 'ms-new',
      refreshToken: 'ms-r2',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    eventStoreMock.listFeedCalendars.mockResolvedValue([]);

    await runSyncSweep({
      ...options,
      microsoftOAuth: { clientId: 'c', clientSecret: 's', redirectUri: 'r' },
    });

    expect(connectionStoreMock.updateConnectionTokens).toHaveBeenCalledWith(
      'conn-ms',
      expect.objectContaining({ accessToken: 'ms-new', refreshToken: 'ms-r2' }),
    );
    expect(listMicrosoftCalendarsMock).toHaveBeenCalledWith('ms-new');
    expect(pullMicrosoftCalendarMock).toHaveBeenCalledTimes(1);
    expect(pushMicrosoftCalendarMock).toHaveBeenCalledTimes(1);
    expect(connectionStoreMock.setConnectionStatus).toHaveBeenCalledWith('conn-ms', 'active');
  });
});

describe('syncConnection', () => {
  const connectionStore = connectionStoreMock as unknown as KairosDb.ConnectionStore;
  const eventStore = eventStoreMock as unknown as KairosDb.EventStore;

  // #420: `Sync now` landing while the sweep syncs the same connection read the calendar's events
  // before either had inserted, and the second insert of a new event hit the unique index.
  it('runs one connection one sync at a time, so a second waits for the first (#420)', async () => {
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
        pushed_at: 'then',
      },
    ]);
    let release!: () => void;
    const pulled = await pullCalendarMock();
    pullCalendarMock.mockReturnValueOnce(
      new Promise((resolve) => (release = () => resolve(pulled))),
    );
    const connection = { id: 'conn-1', provider: 'google' as const, account_email: null };
    const oauth = { google: options.googleOAuth };

    const sweep = syncConnection(connectionStore, eventStore, connection, oauth, 'UTC', false);
    const syncNow = syncConnection(connectionStore, eventStore, connection, oauth, 'UTC', false);
    await vi.waitFor(() => expect(pullCalendarMock).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 10));
    // The first call above was this test's own; the sweep's pull is the second, still waiting.
    expect(pullCalendarMock).toHaveBeenCalledTimes(2);

    release();
    await Promise.all([sweep, syncNow]);
    expect(pullCalendarMock).toHaveBeenCalledTimes(3);
    expect(pushCalendarMock.mock.invocationCallOrder[0]).toBeLessThan(
      pullCalendarMock.mock.invocationCallOrder[2]!,
    );
  });

  it('lets the next sync run after one that threw (#420)', async () => {
    connectionStoreMock.getConnectionTokens.mockRejectedValueOnce(new Error('boom'));
    connectionStoreMock.getConnectionTokens.mockResolvedValue(activeTokens);
    connectionStoreMock.listSyncCalendars.mockResolvedValue([]);
    const connection = { id: 'conn-1', provider: 'google' as const, account_email: null };
    const oauth = { google: options.googleOAuth };

    const first = syncConnection(connectionStore, eventStore, connection, oauth, 'UTC', false);
    const second = syncConnection(connectionStore, eventStore, connection, oauth, 'UTC', false);
    await expect(first).rejects.toThrow('boom');
    await expect(second).resolves.toBe(0);
  });
});
