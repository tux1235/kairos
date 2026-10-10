/**
 * #157's automatic sync — a plain `setInterval` inside `services/api`'s own process, run under
 * the Supabase service-role key (RLS's one deliberate, narrow exception here: every user-facing
 * route still goes through a caller's own token and RLS as usual). This is a stated stand-in for
 * a real worker/queue: single-process, no distributed lock, and every connection's calendars run
 * one after another rather than in parallel. It's what gets "edits propagate both ways within 60
 * seconds" (P3's exit criterion) without new infra — flagged as debt in PROJECT.md, not presented
 * as the production answer.
 *
 * All-day events pull using `'UTC'` as the calendar's zone rather than the connecting user's own
 * `home_tz` (unlike `app.ts`'s manual `/v1/connections/:id/sync`, which has an authenticated
 * request to read a profile from) — a stated simplification, not a silent one; see PROJECT.md.
 *
 * #158: `syncConnection` is the one pull → seed → push loop for every provider, used by this
 * sweep, `Sync now` and a new connection's first sync alike. Only discovery and the pull/push
 * pair differ by provider.
 */
import {
  createSupabaseConnectionStore,
  createSupabaseEventStore,
  TokenDecryptError,
  type AccountConnection,
  type ConnectionStore,
  type EventStore,
  type ProviderTokens,
  type SyncCalendar,
} from '@kairos/db';
import {
  CalDavAuthError,
  discoverCalDavCalendars,
  drainCalDavTombstones,
  drainGoogleTombstones,
  drainMicrosoftTombstones,
  GoogleAuthError,
  ICLOUD_CALDAV_URL,
  listGoogleCalendars,
  listMicrosoftCalendars,
  MicrosoftAuthError,
  pullMicrosoftCalendar,
  pushMicrosoftCalendar,
  refreshMicrosoftAccessToken,
  pullCalDavCalendar,
  pullCalendar,
  pushCalDavCalendar,
  pushCalendar,
  refreshGoogleAccessToken,
  refreshIcsFeed,
  type CalDavCalendar,
  type CalDavCredentials,
  type DrainSummary,
  type GoogleOAuthConfig,
  type MicrosoftOAuthConfig,
  type PullSummary,
  type PushSummary,
} from '@kairos/integrations';

