-- 0005_reminders_and_overrides — ADR-008 decisions 3 and 4 on the event row.
--
-- Reminders (FR-6) have lived only in a PowerSync local-only table since P2
-- (apps/mobile/src/sync/schema.ts's event_local) because 0001_init.sql gave `event` no column for
-- them — a reminder set on one device never reached a second. ADR-008 decision 4 puts them here
-- instead: `alerts` mirrors packages/ui's alerts.ts (signed minutes before `start_utc`), `alarm`
-- is the Android-only flag. Both default to the local table's until-now-only meaning (no alerts,
-- no alarm), so every existing event is unchanged. packages/contracts' Event/EventInput/EventPatch
-- already carry both fields (#172, on main) — this is what makes that contract true in the database.
--
-- The second half is decision 3: an event_exception row is cancelled xor carries an override,
-- never both and never neither. Safe to add live today — grepped services/api and packages/db
-- before writing this: nothing writes override_payload anywhere yet (the only override path,
-- "this and all future", still writes a fresh series rather than a detached occurrence), so every
-- row that exists is a cancellation with no payload and already satisfies the check.
--
-- PowerSync's owned_calendar stream (infra/powersync/sync-streams.yaml) selects `event` and
-- `event_exception` with `SELECT *`, so both new columns replicate without a sync-streams change.
--
-- Additive. Signed off by all three developers.

alter table event
  add column alerts integer[] not null default '{}',
  add column alarm   boolean  not null default false;

alter table event_exception
  add constraint event_exception_cancelled_xor_override
  check (
    (cancelled and override_payload is null)
    or (not cancelled and override_payload is not null)
  );
