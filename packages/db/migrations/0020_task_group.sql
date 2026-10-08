-- 0020_task_group — named groups a task can be put in (#537, FR-14, ADR-028, SSD §6.4).
--
-- A group is its owner's alone: a non-blank name and a `position` that orders the groups on the
-- Tasks tab. Renaming one is an update of its row; nothing else names it, so a rename is one
-- write. Groups are flat: no nesting, colour or sharing (ADR-028's trade-offs).
--
-- `task.group_id` puts a task in at most one group. **Deleting a group keeps its tasks** (the
-- owner's decision on #537): `on delete set null`, so they fall back to the Tasks tab's date
-- groups. A task linked to an event (0015) may be in a group too; the two are independent.
--
-- RLS: the owner reads and writes their own groups, under the same rule as `task`. `task_all_own`
-- is left as it is; two restrictive policies add that a task's group, when it has one, is the
-- caller's own, so nobody can file a task into a group they know only the id of.
--
-- Replicated by PowerSync's `owned_task_group` stream (infra/powersync/sync-streams.yaml, in the
-- same PR), scoped by `owner_id` with no subquery (#494). Never synced to a provider, and no REST
-- route: the client writes through PowerSync as it does for tasks (ADR-028 §5).
--
-- Additive. Apply this **before** deploying the sync-streams change: the new stream reads the new
-- table. Signed off by all three developers on #537 (relayed by the owner, 2026-10-07).

create table task_group (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references app_user (id) on delete cascade,
  name       text not null check (length(trim(name)) > 0),
  position   integer not null default 0,
  created_at timestamptz not null default now()
);

create index task_group_owner_idx on task_group (owner_id);

alter table task_group enable row level security;

create policy task_group_all_own on task_group
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

alter table task
  add column group_id uuid references task_group (id) on delete set null;

create index task_group_id_idx on task (group_id) where group_id is not null;

create policy task_insert_own_group on task
  as restrictive
  for insert
  with check (
    group_id is null
    or exists (
      select 1 from task_group
      where task_group.id = task.group_id and task_group.owner_id = auth.uid()
    )
  );

create policy task_update_own_group on task
  as restrictive
  for update
  using (true)
  with check (
    group_id is null
    or exists (
      select 1 from task_group
      where task_group.id = task.group_id and task_group.owner_id = auth.uid()
    )
  );
