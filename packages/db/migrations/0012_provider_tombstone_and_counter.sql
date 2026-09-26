-- 0012_provider_tombstone_and_counter — two P3 gaps, batched so the team signs once:
-- #285 (a local delete never reaches the provider) and #161's COUNTER (a proposed new time).
--
-- #285. Deleting a mirrored event removes the row, and the client does it over PowerSync, so
-- nothing recorded that it existed and no sync could tell Google, Outlook or iCloud. A delete
-- trigger now leaves a `provider_tombstone` for the sweep to drain before its next pull:
--
-- - an `event` row with a `provider_event_id`, in a calendar with an account: delete it there;
-- - an `event_exception` row of such a series (an occurrence un-moved or un-cancelled): put that
--   occurrence back to the series at the provider. `recurrence_id` says which; `instance_id` is
--   the provider's own id for it when a push or pull recorded one (0010).
--
-- Two deletes must not leave one:
--
-- - **the sync's own.** A pull deletes a row because the provider already deleted it. It goes
--   through `delete_mirrored_event`/`delete_mirrored_exception`, which set the transaction-local
--   `kairos.mirrored_delete` the triggers check. `security invoker`, so RLS applies as it would
--   to a plain delete.
-- - **a calendar's cascade** (a disconnect, or a calendar deleted at the provider). The calendar
--   is already gone when its events' triggers run, so the `exists` check finds nothing.
--
-- The trigger functions are `security definer` so a user's delete can write the tombstone
-- whatever the table's own policy says; `search_path` is pinned, as 0004 does. The table's
-- policy (through `calendar`, like 0002's) is for `Sync now`, which drains with the caller's own
-- token. Not replicated: the client never reads tombstones (no sync-streams change).
--
-- #161 (COUNTER). "A COUNTER is stored for the organiser to accept or decline." Microsoft Graph
-- carries an attendee's proposed new time (`proposedNewTime`); Google's API carries none. It is
-- stored on that attendee's `participant` row, both instants or neither. The organiser accepting
-- (moving the event) or declining clears it; both are organiser updates, which 0003 leaves
-- unrestricted. 0003's self-update check guards `event_id`/`user_id`/`email`/`role` only, so the
-- sweep writing these columns needs no change there. `participant` replicates with `SELECT *`.
--
-- Additive. Signed off by all three developers (relayed by the owner, 2026-09-26).

create table provider_tombstone (
  id                uuid primary key default gen_random_uuid(),
  calendar_id       uuid not null references calendar (id) on delete cascade,
  -- The deleted event's, or for an occurrence its series'.
  provider_event_id text not null,
  etag              text,
  -- Set only for an occurrence: its series (still there) and which occurrence.
  event_id          uuid references event (id) on delete cascade,
  recurrence_id     timestamptz,
  instance_id       text,
  created_at        timestamptz not null default now(),
  constraint provider_tombstone_occurrence_has_both
    check ((event_id is null) = (recurrence_id is null))
);

create index provider_tombstone_calendar_idx on provider_tombstone (calendar_id);

alter table provider_tombstone enable row level security;

create policy provider_tombstone_all_via_calendar on provider_tombstone
  for all
  using (exists (
    select 1 from calendar
    where calendar.id = provider_tombstone.calendar_id and calendar.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from calendar
    where calendar.id = provider_tombstone.calendar_id and calendar.owner_id = auth.uid()
  ));

create function record_event_tombstone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.provider_event_id is null
    or coalesce(current_setting('kairos.mirrored_delete', true), '') = 'on'
    or not exists (
      select 1 from calendar
      where calendar.id = old.calendar_id and calendar.account_connection_id is not null
    )
  then
    return old;
  end if;
  insert into provider_tombstone (calendar_id, provider_event_id, etag)
    values (old.calendar_id, old.provider_event_id, old.etag);
  return old;
end;
$$;

create trigger event_record_tombstone
  after delete on event
  for each row
  execute function record_event_tombstone();

create function record_exception_tombstone() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  series_calendar uuid;
  series_provider_id text;
begin
  if coalesce(current_setting('kairos.mirrored_delete', true), '') = 'on' then
    return old;
  end if;
  select event.calendar_id, event.provider_event_id
    into series_calendar, series_provider_id
    from event
    join calendar on calendar.id = event.calendar_id
    where event.id = old.event_id and calendar.account_connection_id is not null;
  if series_provider_id is null then
    return old;
  end if;
  insert into provider_tombstone
    (calendar_id, provider_event_id, event_id, recurrence_id, instance_id)
    values
    (series_calendar, series_provider_id, old.event_id, old.recurrence_id, old.provider_event_id);
  return old;
end;
$$;

create trigger event_exception_record_tombstone
  after delete on event_exception
  for each row
  execute function record_exception_tombstone();

create function delete_mirrored_event(target uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
begin
  perform set_config('kairos.mirrored_delete', 'on', true);
  delete from event where id = target;
  return found;
end;
$$;

create function delete_mirrored_exception(target uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
begin
  perform set_config('kairos.mirrored_delete', 'on', true);
  delete from event_exception where id = target;
  return found;
end;
$$;

revoke execute on function delete_mirrored_event(uuid) from public, anon;
revoke execute on function delete_mirrored_exception(uuid) from public, anon;
grant execute on function delete_mirrored_event(uuid) to authenticated, service_role;
grant execute on function delete_mirrored_exception(uuid) to authenticated, service_role;

alter table participant
  add column proposed_start_utc timestamptz,
  add column proposed_end_utc   timestamptz;

alter table participant
  add constraint participant_proposal_whole
  check (
    (proposed_start_utc is null) = (proposed_end_utc is null)
    and (proposed_start_utc is null or proposed_end_utc > proposed_start_utc)
  );
