-- 0014_group_membership_resource — a school, club or team, its people and its rooms (#360, D-1,
-- SSD §6.4).
--
-- Where a schedule job's participants and resources come from, so the coordinator picks them
-- instead of typing them in. P4 has one kind of user of a group: the coordinator who made it.
--
-- `app_group`, not `group`: `group` is reserved in Postgres, the reason 0001 named `app_user`.
-- `created_by` owns it. The SSD's `org_id` and `join_policy` are not here: organisations are P6's
-- admin console and nobody joins a group yet (P5's links), so neither has anything to hold.
--
-- `membership` is one person on a group's roster. Most of a school's roster has no Kairos
-- account, so `user_id` is nullable and the row carries the person's own `name` and, when the
-- roster has one, `email` (lower-cased by the import, one person per address in a group).
-- `role` is the roster's word for them (student, teacher, coach); `attributes` is every other
-- column the roster had (subject choices, qualifications, cohort), as text. It has its own `id`,
-- because a rostered person with no account has nothing else to be keyed by.
--
-- `resource` is a room, pitch or piece of equipment. `class` is what a session asks for
-- (`resource_class` in the solver contract), `capacity` its seats. The SSD's
-- `availability_calendar_id` waits for the solver to be given a room's busy time from a calendar.
--
-- RLS: everything is the group creator's alone — the group by `created_by`, its members and
-- resources through it.
--
-- Additive. Signed off by all three developers (relayed by the owner, 2026-09-30).

create table app_group (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid not null default auth.uid() references app_user (id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  created_at  timestamptz not null default now()
);

create index app_group_created_by on app_group (created_by);

create table membership (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references app_group (id) on delete cascade,
  user_id     uuid references app_user (id) on delete set null,
  name        text not null check (length(trim(name)) > 0),
  email       text check (email = lower(email)),
  role        text not null default 'member',
  attributes  jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  created_at  timestamptz not null default now(),
  unique (group_id, email)
);

create table resource (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references app_group (id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  class       text not null check (length(trim(class)) > 0),
  capacity    integer not null check (capacity >= 1),
  created_at  timestamptz not null default now()
);

create index membership_group_id on membership (group_id);
create index resource_group_id on resource (group_id);

alter table app_group enable row level security;

create policy app_group_all_own on app_group
  for all using (created_by = auth.uid()) with check (created_by = auth.uid());

alter table membership enable row level security;

create policy membership_all_via_group on membership
  for all
  using (exists (
    select 1 from app_group
    where app_group.id = membership.group_id and app_group.created_by = auth.uid()
  ))
  with check (exists (
    select 1 from app_group
    where app_group.id = membership.group_id and app_group.created_by = auth.uid()
  ));

alter table resource enable row level security;

create policy resource_all_via_group on resource
  for all
  using (exists (
    select 1 from app_group
    where app_group.id = resource.group_id and app_group.created_by = auth.uid()
  ))
  with check (exists (
    select 1 from app_group
    where app_group.id = resource.group_id and app_group.created_by = auth.uid()
  ));
