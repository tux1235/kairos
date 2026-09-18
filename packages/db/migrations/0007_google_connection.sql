-- 0007_google_connection — #157's own columns: addressing and per-calendar sync state for a
-- mirrored provider calendar (SSD §6.6).
--
-- `account_connection.sync_token` (0001_init.sql) assumed one sync token per connection. Google
-- issues a `nextSyncToken` per **calendar**, not per account, so a user with more than one Google
-- calendar could never hold more than one calendar's worth of incremental state in that column.
-- `account_connection.sync_token` is left in place unused rather than dropped — destructive
-- changes batch to a phase boundary (CLAUDE.md §2) — and `calendar.sync_token` below is what
-- #157's sync engine actually reads and writes.
--
-- `calendar.provider_calendar_id` is the provider's own calendar id (Google `calendarId`),
-- needed to address the Calendar API at all.
--
-- `event.provider_event_id` is the provider's own event id (Google's `id`), needed to address a
-- specific event for update/delete. This is deliberately a different column from `event.uid`
-- (0006, ADR-009's `iCalUID`): `uid` is the cross-provider *identity* key `groupByUid`
-- (packages/core, merged) dedupes on, `provider_event_id` is this provider's own addressing
-- handle. A Google event has both, and they answer different questions.
--
-- The two partial unique indexes stop a re-run sync (a retried request, an overlapping poll)
-- from creating a duplicate calendar or event row for the same provider-side id — `where ... is
-- not null` because a locally-created, never-synced row has neither.
--
-- `calendar.pushed_at` is the local-changes-push watermark: #157's push sweep only considers an
-- event whose `updated_at` is newer than its calendar's `pushed_at`, then advances `pushed_at`
-- once the sweep completes. A DB column rather than in-process state, deliberately: an in-memory
-- watermark resets on every restart of `services/api`'s interval loop (`main.ts`), and a reset
-- watermark for an already-linked event (`event.provider_event_id` already set) would re-push
-- unchanged rows forever rather than just once — wasteful, not incorrect, but a `bytea`-token
-- style column already exists for the pull direction's equivalent problem (`sync_token`), so this
-- mirrors it rather than trusting process memory.
--
-- That watermark only works if `event.updated_at` actually changes on an edit — checked before
-- writing this, and it does not: no migration through 0006 adds a trigger for it, so the column
-- (0001_init.sql) has held its insert-time value ever since. The trigger below is additive
-- infrastructure this migration needs to be correct, not a tangential fix.
--
-- PowerSync's owned_calendar stream (infra/powersync/sync-streams.yaml) selects `calendar` and
-- `event` with `SELECT *`, so every new/touched column replicates without a sync-streams change —
-- same reasoning 0005's and 0006's header comments already recorded.
--
-- Additive. Needs all three developers' sign-off on the PR before merge (CLAUDE.md §2) and is not
-- applied live until then — see PROJECT.md.

alter table calendar
  add column provider_calendar_id text,
  add column sync_token           text,
  add column pushed_at            timestamptz;

create unique index calendar_provider_calendar_id_idx
  on calendar (account_connection_id, provider_calendar_id)
  where provider_calendar_id is not null;

alter table event
  add column provider_event_id text;

create unique index event_provider_event_id_idx
  on event (calendar_id, provider_event_id)
  where provider_event_id is not null;

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger event_set_updated_at
  before update on event
  for each row
  execute function set_updated_at();
