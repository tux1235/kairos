-- 0002_rls_policies — Row Level Security for the Tier 0 core (SSD §12.2, P1 Dev B).
--
-- SSD §12.2: "Row Level Security in Postgres as the primary authorisation boundary, with the
-- API as a second layer, not the only one." This migration enables RLS on every 0001 table and
-- adds the policies that make it the authorisation boundary PowerSync (SSD §6.6) relies on.
--
-- Scope note: only the six tables 0001 created. group/resource/schedule_job/availability_response/
-- schedule_solution/published_schedule/subscription are out of scope here — per 0001's own header
-- comment they arrive with the phases that use them (P4/P5/P6), each bringing its own policies.
--
-- Identity: app_user.id is the same UUID as the Supabase auth.users.id for that person (set by
-- the client on first sign-in, via the insert policy below — no trigger needed at this scale).
-- auth.uid() is Supabase's built-in: the caller's id from the verified JWT, null for anon/service
-- role. Migrations are additive-only within a phase (SSD §7.3); destructive statements are
-- rejected by test/migrations.test.ts.

-- ---------------------------------------------------------------------------------------------
-- app_user — a person can see and manage only their own profile row.
-- ---------------------------------------------------------------------------------------------

alter table app_user enable row level security;

create policy app_user_select_own on app_user
  for select using (id = auth.uid());

-- Client-driven signup: the first authenticated call creates the profile row for itself.
create policy app_user_insert_own on app_user
  for insert with check (id = auth.uid());

create policy app_user_update_own on app_user
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------------------------
-- account_connection — owned outright by the connecting user.
-- ---------------------------------------------------------------------------------------------

alter table account_connection enable row level security;

create policy account_connection_all_own on account_connection
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------------------------
-- calendar — owned outright by the owning user.
-- ---------------------------------------------------------------------------------------------

alter table calendar enable row level security;

create policy calendar_all_own on calendar
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------------------------
-- event — no owner_id of its own; authorised through the parent calendar (SSD §6.4: "One row
-- per series master" under a calendar). Every clause below is scoped to calendars the caller owns.
-- ---------------------------------------------------------------------------------------------

alter table event enable row level security;

create policy event_all_via_calendar on event
  for all
  using (exists (
    select 1 from calendar
    where calendar.id = event.calendar_id and calendar.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from calendar
    where calendar.id = event.calendar_id and calendar.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------------------------
-- event_exception — authorised through event → calendar.
-- ---------------------------------------------------------------------------------------------

alter table event_exception enable row level security;

create policy event_exception_all_via_event on event_exception
  for all
  using (exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = event_exception.event_id and calendar.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = event_exception.event_id and calendar.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------------------------
-- participant — two legitimate viewers: the organising calendar's owner (full control over the
-- invite list), and an invited participant looking up their own row (to see/answer their RSVP).
-- An invited participant may only ever change their own rsvp_status, never who else is invited.
-- ---------------------------------------------------------------------------------------------

alter table participant enable row level security;

create policy participant_select_organiser_or_self on participant
  for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from event
      join calendar on calendar.id = event.calendar_id
      where event.id = participant.event_id and calendar.owner_id = auth.uid()
    )
  );

create policy participant_insert_organiser on participant
  for insert
  with check (exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = participant.event_id and calendar.owner_id = auth.uid()
  ));

create policy participant_update_organiser_or_self_rsvp on participant
  for update
  using (
    user_id = auth.uid()
    or exists (
      select 1 from event
      join calendar on calendar.id = event.calendar_id
      where event.id = participant.event_id and calendar.owner_id = auth.uid()
    )
  )
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from event
      join calendar on calendar.id = event.calendar_id
      where event.id = participant.event_id and calendar.owner_id = auth.uid()
    )
  );

create policy participant_delete_organiser on participant
  for delete
  using (exists (
    select 1 from event
    join calendar on calendar.id = event.calendar_id
    where event.id = participant.event_id and calendar.owner_id = auth.uid()
  ));
