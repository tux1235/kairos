import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createSupabaseConnectionStore } from '../src/supabase-connection-store.js';
import {
  startFakePostgrest,
  makeTestToken,
  makeServiceRoleToken,
  type FakePostgrest,
} from './helpers/fake-postgrest.js';

const userA = 'user-a';
const userB = 'user-b';
const ENCRYPTION_KEY = randomBytes(32).toString('base64');

let fake: FakePostgrest | undefined;

afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

describe('createSupabaseConnectionStore', () => {
  it("only lists the caller's own connections — RLS scoping, not a client-side filter", async () => {
    fake = await startFakePostgrest(
      [],
      [],
      [],
      [
        { id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' },
        { id: 'conn-b', user_id: userB, provider: 'google', status: 'active', created_at: 'now' },
      ],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    expect((await store.listConnections()).map((c) => c.id)).toEqual(['conn-a']);
  });

  it('a new Google connection carries the caller as user_id, satisfying the insert with-check', async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const connection = await store.upsertConnection(
      'google',
      {
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        expiresAt: '2026-09-19T00:00:00Z',
      },
      'me@gmail.com',
    );
    expect(connection.provider).toBe('google');
    expect(connection.account_email).toBe('me@gmail.com');
    expect(fake.connections[0]!.user_id).toBe(userA);
  });

  it('encrypts tokens before they reach the wire and decrypts them back on read', async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const tokens = {
      accessToken: 'ya29.secret',
      refreshToken: '1//secret',
      expiresAt: '2026-09-19T00:00:00Z',
    };
    const connection = await store.upsertConnection('google', tokens, 'me@gmail.com');

    const stored = fake.connections[0]!.tokens as string;
    expect(stored).not.toContain('secret');
    expect(stored.startsWith('\\x')).toBe(true);

    expect(await store.getConnectionTokens(connection.id)).toEqual(tokens);
  });

  it('reconnecting the same account updates the existing row rather than creating a second one', async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    await store.upsertConnection(
      'google',
      { accessToken: 'first', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'me@gmail.com',
    );
    await store.upsertConnection(
      'google',
      { accessToken: 'second', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'me@gmail.com',
    );
    expect(fake.connections).toHaveLength(1);
  });

  it('#233: reconnecting a pre-0008 connection (account_email still null) backfills the existing row rather than duplicating it', async () => {
    fake = await startFakePostgrest(
      [],
      [],
      [],
      [
        {
          id: 'conn-legacy',
          user_id: userA,
          provider: 'google',
          status: 'active',
          account_email: null,
          created_at: 'now',
        },
      ],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const connection = await store.upsertConnection(
      'google',
      { accessToken: 'second', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'me@gmail.com',
    );
    expect(connection.id).toBe('conn-legacy');
    expect(fake.connections).toHaveLength(1);
    expect(fake.connections[0]!.account_email).toBe('me@gmail.com');
  });

  it('#211: a second Google account creates a second connection rather than overwriting the first', async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    await store.upsertConnection(
      'google',
      { accessToken: 'first', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'work@gmail.com',
    );
    await store.upsertConnection(
      'google',
      { accessToken: 'second', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'personal@gmail.com',
    );
    expect(fake.connections).toHaveLength(2);
    expect(fake.connections.map((c) => c.account_email).sort()).toEqual([
      'personal@gmail.com',
      'work@gmail.com',
    ]);
  });

  it('updateConnectionTokens persists a refresh without touching account_email', async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const connection = await store.upsertConnection(
      'google',
      { accessToken: 'first', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'me@gmail.com',
    );
    await store.updateConnectionTokens(connection.id, {
      accessToken: 'refreshed',
      refreshToken: 'r',
      expiresAt: '2026-09-20T00:00:00Z',
    });
    expect(await store.getConnectionTokens(connection.id)).toMatchObject({
      accessToken: 'refreshed',
    });
    expect(fake.connections[0]!.account_email).toBe('me@gmail.com');
  });

  it("the service role sees every user's active Google connections, not just one caller's", async () => {
    fake = await startFakePostgrest(
      [],
      [],
      [],
      [
        { id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' },
        { id: 'conn-b', user_id: userB, provider: 'google', status: 'active', created_at: 'now' },
        { id: 'conn-c', user_id: userB, provider: 'google', status: 'revoked', created_at: 'now' },
      ],
    );
    const serviceToken = makeServiceRoleToken();
    const store = createSupabaseConnectionStore(
      fake.url,
      serviceToken,
      serviceToken,
      ENCRYPTION_KEY,
    );
    const active = await store.listActiveConnections();
    expect(active.map((c) => c.id).sort()).toEqual(['conn-a', 'conn-b']);
  });

  it('creates a mirrored calendar carrying the caller as owner_id, satisfying calendar_all_own', async () => {
    fake = await startFakePostgrest(
      [],
      [],
      [],
      [{ id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' }],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const [calendar] = await store.upsertProviderCalendars('conn-a', [
      { providerCalendarId: 'primary', name: 'Work' },
    ]);
    expect(calendar!.name).toBe('Work');
    expect(fake.calendars[0]!.owner_id).toBe(userA);
    expect(fake.calendars[0]!.source).toBe('google');
  });

  it('persists a sync token onto its calendar', async () => {
    fake = await startFakePostgrest(
      [
        {
          id: 'cal-a',
          owner_id: userA,
          account_connection_id: 'conn-a',
          provider_calendar_id: 'primary',
          source: 'google',
          name: 'Work',
          colour: '#111111',
          visible: true,
          writable: true,
          sync_token: null,
        },
      ],
      [],
      [],
      [{ id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' }],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    await store.setCalendarSyncToken('cal-a', 'token-abc');
    expect(fake.calendars[0]!.sync_token).toBe('token-abc');
  });

  it('#210: records a provider win and lists it back, RLS-scoped through event -> calendar', async () => {
    fake = await startFakePostgrest(
      [{ id: 'cal-a', owner_id: userA, account_connection_id: 'conn-a', source: 'google' }],
      [{ id: 'event-a', calendar_id: 'cal-a', title: 'Standup' }],
      [],
      [{ id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' }],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    await store.recordProviderWon('conn-a', 'event-a');
    expect(fake.syncConflicts).toHaveLength(1);
    expect(fake.syncConflicts[0]).toMatchObject({
      event_id: 'event-a',
      account_connection_id: 'conn-a',
      reason: 'provider_won',
    });

    const conflicts = await store.listSyncConflicts('conn-a');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ event_id: 'event-a', reason: 'provider_won' });
  });

  it('#212: clearConnectionTokens nulls the tokens column without touching status', async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const connection = await store.upsertConnection(
      'google',
      { accessToken: 'a', refreshToken: 'r', expiresAt: '2026-09-19T00:00:00Z' },
      'me@gmail.com',
    );
    await store.clearConnectionTokens(connection.id);
    expect(await store.getConnectionTokens(connection.id)).toBeNull();
    expect(fake.connections[0]!.status).toBe('active');
  });

  it("#212: deleteConnectionCalendars removes this connection's calendars, not another's", async () => {
    fake = await startFakePostgrest(
      [
        { id: 'cal-mine', owner_id: userA, account_connection_id: 'conn-a', source: 'google' },
        { id: 'cal-other', owner_id: userA, account_connection_id: 'conn-b', source: 'google' },
      ],
      [],
      [],
      [
        { id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' },
        { id: 'conn-b', user_id: userA, provider: 'google', status: 'active', created_at: 'now' },
      ],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    await store.deleteConnectionCalendars('conn-a');
    expect(fake.calendars.map((c) => c.id)).toEqual(['cal-other']);
  });
  it("#235: pruneProviderCalendars deletes this connection's calendars missing from the provider list", async () => {
    fake = await startFakePostgrest(
      [
        {
          id: 'cal-kept',
          owner_id: userA,
          account_connection_id: 'conn-a',
          provider_calendar_id: 'primary',
          source: 'google',
        },
        {
          id: 'cal-gone',
          owner_id: userA,
          account_connection_id: 'conn-a',
          provider_calendar_id: 'deleted-at-google',
          source: 'google',
        },
        {
          id: 'cal-other',
          owner_id: userA,
          account_connection_id: 'conn-b',
          provider_calendar_id: 'deleted-at-google',
          source: 'google',
        },
      ],
      [],
      [],
      [
        { id: 'conn-a', user_id: userA, provider: 'google', status: 'active', created_at: 'now' },
        { id: 'conn-b', user_id: userA, provider: 'google', status: 'active', created_at: 'now' },
      ],
    );
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    expect(await store.pruneProviderCalendars('conn-a', ['primary'])).toBe(1);
    expect(fake.calendars.map((c) => c.id)).toEqual(['cal-kept', 'cal-other']);
  });

  it("#158: a caldav connection's calendars are mirrored with source 'caldav'", async () => {
    fake = await startFakePostgrest([], [], [], []);
    const store = createSupabaseConnectionStore(
      fake.url,
      'anon-key',
      makeTestToken(userA),
      ENCRYPTION_KEY,
    );
    const connection = await store.upsertConnection(
      'caldav',
      { accessToken: 'app-password', refreshToken: '', expiresAt: '9999-12-31T23:59:59.000Z' },
      'me@icloud.com',
    );
    expect(fake.connections[0]).toMatchObject({
      provider: 'caldav',
      account_email: 'me@icloud.com',
    });
    await store.upsertProviderCalendars(connection.id, [
      { providerCalendarId: 'https://p42-caldav.icloud.com/1/calendars/home/', name: 'Home' },
    ]);
    expect(fake.calendars[0]).toMatchObject({ source: 'caldav', name: 'Home' });
  });
});
