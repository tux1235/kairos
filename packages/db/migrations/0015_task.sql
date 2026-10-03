-- 0015_task — lightweight tasks with optional due dates (#455, FR-14, ADR-022, SSD §6.4).
--
-- A task is its owner's alone: a title, an optional due, and `completed_at` (null while it is
-- open; done is `completed_at is not null`, so there is no second column to disagree with it).
-- Nothing else FR-14 names: no notes, lists, priority or repeating tasks.
--
-- The due follows ADR-008's all-day rule for events: a UTC instant plus the IANA zone it was set
-- in, and `due_all_day` for a due that is a date, stored as local midnight in `due_tz`. Instant
-- and zone come together or not at all; an all-day due needs a due.
--
-- **A task can belong to one occurrence of an event** (the owner's addition on #455, signed with
-- the table): `event_id` plus `occurrence_start_utc`, the occurrence's original start, the key an
-- override names it by (`event_exception.recurrence_id`). For a non-repeating event it is the
-- event's start, and the trigger below keeps it equal when the event moves. A linked task has no
-- due of its own: its due is its occurrence's start, read from the event, so it never goes stale.
--
-- **When its occurrence goes, the task stays**, standalone: its due becomes the occurrence's start
-- (the moved start, when an override moved it), with the event's zone and all-day flag, and the
-- link is cleared. Three ways an occurrence goes, all handled here rather than in the client,
-- because a provider's delete arrives through the sync loop with no client present:
--
-- - the event row is deleted (in the app, by `delete_mirrored_event`, or by a calendar's cascade
--   on a disconnect): `before delete on event`, while its exceptions are still there to read;
-- - one occurrence is cancelled (an EXDATE or a cancelled exception): `after insert or update` on
--   `event_exception` once the row is `cancelled`.
--
-- The trigger functions are `security definer` with the search path pinned, as 0012's are, so a
-- delete releases the tasks whatever the caller may see. `event_id` is `on delete set null` only
-- as a backstop: if the release ever did not run, the link check fails and the delete is refused
-- rather than a task losing its due.
--
-- RLS: the owner reads and writes their own tasks, and may link one only to an event in a
-- calendar they own. Replicated by PowerSync's `owned_task` stream
-- (infra/powersync/sync-streams.yaml, in the same PR); tasks never sync to a provider.
--
-- Additive. Signed off by all three developers, with the event link (relayed by the owner,
-- 2026-10-03).

create table task (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null default auth.uid() references app_user (id) on delete cascade,
  title                text not null check (length(trim(title)) > 0),
  due_utc              timestamptz,
  due_tz               text,
  due_all_day          boolean not null default false,
  event_id             uuid references event (id) on delete set null,
  occurrence_start_utc timestamptz,
  completed_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint task_due_whole check ((due_utc is null) = (due_tz is null)),
  constraint task_all_day_has_due check (not due_all_day or due_utc is not null),
  constraint task_link_whole check ((event_id is null) = (occurrence_start_utc is null)),
  constraint task_linked_has_no_due check (event_id is null or due_utc is null)
);

create index task_owner_idx on task (owner_id);
create index task_event_idx on task (event_id) where event_id is not null;

create trigger task_set_updated_at
  before update on task
  for each row
  execute function set_updated_at();

alter table task enable row level security;

create policy task_all_own on task
  for all
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and (
      event_id is null
      or exists (
        select 1 from event
        join calendar on calendar.id = event.calendar_id
        where event.id = task.event_id and calendar.owner_id = auth.uid()
      )
    )
  );

create function release_tasks_of_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update task set
    due_utc = coalesce((occurrence.payload ->> 'start_utc')::timestamptz, task.occurrence_start_utc),
    due_tz = coalesce(occurrence.payload ->> 'tz', old.tz),
    due_all_day = coalesce((occurrence.payload ->> 'all_day')::boolean, old.all_day),
    event_id = null,
    occurrence_start_utc = null
  from (
    select linked.id, event_exception.override_payload as payload
    from task linked
    left join event_exception
      on event_exception.event_id = linked.event_id
      and event_exception.recurrence_id = linked.occurrence_start_utc
    where linked.event_id = old.id
  ) occurrence
  where task.id = occurrence.id;
  return old;
end;
$$;

create trigger event_release_tasks
  before delete on event
  for each row
  execute function release_tasks_of_event();

create function release_tasks_of_cancelled_occurrence() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  moved jsonb;
begin
  if tg_op = 'UPDATE' then
    moved := old.override_payload;
  end if;
  update task set
    due_utc = coalesce((moved ->> 'start_utc')::timestamptz, new.recurrence_id),
    due_tz = coalesce(moved ->> 'tz', event.tz),
    due_all_day = coalesce((moved ->> 'all_day')::boolean, event.all_day),
    event_id = null,
    occurrence_start_utc = null
  from event
  where event.id = new.event_id
    and task.event_id = new.event_id
    and task.occurrence_start_utc = new.recurrence_id;
  return new;
end;
$$;

create trigger event_exception_release_tasks
  after insert or update of cancelled on event_exception
  for each row
  when (new.cancelled)
  execute function release_tasks_of_cancelled_occurrence();

create function follow_moved_single_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update task set occurrence_start_utc = new.start_utc
  where task.event_id = new.id and task.occurrence_start_utc = old.start_utc;
  return new;
end;
$$;

create trigger event_tasks_follow_move
  after update of start_utc on event
  for each row
  when (old.rrule is null and new.rrule is null and new.start_utc is distinct from old.start_utc)
  execute function follow_moved_single_event();
