-- 0021_schedule_job_draft — draft, re-solvable schedule jobs (#469, D-1, D-2, ADR-029).
--
-- The owner's decision on #469 (2026-10-07): a job stays editable after it is solved, its
-- availability responses update its people's busy time, and it is solved again **in place**, so
-- its links and responses (0018, 0019) and its published feed (0017) stay with one job id.
--
-- **Lifecycle.** A job may be inserted as `draft` (saved, not solved) as well as `queued`. Two
-- functions move it on, both the owner's only and both refused while the job is `queued` or
-- `running`, so the worker never sees a job change under it:
--
-- - `edit_schedule_job` replaces `spec` and makes the job a `draft` again. The last solve's
--   solutions stay readable until the next one, so the client can show them as out of date.
-- - `solve_schedule_job` queues the job again: `revision` goes up by one and the last solve's
--   outcome (`solver_version`, `error`, `started_at`, `finished_at`) is cleared.
--
-- **Solutions keep their revision.** `schedule_solution.revision` is the job's `revision` when the
-- worker wrote it, and a job reads only its current revision's solutions. Older ones are kept,
-- not deleted: a published version (0017) names its solution by id, and a feed must go on serving
-- what was published until the coordinator publishes again. So `unique (job_id, rank)` becomes
-- `unique (job_id, revision, rank)`, and `publish_schedule` is redefined to choose among the
-- current revision's solutions.
--
-- Existing rows get `revision` 1, and so do their solutions: nothing published changes.
--
-- The status check and the unique constraint are replaced, not dropped: each is the same rule,
-- widened. Additive otherwise. Signed off by all three developers on #469 (relayed by the owner,
-- 2026-10-08).

alter table schedule_job drop constraint schedule_job_status_check;
alter table schedule_job add constraint schedule_job_status_check
  check (status in ('draft', 'queued', 'running', 'succeeded', 'infeasible', 'failed'));

alter table schedule_job
  add column revision integer not null default 1 check (revision >= 1);

alter table schedule_solution
  add column revision integer not null default 1 check (revision >= 1);

alter table schedule_solution drop constraint schedule_solution_job_id_rank_key;
alter table schedule_solution add constraint schedule_solution_job_id_revision_rank_key
  unique (job_id, revision, rank);

alter policy schedule_job_insert_own on schedule_job
  with check (created_by = auth.uid() and status in ('draft', 'queued') and revision = 1);

-- P0002 for no such job of the caller's; 55000 (object_not_in_prerequisite_state) for one being
-- solved, which the API answers 409.
create function edit_schedule_job(target_job uuid, new_spec jsonb)
returns schedule_job
language plpgsql security definer set search_path = public as $$
declare
  current_status text;
  edited schedule_job;
begin
  select status into current_status from schedule_job
   where id = target_job and created_by = auth.uid()
     for update;
  if current_status is null then
    raise exception 'no job % for this caller', target_job using errcode = 'P0002';
  end if;
  if current_status in ('queued', 'running') then
    raise exception 'job % is being solved', target_job using errcode = '55000';
  end if;
  if jsonb_typeof(new_spec) is distinct from 'object' then
    raise exception 'a job''s spec is an object' using errcode = '22023';
  end if;

  update schedule_job set spec = new_spec, status = 'draft'
   where id = target_job
  returning * into edited;
  return edited;
end
$$;

create function solve_schedule_job(target_job uuid)
returns schedule_job
language plpgsql security definer set search_path = public as $$
declare
  current_status text;
  queued schedule_job;
begin
  select status into current_status from schedule_job
   where id = target_job and created_by = auth.uid()
     for update;
  if current_status is null then
    raise exception 'no job % for this caller', target_job using errcode = 'P0002';
  end if;
  if current_status in ('queued', 'running') then
    raise exception 'job % is being solved', target_job using errcode = '55000';
  end if;

  update schedule_job set
    status = 'queued',
    revision = revision + 1,
    solver_version = null,
    error = null,
    started_at = null,
    finished_at = null
   where id = target_job
  returning * into queued;
  return queued;
end
$$;

revoke execute on function edit_schedule_job(uuid, jsonb) from public, anon;
revoke execute on function solve_schedule_job(uuid) from public, anon;

-- 0017's, with one change: the solution is chosen among the job's current revision.
create or replace function publish_schedule(target_job uuid, target_rank integer, schedule_names jsonb)
returns published_schedule
language plpgsql security definer set search_path = public as $$
declare
  chosen uuid;
  token text;
  next_version integer;
  published published_schedule;
begin
  perform 1 from schedule_job
   where id = target_job and created_by = auth.uid()
     for update;
  select schedule_solution.id into chosen
    from schedule_solution
    join schedule_job on schedule_job.id = schedule_solution.job_id
   where schedule_job.id = target_job and schedule_job.created_by = auth.uid()
     and schedule_solution.revision = schedule_job.revision
     and schedule_solution.rank = target_rank;
  if chosen is null then
    raise exception 'no solution % for this job', target_rank using errcode = 'P0002';
  end if;

  select coalesce(max(version), 0) + 1 into next_version
    from published_schedule where job_id = target_job;
  select ics_feed_token into token
    from published_schedule
   where job_id = target_job and revoked_at is null
   order by version desc
   limit 1;
  if token is null then
    token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  end if;

  insert into published_schedule (job_id, solution_id, version, ics_feed_token, names)
  values (target_job, chosen, next_version, token, schedule_names)
  returning * into published;
  return published;
end
$$;
