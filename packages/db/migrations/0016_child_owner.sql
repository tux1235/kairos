-- 0016_child_owner — an owner on the rows that hang off an event, so they replicate by owner (#494).
--
-- PowerSync caps a stream's parameter query at 1000 results, and over the cap it fails the whole
-- stream. `event_exception`, `participant` and `sync_conflict` carried no owner, so
-- infra/powersync/sync-streams.yaml scoped them through a subquery returning **one row per event
-- the caller owns**. An account went over 1000 events by subscribing to one holiday feed (2026-10-04,
-- #470's check), and every device of it stopped syncing: `PSYNC_S2305`. `event` itself was fine:
-- its subquery returns calendars.
--
-- So each of the three gets `owner_id`, the owner of its event's calendar, and the stream scopes
-- it as `task` is scoped: `owner_id = auth.user_id()`, no subquery at all. The yaml's own comment
-- named this fallback when the three-tables-deep join was written.
--
-- `owner_id` is **derived, never supplied.** A `before insert or update` trigger sets it from the
-- event on every write, whatever the writer sent — the device does not know the column (its
-- PowerSync schema has no `owner_id`, so an upload never names it), and a writer that could set it
-- could make a row of theirs replicate to somebody else's devices. Every update rather than only
-- one that changes `event_id`, for that reason: `update ... set owner_id = <someone>` must not
-- stick. A calendar's owner never changes and an event only moves between one owner's calendars
-- (RLS on `event` holds both ends), so the value is the same on every recomputation.
--
-- `security definer` with the search path pinned, as 0012's and 0015's are, so the lookup sees the
-- event and its calendar whatever the writer's RLS allows — the writer's own policy on the child
-- table (unchanged here) is still what decides whether the write happens at all.
--
-- Existing rows are backfilled before `not null` is set. `on delete cascade` from `app_user`, like
-- `calendar.owner_id`: the row already goes with its event when the owner goes.
--
-- No RLS change: each table's policy (0002, 0009) still scopes through the event, which is the
-- same boundary; `owner_id` is for replication, not a second rule to keep in step.
--
-- Additive. Apply this **before** deploying the sync-streams change in the same PR: the new
-- queries read `owner_id`. Signed off by all three developers (relayed by the owner, 2026-10-04).

alter table event_exception
  add column owner_id uuid references app_user (id) on delete cascade;

alter table participant
  add column owner_id uuid references app_user (id) on delete cascade;

alter table sync_conflict
  add column owner_id uuid references app_user (id) on delete cascade;

update event_exception
  set owner_id = calendar.owner_id
  from event
  join calendar on calendar.id = event.calendar_id
  where event.id = event_exception.event_id;

update participant
  set owner_id = calendar.owner_id
  from event
  join calendar on calendar.id = event.calendar_id
  where event.id = participant.event_id;

update sync_conflict
  set owner_id = calendar.owner_id
  from event
  join calendar on calendar.id = event.calendar_id
  where event.id = sync_conflict.event_id;

alter table event_exception alter column owner_id set not null;
alter table participant alter column owner_id set not null;
alter table sync_conflict alter column owner_id set not null;

create index event_exception_owner_idx on event_exception (owner_id);
create index participant_owner_idx on participant (owner_id);
create index sync_conflict_owner_idx on sync_conflict (owner_id);

create function set_owner_from_event() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  select calendar.owner_id into new.owner_id
    from event
    join calendar on calendar.id = event.calendar_id
    where event.id = new.event_id;
  return new;
end;
$$;

create trigger event_exception_set_owner
  before insert or update on event_exception
  for each row execute function set_owner_from_event();

create trigger participant_set_owner
  before insert or update on participant
  for each row execute function set_owner_from_event();

create trigger sync_conflict_set_owner
  before insert or update on sync_conflict
  for each row execute function set_owner_from_event();
