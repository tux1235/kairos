/**
 * The device's SQLite schema (ADR-002, NFR-2).
 *
 * **These tables are not a design; they are a mirror.** PowerSync replicates Postgres rows into
 * SQLite verbatim, so every column here exists because `packages/db/migrations/0001_init.sql`
 * has it, spelled the way Postgres spells it — `start_utc`, not `startMs`. The app's own shape
 * (`StoredEvent`) is a different thing and `mapping.ts` converts between them. Changing a name
 * here to suit the UI would silently stop that column syncing.
 *
 * Five of the six Tier 0 tables. `account_connection` is deliberately absent: it carries OAuth
 * tokens, never reaches the client, and no sync stream selects it
 * (`infra/powersync/sync-streams.yaml`, SSD §12.2).
 *
 * **Types are SQLite's three, not Postgres's.** PowerSync has `text`, `integer` and `real` and
 * nothing else, so `timestamptz` arrives as ISO-8601 text, `boolean` as 0/1, and `jsonb` as a
 * JSON string. That is the wire format, not a lossy choice — but it does mean nothing here can
 * be compared or sorted as a date without going through `mapping.ts` first.
 */
import { column, Schema, Table } from '@powersync/react-native';

/**
 * `id` is implicit on every PowerSync table — always present, always text, always the primary
 * key — so it is never declared below. `0001_init.sql` makes all six ids `uuid`; SQLite has no
 * uuid type and PowerSync carries them as text, which round-trips exactly.
 */
const app_user = new Table({
  email: column.text,
  display_name: column.text,
  home_tz: column.text,
  /** `{"mon": [["09:00","17:00"]], ...}` as a JSON string — wall-clock, deliberately (0001). */
  working_hours: column.text,
  tier: column.text,
  created_at: column.text,
  updated_at: column.text,
});

const calendar = new Table({
  owner_id: column.text,
  account_connection_id: column.text,
  source: column.text,
  name: column.text,
  colour: column.text,
  /** Postgres `boolean` → 0/1. */
  visible: column.integer,
  writable: column.integer,
  /** Why a subscribed feed's last refresh failed (`0011`, #160), or null. The server's words. */
  feed_error: column.text,
  /** Drawn as somebody else's schedule (`0026`, #655, ADR-033). Postgres `boolean` → 0/1. */
  overlay: column.integer,
  created_at: column.text,
  updated_at: column.text,
});

const event = new Table(
  {
    calendar_id: column.text,
    title: column.text,
    /** UTC instant as ISO-8601 text. Never a naive local time — SSD §6.4, and the reason `tz`
     *  is a separate column rather than an offset baked into these. */
    start_utc: column.text,
    end_utc: column.text,
    /** IANA zone id the event was authored in. `NOT NULL` server-side. */
    tz: column.text,
    all_day: column.integer,
    rrule: column.text,
    location: column.text,
    notes: column.text,
    url: column.text,
    busy_status: column.text,
    /** Provider concurrency token. Mirrored, not owned (SSD §6.6). */
    etag: column.text,
    /** FR-6, ADR-008 (`0005`). Postgres `integer[]` → JSON array text, signed minutes before
     *  `start_utc` (`alerts.ts`). `connector.ts` makes it an array again on the way up. */
    alerts: column.text,
    /** Postgres `boolean` → 0/1. Android-only in effect (ADR-008). */
    alarm: column.integer,
    /** FR-13, ADR-010 (`0006`). The colour chosen for this event, or null for its calendar's. */
    colour: column.text,
    /** Postgres `text[]` → JSON array text, the way `alerts` arrives (ADR-010, `0006`). */
    tags: column.text,
    created_at: column.text,
    updated_at: column.text,
  },
  {
    /** Mirrors `event_calendar_time_idx`. The board's every query is "this calendar, this
     *  range", and on device that runs against SQLite rather than Postgres. */
    indexes: { calendar_time: ['calendar_id', 'start_utc'] },
  },
);

/**
 * `geo` (Postgres `point`) is **not** mirrored. PowerSync replicates the scalar types above; a
 * `point` has no SQLite equivalent and nothing in the client reads it — FR-6's arrival alerts,
 * the only feature that would, are deferred (#43). Left out rather than carried as an
 * unparseable string, so its absence is a decision someone can find.
 */

const event_exception = new Table({
  event_id: column.text,
  /** The original UTC instant being overridden (RFC 5545 RECURRENCE-ID), ISO-8601 text. */
  recurrence_id: column.text,
  override_payload: column.text,
  cancelled: column.integer,
  created_at: column.text,
});

