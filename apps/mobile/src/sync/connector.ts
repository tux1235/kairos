/**
 * How the device talks to PowerSync and to Postgres (ADR-002, NFR-2, NFR-9).
 *
 * Two directions, and they do not go the same way. **Down** is PowerSync's: it replicates
 * Postgres into the device's SQLite through the streams in `infra/powersync/sync-streams.yaml`,
 * and nothing in this file is involved. **Up** is ours: PowerSync records every local write in a
 * CRUD queue and hands it back here to apply against Supabase, which is where RLS
 * (`0002_rls_policies.sql`) finally evaluates it — the replication connection bypasses RLS, the
 * write path does not.
 *
 * **`calendar-events.ts` constructs it, and only while somebody is signed in.** Connecting
 * without a session would give every stream's parameter query no `auth.user_id()` to match, and
 * PowerSync would faithfully replicate that empty result set down over whatever is on the device.
 * `system.ts` therefore still only *opens* the database; the connection is tied to the session.
 */
import type {
  AbstractPowerSyncDatabase,
  CrudEntry,
  PowerSyncBackendConnector,
  PowerSyncCredentials,
} from '@powersync/react-native';
import { UpdateType } from '@powersync/react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The instance this device syncs with, or `undefined` in a build configured without one.
 *
 * Public by design — it identifies the project, it is not a secret, and the session token is what
 * actually authorises anything (SSD §12.2). Supplied by the environment rather than committed, so
 * a staging instance is a config change.
 *
 * **A missing endpoint is a supported state, not a failure**, the same way `supabaseClient()`
 * answering null is: the calendar runs locally on a build that has nowhere to sync to. Callers
 * ask before connecting; `fetchCredentials` throwing below is the case where something already
 * connected and the variable has since gone, which is a misconfiguration worth hearing about.
 *
 * Read through a function rather than captured once at module load so the suite can set it. Metro
 * inlines `process.env.EXPO_PUBLIC_*` literally at build time, so on a device this is a constant
 * either way.
 */
export function syncEndpoint(): string | undefined {
  return process.env.EXPO_PUBLIC_POWERSYNC_URL;
}

/**
 * Postgres error classes that will never succeed on a retry.
 *
 * `23` is integrity-constraint violation and `42` is syntax/access-rule — a row that breaks a
 * foreign key or that RLS refuses is not going to start passing because the network came back.
 * **Retrying these forever is the failure mode that matters**: the queue head never clears, so
 * every later write is stuck behind a row that can never land, and the calendar silently stops
 * syncing while reporting itself connected. Discarding is also a lost write, which is why it is
 * reported rather than swallowed (NFR-9: never silent).
 */
const FATAL_CLASSES = ['23', '42'];

function isFatal(code: unknown): boolean {
  return typeof code === 'string' && FATAL_CLASSES.includes(code.slice(0, 2));
}

/**
 * A queued row's columns as Supabase must receive them.
 *
 * PowerSync holds a Postgres array as JSON text, so `event.alerts` (`integer[]`, `0005`) is
 * `"[15,60]"` in the queue. PostgREST reads a JSON string for an array column as an array
 * literal, refuses that spelling with `22P02`, and a class-`22` refusal is retried rather than
 * discarded — the queue would stall behind it. `event.tags` (`text[]`, `0006`) is the second such
 * column, for the same reason: a Postgres array literal is braces, not brackets, so the JSON text
 * is malformed either way.
 *
 * `event_exception.override_payload` (`jsonb`) is JSON text the same way, and worse sent as it
 * is: PostgREST stores a JSON string in a `jsonb` column as a string, `0005`'s check that the
 * payload is an object refuses it with `23514`, and that one is discarded — the change is lost.
 */
function toPostgres(data: Record<string, unknown> | undefined): Record<string, unknown> {
  const converted = { ...data };
  for (const column of ['alerts', 'tags', 'override_payload']) {
    const value = converted[column];
    if (typeof value === 'string') converted[column] = JSON.parse(value) as unknown;
  }
  return converted;
}

export interface ConnectorOptions {
  supabase: SupabaseClient;
  /**
   * Told when a write was discarded rather than retried, with the row it was for. The shell
   * turns this into the banner ADR-002 requires — "a silent loss is a bug, a shown-and-explained
   * loss is a design decision".
   */
  onWriteDiscarded: (entry: CrudEntry, reason: string) => void;
}

export function createConnector({
  supabase,
  onWriteDiscarded,
}: ConnectorOptions): PowerSyncBackendConnector {
  return {
    /**
     * The Supabase session's own JWT, unchanged.
     *
     * PowerSync is configured against Supabase's JWKS, so `auth.user_id()` in the sync streams
     * and `auth.uid()` in the RLS policies read the same claim from the same token — one
     * identity, two enforcement points. Minting a second token here would give the device a
     * second identity and quietly decouple the two.
     */
    async fetchCredentials(): Promise<PowerSyncCredentials | null> {
      const endpoint = syncEndpoint();
      if (endpoint === undefined) {
        throw new Error('EXPO_PUBLIC_POWERSYNC_URL is not set; see infra/powersync/README.md');
      }
      const { data, error } = await supabase.auth.getSession();
      if (error !== null) throw error;
      // No session is not an error: a signed-out device syncs nothing and must not be told it
      // failed. Returning null leaves PowerSync disconnected and quiet.
      if (data.session === null) return null;
      return { endpoint, token: data.session.access_token };
    },

    /**
     * Drain the CRUD queue into Postgres.
     *
     * **One transaction at a time, and it is completed only when every row in it landed.** If
     * this throws, PowerSync keeps the transaction and retries it later, which is what makes an
     * offline edit survive a flight — so throwing on a transient failure is correct and
     * swallowing one would lose the write.
     *
     * `event_local` never appears here: local-only tables are excluded from the queue by
     * PowerSync itself, which is why reminders moved onto `event` (ADR-008, `schema.ts`).
     */
    async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
      const transaction = await database.getNextCrudTransaction();
      if (transaction === null) return;

      let entry: CrudEntry | undefined;
      try {
        for (const op of transaction.crud) {
          entry = op;
          const table = supabase.from(op.table);
          const data = toPostgres(op.opData);
          const { error } =
            op.op === UpdateType.PUT
              ? await table.upsert({ ...data, id: op.id })
              : op.op === UpdateType.PATCH
                ? await table.update(data).eq('id', op.id)
                : await table.delete().eq('id', op.id);
          if (error !== null) throw error;
        }
        await transaction.complete();
      } catch (cause) {
        const code: unknown = (cause as { code?: unknown } | null)?.code;
        if (!isFatal(code)) throw cause;
        // Unretryable. Drop it so the queue can move, and say so — see FATAL_CLASSES.
        const reason = (cause as { message?: string } | null)?.message ?? 'rejected by the server';
        if (entry !== undefined) onWriteDiscarded(entry, reason);
        await transaction.complete();
      }
    },
  };
}
