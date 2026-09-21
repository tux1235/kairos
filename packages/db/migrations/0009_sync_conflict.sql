-- 0009_sync_conflict — #210/ADR-012: a durable record of "the provider won", so #165's NFR-9
-- notice has something to read.
--
-- `pushCalendar` (services/integrations/src/google-sync.ts) already handles a 412 correctly —
-- pulls the provider's copy and overwrites the local row — but both callers (services/api's
-- manual sync route and sync-loop.ts's automatic sweep) threw the outcome away. One row per
-- provider win, scoped through event -> calendar the same way event_exception and participant
-- already are (0002_rls_policies.sql), so the existing "authorised through the parent calendar"
-- pattern covers it without a new kind of policy.
--
-- `reason` is a text column with a single-value check rather than a hardcoded literal: ADR-012
-- names a second case with the same shape (a superseded pending change) that nothing in the sync
-- engine detects yet (Trade-offs accepted) — this leaves room to widen the check later without a
-- column-type change, but only 'provider_won' is ever written today.
--
-- No REST surface (ADR-012 decision 2): the client reads this the same way it already reads
-- event_exception/participant, via PowerSync's owned_calendar stream
-- (infra/powersync/sync-streams.yaml gains a query in the same PR).
--
-- Additive. Signed off by all three developers (ADR-012 is that sign-off, relayed by the owner in
-- the assistant session that wrote this — see PROJECT.md's Open decisions for the pattern).

create table sync_conflict (
  id                    uuid primary key default gen_random_uuid(),
  event_id              uuid not null references event (id) on delete cascade,
  account_connection_id uuid not null references account_connection (id) on delete cascade,
  reason                text not null default 'provider_won' check (reason in ('provider_won')),
  occurred_at           timestamptz not null default now()
);

create index sync_conflict_event_idx on sync_conflict (event_id);

alter table sync_conflict enable row level security;

create policy sync_conflict_all_via_event on sync_conflict
  for all
  using (exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = sync_conflict.event_id and calendar.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = sync_conflict.event_id and calendar.owner_id = auth.uid()
  ));