const participant = new Table({
  event_id: column.text,
  user_id: column.text,
  email: column.text,
  role: column.text,
  rsvp_status: column.text,
  // An invitee's reply (#583, `0025`): a new time it proposed, and why it didn't go.
  proposed_start_utc: column.text,
  proposed_end_utc: column.text,
  reply_error: column.text,
  updated_at: column.text,
  created_at: column.text,
});

/**
 * A provider overwrote this device's copy of an event (#210, ADR-012, `0009_sync_conflict.sql`).
 *
 * **Read-only here.** Every row is written server-side by `pushCalendar`'s `412` branch; the
 * client only ever states what it finds, which is why nothing in `event-store.ts` inserts into
 * it. It replicates on the same `owned_calendar` stream as `event_exception` and `participant`,
 * scoped three tables deep — there is no REST surface to read it any other way (ADR-012
 * decision 2).
 *
 * `account_connection_id` is mirrored because `0009` has it, not because anything reads it:
 * `account_connection` itself never reaches the client (see this file's header), so the id
 * resolves to nothing here and the notice names the *event* rather than the provider.
 */
const sync_conflict = new Table({
  event_id: column.text,
  account_connection_id: column.text,
  /** `'provider_won'` and nothing else today — `0009`'s check constraint, left widenable. */
  reason: column.text,
  /** Postgres-spelled `timestamptz` text, so it goes through `parseInstant` and never a sort. */
  occurred_at: column.text,
});

/**
 * A task (#455, #467, `0015_task.sql`, ADR-022): a title, an optional due, and `completed_at`.
 *
 * The due is `due_utc` plus `due_tz`, both or neither, with `due_all_day` for a date — ADR-008's
 * all-day rule, read across by `mapping.ts`'s `toStoredTask`. `event_id` and
 * `occurrence_start_utc` link it to one occurrence of an event, and the server releases it when
 * that occurrence goes. Replicated on its own `owned_task` stream; it never reaches a provider.
 */
const task = new Table({
  owner_id: column.text,
  title: column.text,
  /** UTC instant as ISO-8601 text, or null for no due. */
  due_utc: column.text,
  /** IANA zone the due was set in. Null exactly when `due_utc` is. */
  due_tz: column.text,
  /** Postgres `boolean` → 0/1. */
  due_all_day: column.integer,
  event_id: column.text,
  /** The occurrence's original start, ISO-8601 text — the key `event_exception.recurrence_id` uses. */
  occurrence_start_utc: column.text,
  /** When it was ticked done, or null while it is open. */
  completed_at: column.text,
  /** The `task_group` it is in (`0020`, #537), or null. A group this device lacks reads as none. */
  group_id: column.text,
  /** Its notes as typed (#762, `0028`), or null for none. */
  notes: column.text,
  created_at: column.text,
  updated_at: column.text,
});

/**
 * A task group (#537, `0020_task_group.sql`, ADR-028): a name the person made and its place in the
 * order. The owner's alone, replicated on its own `owned_task_group` stream; never a provider's.
 * SQLite has no foreign key here, so deleting one clears its tasks' `group_id` in the same
 * transaction (`synced-tasks.ts`), as the server's `on delete set null` does.
 */
const task_group = new Table({
  owner_id: column.text,
  name: column.text,
  position: column.integer,
  created_at: column.text,
});

/**
 * **Retired: nothing reads or writes it except the move that empties it.**
 *
 * Until `0005` gave `event` its `alerts` and `alarm` columns, reminders lived here, local-only,
 * on the one device that set them. ADR-008 puts them on the row, and `moveLocalReminders`
 * (`event-store.ts`) carries across whatever a device still holds. The table stays declared so
 * that move can read it: dropped from the schema, PowerSync would stop exposing the rows before
 * they had been moved.
 *
 * Keyed by the event's own id.
 */
const event_local = new Table(
  {
    /** Signed minutes before `start_utc`, JSON-encoded (`alerts.ts`). */
    alerts: column.text,
    alarm: column.integer,
  },
  { localOnly: true },
);

export const schema = new Schema({
  app_user,
  calendar,
  event,
  event_exception,
  participant,
  sync_conflict,
  task,
  task_group,
  event_local,
});

/**
 * The tables PowerSync replicates, in migration order — `0001_init.sql`'s five, then `0009`'s
 * `sync_conflict`, `0015`'s `task` and `0020`'s `task_group`. `event_local` never was.
 */
export const SYNCED_TABLES = [
  'app_user',
  'calendar',
  'event',
  'event_exception',
  'participant',
  'sync_conflict',
  'task',
  'task_group',
] as const;
