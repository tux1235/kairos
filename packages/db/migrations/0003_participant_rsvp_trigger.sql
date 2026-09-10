-- 0003_participant_rsvp_trigger — closes the column-level gap in
-- participant_update_organiser_or_self_rsvp (0002, flagged by Dev C's 2026-09-03 review,
-- PROJECT.md debt register).
--
-- RLS `using`/`with check` restrict which ROWS a caller may touch, not which COLUMNS — Postgres
-- RLS has no column-level primitive. The 0002 policy's own comment says an invited participant
-- "may only ever change their own rsvp_status", but as written they could UPDATE their own row's
-- `role` or `event_id` too, escalating their own invitation or moving it to a different event. Not
-- reachable through the API yet (no participant write endpoint), but SSD §12.2 wants RLS to hold
-- on its own regardless of what the API does.
--
-- The organiser branch of the same policy is intentionally left unrestricted here — the comment
-- above it in 0002 already establishes that the organiser "has full control over the invite list".
--
-- security invoker (the default): the ownership check below runs under the caller's own RLS view,
-- which is exactly what makes it correct without duplicating the calendar-ownership logic — the
-- organiser's own calendar row is visible to them (calendar_all_own), so the `exists` matches; a
-- self-updating participant cannot see that calendar row at all, so it correctly falls through to
-- the restricted branch.

create function participant_restrict_self_update() returns trigger as $$
begin
  if exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = old.event_id and calendar.owner_id = auth.uid()
  ) then
    return new;
  end if;

  if new.event_id is distinct from old.event_id
    or new.user_id is distinct from old.user_id
    or new.email is distinct from old.email
    or new.role is distinct from old.role
  then
    raise exception 'a participant may only change their own rsvp_status';
  end if;

  return new;
end;
$$ language plpgsql;

create trigger participant_restrict_self_update_trigger
  before update on participant
  for each row
  execute function participant_restrict_self_update();
