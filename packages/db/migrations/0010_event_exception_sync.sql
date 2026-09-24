-- 0010_event_exception_sync — provider addressing and push tracking for single occurrences
-- (#205, with #223 and #159's override half).
--
-- `event_exception` (0001, constrained by 0005) already holds what ADR-008 decision 3 needs: a
-- cancelled occurrence, or one with an `override_payload`. The client writes both over PowerSync
-- today. What it lacks is what #157 gave `event` in 0007, for the same reasons:
--
-- `provider_event_id` is the provider's own id for this one occurrence (Google's instance `id`,
-- e.g. `abc123_20260924T070000Z`), needed to patch it. `event.provider_event_id` addresses the
-- series; this addresses one occurrence of it. Nullable: a locally made override has none until
-- its first push, which looks it up by `recurrence_id` (`events.instances?originalStart=`).
--
-- `etag` is that occurrence's own concurrency token (SSD §6.6: respect etag; the provider wins).
--
-- `updated_at` plus the trigger below is the push watermark's other half: a push sweep only sends
-- an occurrence whose `updated_at` is newer than its calendar's `pushed_at` (0007), exactly as it
-- already does for `event`. It reuses 0007's `set_updated_at()` rather than defining another.
-- `default now()` gives every existing row a value, so the column can be `not null`.
--
-- The partial unique index stops a re-run sync from linking two rows to one provider occurrence.
-- `(event_id, recurrence_id)` is already unique (0001), which is what a pull upserts on.
--
-- No RLS change: `event_exception`'s policy (0002) scopes through `event` -> `calendar` and covers
-- new columns. No sync-streams change: PowerSync's `owned_calendar` stream selects
-- `event_exception` with `SELECT *` (infra/powersync/sync-streams.yaml).
--
-- Additive. Signed off by all three developers (relayed by the owner, 2026-09-24).

alter table event_exception
  add column provider_event_id text,
  add column etag              text,
  add column updated_at        timestamptz not null default now();

create unique index event_exception_provider_event_id_idx
  on event_exception (event_id, provider_event_id)
  where provider_event_id is not null;

create trigger event_exception_set_updated_at
  before update on event_exception
  for each row
  execute function set_updated_at();
