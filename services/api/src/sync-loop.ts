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
 */
import {
  createSupabaseConnectionStore,
  createSupabaseEventStore,
  TokenDecryptError,
  type ConnectionStore,
  type EventStore,
  type ProviderTokens,
} from '@kairos/db';
import {
  GoogleAuthError,
  listGoogleCalendars,
  pullCalendar,
  pushCalendar,
  refreshGoogleAccessToken,
  refreshIcsFeed,
  type GoogleOAuthConfig,
} from '@kairos/integrations';

export interface SyncLoopOptions {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  tokenEncryptionKey: string;
  googleOAuth: GoogleOAuthConfig;
  /** Default: 30 seconds — comfortably under P3's 60-second exit criterion. */
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

// #211: updates the already-known connection by id rather than `upsertGoogleConnection`, which
// since #211 looks a connection up by account — a refresh has no account to rediscover, only
// tokens to persist against the connection this sweep already has.
async function ensureFreshTokens(
  config: GoogleOAuthConfig,
  store: ConnectionStore,
  connectionId: string,
  tokens: ProviderTokens,
): Promise<ProviderTokens> {
  if (Date.parse(tokens.expiresAt) > Date.now() + 60_000) return tokens;
  const refreshed = await refreshGoogleAccessToken(config, tokens.refreshToken);
  const updated: ProviderTokens = { ...tokens, ...refreshed };
  await store.updateConnectionTokens(connectionId, updated);
  return updated;
}

/** #257: a failure only reconnecting can fix — Google rejected the grant, or the stored tokens no
 * longer decrypt. Same way out, so the same connection status and the same `Problem.code`. */
export function isCredentialFailure(err: unknown): boolean {
  return err instanceof GoogleAuthError || err instanceof TokenDecryptError;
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
  await store.upsertGoogleCalendars(connectionId, toNewProviderCalendars(googleCalendars));
  await store.pruneProviderCalendars(
    connectionId,
    googleCalendars.map((calendar) => calendar.id),
  );
}

/** One sweep: every active Google connection, every one of its calendars, pull then push.
 * Exported on its own (not just the interval wrapper) so a test — or a future real worker/cron —
 * can call one sweep without waiting on a timer. */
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

  const connections = await connectionStore.listActiveGoogleConnections();
  for (const connection of connections) {
    try {
      const tokens = await connectionStore.getConnectionTokens(connection.id);
      if (tokens === null) continue;
      const fresh = await ensureFreshTokens(
        options.googleOAuth,
        connectionStore,
        connection.id,
        tokens,
      );
      const lastDiscovered = discoveredAt.get(connection.id);
      if (lastDiscovered === undefined || now - lastDiscovered >= DISCOVERY_INTERVAL_MS) {
        await discoverGoogleCalendars(connectionStore, connection.id, fresh.accessToken);
        discoveredAt.set(connection.id, now);
      }
      const calendars = await connectionStore.listSyncCalendars(connection.id);
      for (let calendar of calendars) {
        const pullResult = await pullCalendar(
          fresh.accessToken,
          calendar,
          'UTC',
          eventStore,
          (token) => connectionStore.setCalendarSyncToken(calendar.id, token),
          (eventId) => connectionStore.recordProviderWon(connection.id, eventId),
        );
        // Same seeding as app.ts's manual sync route (#215's cause 1): a calendar's first pull
        // through this loop must not have every row it just wrote patched straight back out.
        if (calendar.pushed_at === null) {
          const seededAt = new Date().toISOString();
          await connectionStore.setCalendarPushedAt(calendar.id, seededAt);
          calendar = { ...calendar, pushed_at: seededAt };
        }
        const pushResult = await pushCalendar(
          fresh.accessToken,
          calendar,
          eventStore,
          (pushedAt) => connectionStore.setCalendarPushedAt(calendar.id, pushedAt),
          pullResult.readOnlyProviderEventIds,
          undefined,
          (eventId) => connectionStore.recordProviderWon(connection.id, eventId),
          pullResult.pulledIds,
        );
        if (pushResult.failed > 0) {
          options.onError?.(
            new Error(
              `sync loop: ${pushResult.failed} event(s) failed to push for calendar ${calendar.id} (connection ${connection.id})`,
            ),
          );
        }
      }
      // #209: a sweep that reaches the end without throwing is what "the connection is fine"
      // means here — clears a status an earlier failed sweep left behind (`error`; not
      // `reauth_required`, see below) so it doesn't linger once whatever caused it clears up.
      await connectionStore.setConnectionStatus(connection.id, 'active');
    } catch (err) {
      // One connection's failure (a revoked grant, a transient Google outage) must not stop the
      // sweep from reaching everyone else's. #209: the failure is surfaced on the connection
      // itself rather than only logged — `GoogleAuthError` (401, or a refresh Google rejected
      // outright) means the grant itself is gone and reconnecting is the only way out
      // (`reauth_required`); anything else (a transient outage, a refused write) is `error`,
      // which the next successful sweep clears. `listActiveGoogleConnections` only returns
      // `active` rows, so a connection set to either status here is left alone by the sweep after
      // this one — "the loop stops trying it until it is reconnected" (#209's first criterion).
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