export interface SyncLoopOptions {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  tokenEncryptionKey: string;
  /** Unset: that provider's connections fail their sync as "not configured"; the rest sync. */
  googleOAuth?: GoogleOAuthConfig;
  microsoftOAuth?: MicrosoftOAuthConfig;
  /** Default: 30 seconds — comfortably under P3's 60-second exit criterion. */
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

/** The OAuth clients a sync may need, by provider. */
export interface ProviderOAuth {
  google?: GoogleOAuthConfig;
  microsoft?: MicrosoftOAuthConfig;
}

// #211: updates the already-known connection by id rather than `upsertConnection`, which
// since #211 looks a connection up by account — a refresh has no account to rediscover, only
// tokens to persist against the connection this sweep already has. `refresh` is the provider's
// own; Microsoft's also rotates the refresh token, which the spread below keeps.
async function ensureFreshTokens(
  refresh: (refreshToken: string) => Promise<Partial<ProviderTokens>>,
  store: ConnectionStore,
  connectionId: string,
  tokens: ProviderTokens,
): Promise<ProviderTokens> {
  if (Date.parse(tokens.expiresAt) > Date.now() + 60_000) return tokens;
  const refreshed = await refresh(tokens.refreshToken);
  const updated: ProviderTokens = { ...tokens, ...refreshed };
  await store.updateConnectionTokens(connectionId, updated);
  return updated;
}

/** #257: a failure only reconnecting can fix — the provider rejected the grant or the password,
 * or the stored tokens no longer decrypt. Same way out, so the same connection status and the
 * same `Problem.code`. */
export function isCredentialFailure(err: unknown): boolean {
  return (
    err instanceof GoogleAuthError ||
    err instanceof MicrosoftAuthError ||
    err instanceof CalDavAuthError ||
    err instanceof TokenDecryptError
  );
}

/** #235 criterion 3 (owner, 2026-09-24): how often the sweep re-reads a connection's calendar
 * list — one `calendarList.list` per connection per hour rather than one per 30-second sweep.
 * `Sync now` still rediscovers every time. */
export const DISCOVERY_INTERVAL_MS = 60 * 60 * 1000;

/** #160: how often a subscribed ICS feed is re-fetched — scheduled from `feed_refreshed_at`, so
 * a restart does not refetch every feed at once. A `304` makes an unchanged feed cheap. */
export const FEED_REFRESH_INTERVAL_MS = 15 * 60 * 1000;

async function refreshDueFeeds(
  eventStore: EventStore,
  now: number,
  onError?: (error: unknown) => void,
): Promise<void> {
  for (const feed of await eventStore.listFeedCalendars()) {
    const last = feed.feed_refreshed_at === null ? null : Date.parse(feed.feed_refreshed_at);
    if (last !== null && now - last < FEED_REFRESH_INTERVAL_MS) continue;
    try {
      // A failed fetch is recorded on the calendar by `refreshIcsFeed` itself; this catches the
      // store failing underneath it, so one feed never stops the next.
      await refreshIcsFeed(feed, eventStore, new Date(now));
    } catch (err) {
      onError?.(err);
    }
  }
}

/** `NewProviderCalendar[]` from Google's own `calendarList.list` shape — shared by the initial
 * connect, `Sync now` and this sweep, so all three mirror a calendar the same way. */
export function toNewProviderCalendars(
  googleCalendars: Awaited<ReturnType<typeof listGoogleCalendars>>,
): { providerCalendarId: string; name: string; writable: boolean }[] {
  return googleCalendars.map((calendar) => ({
    providerCalendarId: calendar.id,
    name: calendar.summary,
    writable: calendar.accessRole === 'owner' || calendar.accessRole === 'writer',
  }));
}

/** #235: mirrors a calendar made at Google since the last look, and deletes (with its events) one
 * deleted there — the provider owns a mirrored calendar (owner, 2026-09-24). */
export async function discoverGoogleCalendars(
  store: ConnectionStore,
  connectionId: string,
  accessToken: string,
): Promise<void> {
  const googleCalendars = await listGoogleCalendars(accessToken);
  await store.upsertProviderCalendars(connectionId, toNewProviderCalendars(googleCalendars));
  await store.pruneProviderCalendars(
    connectionId,
    googleCalendars.map((calendar) => calendar.id),
  );
}

/** #158: the same for an iCloud account — its calendars of events, by collection URL. */
export async function discoverCalDavConnectionCalendars(
  store: ConnectionStore,
  connectionId: string,
  creds: CalDavCredentials,
): Promise<void> {
  await storeCalDavCalendars(
    store,
    connectionId,
    await discoverCalDavCalendars(creds, ICLOUD_CALDAV_URL),
  );
}

/** #335: mirrors calendars already discovered — the connect route has them from checking the
 * password, and stores them before answering rather than discovering a second time. */
export async function storeCalDavCalendars(
  store: ConnectionStore,
  connectionId: string,
  calendars: CalDavCalendar[],
): Promise<void> {
  await store.upsertProviderCalendars(
    connectionId,
    calendars.map((calendar) => ({
      providerCalendarId: calendar.url,
      name: calendar.name,
      colour: calendar.colour,
      writable: calendar.writable,
    })),
  );
  await store.pruneProviderCalendars(
    connectionId,
    calendars.map((calendar) => calendar.url),
  );
}

/** #158: the same for a Microsoft account — every calendar it can see, by Graph id. */
export async function discoverMicrosoftCalendars(
  store: ConnectionStore,
  connectionId: string,
  accessToken: string,
): Promise<void> {
  const calendars = await listMicrosoftCalendars(accessToken);
  await store.upsertProviderCalendars(
    connectionId,
    calendars.map((calendar) => ({
      providerCalendarId: calendar.id,
      name: calendar.name,
      colour: /^#[0-9a-fA-F]{6}$/.test(calendar.hexColor ?? '') ? calendar.hexColor : undefined,
      writable: calendar.canEdit !== false,
    })),
  );
  await store.pruneProviderCalendars(
    connectionId,
    calendars.map((calendar) => calendar.id),
  );
}

/** #158: a CalDAV connection's stored credentials — see `ProviderTokens`' own comment. */
export function calDavCredentials(
  connection: Pick<AccountConnection, 'account_email'>,
  tokens: ProviderTokens,
): CalDavCredentials {
  return { username: connection.account_email ?? '', password: tokens.accessToken };
}

interface Engine {
  /** #285: tells the provider what was deleted in Kairos. Runs before the pull. */
  drain(calendar: SyncCalendar): Promise<DrainSummary>;
  pull(calendar: SyncCalendar): Promise<PullSummary>;
  push(calendar: SyncCalendar, pulled: PullSummary): Promise<PushSummary>;
}

// #420: the sync running (or last queued) for each connection. `Sync now`, a connect's first sync
// and the sweep share one process, so this is the whole lock: two passes over one connection
// would both read a new event as missing and both insert it.
const syncing = new Map<string, Promise<number>>();

/**
 * #158: one connection's sync, whatever its provider — discovery when asked, then every calendar
 * pulled, `pushed_at` seeded on a calendar's first sync (#215's cause 1: what was just pulled is
 * not written straight back), and pushed. Throws what the provider threw; the caller decides the
 * connection's status (`isCredentialFailure`). Returns how many calendars it synced. A second call
 * for a connection already syncing waits for that one to finish (#420).
 */
export async function syncConnection(
  connectionStore: ConnectionStore,
  eventStore: EventStore,
  connection: Pick<AccountConnection, 'id' | 'provider' | 'account_email'>,
  oauth: ProviderOAuth,
  calendarTz: string,
  discover: boolean,
  onPushFailed?: (message: string) => void,
): Promise<number> {
  const previous = syncing.get(connection.id);
  const run = (previous ?? Promise.resolve(0))
    .catch(() => 0)
    .then(() =>
      syncConnectionNow(
        connectionStore,
        eventStore,
        connection,
        oauth,
        calendarTz,
        discover,
        onPushFailed,
      ),
    );
  syncing.set(connection.id, run);
  try {
    return await run;
  } finally {
    if (syncing.get(connection.id) === run) syncing.delete(connection.id);
  }
}

async function syncConnectionNow(
  connectionStore: ConnectionStore,
  eventStore: EventStore,
  connection: Pick<AccountConnection, 'id' | 'provider' | 'account_email'>,
  oauth: ProviderOAuth,
  calendarTz: string,
  discover: boolean,
  onPushFailed?: (message: string) => void,
): Promise<number> {
  const tokens = await connectionStore.getConnectionTokens(connection.id);
  if (tokens === null) throw new Error('Connection has no tokens');
  const recordWin = (eventId: string) => connectionStore.recordProviderWon(connection.id, eventId);

  let engine: Engine;
  if (connection.provider === 'google') {
    const google = oauth.google;
    if (google === undefined) throw new Error('Google OAuth is not configured');
    const fresh = await ensureFreshTokens(
      (refreshToken) => refreshGoogleAccessToken(google, refreshToken),
      connectionStore,
      connection.id,
      tokens,
    );
    if (discover) await discoverGoogleCalendars(connectionStore, connection.id, fresh.accessToken);
    engine = {
      drain: (calendar) => drainGoogleTombstones(fresh.accessToken, calendar, eventStore),
      pull: (calendar) =>
        pullCalendar(
          fresh.accessToken,
          calendar,
          calendarTz,
          eventStore,
          (token) => connectionStore.setCalendarSyncToken(calendar.id, token),
          recordWin,
        ),
      push: (calendar, pulled) =>
        pushCalendar(
          fresh.accessToken,
          calendar,
          eventStore,
          (pushedAt) => connectionStore.setCalendarPushedAt(calendar.id, pushedAt),
          pulled.readOnlyProviderEventIds,
          undefined,
          recordWin,
          pulled.pulledIds,
          connection.account_email,
        ),
    };
  } else if (connection.provider === 'caldav') {
    const creds = calDavCredentials(connection, tokens);
    if (discover) await discoverCalDavConnectionCalendars(connectionStore, connection.id, creds);
    engine = {
      drain: (calendar) => drainCalDavTombstones(creds, calendar, eventStore),
      pull: (calendar) =>
        pullCalDavCalendar(
          creds,
          calendar,
          calendarTz,
          eventStore,
          (token) => connectionStore.setCalendarSyncToken(calendar.id, token),
          recordWin,
        ),
      push: (calendar, pulled) =>
        pushCalDavCalendar(
          creds,
          calendar,
          eventStore,
          (pushedAt) => connectionStore.setCalendarPushedAt(calendar.id, pushedAt),
          pulled.pulledIds,
          undefined,
          recordWin,
          connection.account_email,
        ),
    };
  } else {
    const microsoft = oauth.microsoft;
    if (microsoft === undefined) throw new Error('Microsoft OAuth is not configured');
    const fresh = await ensureFreshTokens(
      (refreshToken) => refreshMicrosoftAccessToken(microsoft, refreshToken),
      connectionStore,
      connection.id,
      tokens,
    );
    if (discover)
      await discoverMicrosoftCalendars(connectionStore, connection.id, fresh.accessToken);
    engine = {
      drain: (calendar) => drainMicrosoftTombstones(fresh.accessToken, calendar, eventStore),
      // Graph has no per-calendar sync token for series masters; `sync_token` stays unused.
      pull: (calendar) =>
        pullMicrosoftCalendar(fresh.accessToken, calendar, calendarTz, eventStore, recordWin),
      push: (calendar, pulled) =>
        pushMicrosoftCalendar(
          fresh.accessToken,
          calendar,
          eventStore,
          (pushedAt) => connectionStore.setCalendarPushedAt(calendar.id, pushedAt),
          pulled.pulledIds,
          undefined,
          recordWin,
          connection.account_email,
        ),
    };
  }

  const calendars = await connectionStore.listSyncCalendars(connection.id);
  for (let calendar of calendars) {
    // #285: a deletion the provider hasn't taken yet would come straight back on this pull (Outlook
    // lists everything), so a calendar with one still waiting sits this sync out.
    const drained = await engine.drain(calendar);
    if (drained.pending > 0) {
      onPushFailed?.(
        `${drained.pending} deletion(s) not yet taken by the provider for calendar ${calendar.id} ` +
          `(connection ${connection.id}); its sync waits for the next sweep`,
      );
      continue;
    }
    const pulled = await engine.pull(calendar);
    if (calendar.pushed_at === null) {
      const seededAt = new Date().toISOString();
      await connectionStore.setCalendarPushedAt(calendar.id, seededAt);
      calendar = { ...calendar, pushed_at: seededAt };
    }
    const pushed = await engine.push(calendar, pulled);
    if (pushed.failed > 0) {
      onPushFailed?.(
        `${pushed.failed} event(s) failed to push for calendar ${calendar.id} (connection ${connection.id})`,
      );
    }
  }
  return calendars.length;
}

/** One sweep: every active connection, every one of its calendars, pull then push; then every
 * feed that is due. Exported on its own (not just the interval wrapper) so a test — or a future
 * real worker/cron — can call one sweep without waiting on a timer. */
export async function runSyncSweep(
  options: SyncLoopOptions,
  // When each connection last rediscovered its calendars. `startSyncLoop` keeps one map across
  // sweeps; a caller passing none (a test, a one-off sweep) rediscovers every connection.
  discoveredAt: Map<string, number> = new Map(),
  now: number = Date.now(),
): Promise<void> {
  const connectionStore = createSupabaseConnectionStore(
    options.supabaseUrl,
    options.supabaseServiceRoleKey,
    options.supabaseServiceRoleKey,
    options.tokenEncryptionKey,
  );
  const eventStore = createSupabaseEventStore(
    options.supabaseUrl,
    options.supabaseServiceRoleKey,
    options.supabaseServiceRoleKey,
  );

  const connections = await connectionStore.listActiveConnections();
  for (const connection of connections) {
    try {
      const lastDiscovered = discoveredAt.get(connection.id);
      const discover =
        lastDiscovered === undefined || now - lastDiscovered >= DISCOVERY_INTERVAL_MS;
      await syncConnection(
        connectionStore,
        eventStore,
        connection,
        { google: options.googleOAuth, microsoft: options.microsoftOAuth },
        'UTC',
        discover,
        (message) => options.onError?.(new Error(`sync loop: ${message}`)),
      );
      if (discover) discoveredAt.set(connection.id, now);
      // #209: a sweep that reaches the end without throwing is what "the connection is fine"
      // means here — clears a status an earlier failed sweep left behind (`error`; not
      // `reauth_required`, see below) so it doesn't linger once whatever caused it clears up.
      await connectionStore.setConnectionStatus(connection.id, 'active');
    } catch (err) {
      // One connection's failure (a revoked grant, a transient outage) must not stop the sweep
      // from reaching everyone else's. #209: the failure is surfaced on the connection itself
      // rather than only logged — a credential failure means reconnecting is the only way out
      // (`reauth_required`); anything else (a transient outage, a refused write) is `error`,
      // which the next successful sweep clears. `listActiveConnections` only returns `active`
      // rows, so a connection set to either status here is left alone by the sweep after this
      // one — "the loop stops trying it until it is reconnected" (#209's first criterion).
      await connectionStore.setConnectionStatus(
        connection.id,
        isCredentialFailure(err) ? 'reauth_required' : 'error',
      );
      options.onError?.(err);
    }
  }

  await refreshDueFeeds(eventStore, now, options.onError);
}

/** Starts the interval and returns a stop function — `main.ts` calls this once at boot and never
 * needs the handle again outside tests. */
export function startSyncLoop(options: SyncLoopOptions): () => void {
  const discoveredAt = new Map<string, number>();
  const timer = setInterval(
    () => void runSyncSweep(options, discoveredAt),
    options.intervalMs ?? 30_000,
  );
  return () => clearInterval(timer);
}
