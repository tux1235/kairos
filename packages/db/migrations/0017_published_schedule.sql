-- 0017_published_schedule — a job's chosen solution as a subscribable ICS feed (#456, D-3, SSD §6.4).
--
-- A row is one version of one job's published schedule, and never changes once written: a
-- publish from the same job is version n+1 (SSD §6.6), behind the same `ics_feed_token`, so a
-- subscriber's calendar app moves its events instead of gaining a second copy. The feed serves
-- the newest version; an earlier one stays readable by its number.
--
-- The SSD's columns, plus three. `job_id` is the line versions count along (`solution_id` alone
-- would make every rank its own feed). `names` is what the coordinator called the schedule, each
-- session and each room (`{ name, sessions: {key: name}, rooms: {key: name} }`): the solver
-- contract carries only keys, and the names exist only on the coordinator's device until they
-- publish, so a rename is a new version like any other change. People's names are never sent:
-- the feed is public. `revoked_at` withdraws a feed: every version of the job behind that token
-- stops being served, and the next publish starts a new token.
--
-- A feed is the whole schedule, every session (decided on #456, 2026-10-04); a per-person feed
-- would be additive.
--
-- The token is 244 random bits (two v4 uuids, dashes dropped), made here so a caller can't choose
-- a weak one. It is shown only to the job's owner and to whoever they give the URL.
--
-- Callers write only through the two functions below, never the table, so a version and its
-- token can't be chosen by hand. `publish_schedule` locks the job's row, so two publishes at once
-- take n+1 and n+2 rather than colliding. The feed itself is read signed out (`published_feed`,
-- granted to anon), and only through its token: no policy lets anon see the table.
--
-- The functions are `security definer` with the search path pinned, as 0012's, 0015's and 0016's
-- are; the two writes check `auth.uid()` themselves, since the definer bypasses RLS.
--
-- Additive.

create table published_schedule (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid not null references schedule_job (id) on delete cascade,
  solution_id     uuid not null references schedule_solution (id) on delete cascade,
  version         integer not null check (version >= 1),
  ics_feed_token  text not null,
  names           jsonb not null check (jsonb_typeof(names) = 'object'),
  published_at    timestamptz not null default now(),
  revoked_at      timestamptz,
  unique (job_id, version)
);

-- The feed's read: one token, newest version first.
create index published_schedule_feed on published_schedule (ics_feed_token, version desc);

alter table published_schedule enable row level security;

create policy published_schedule_select_via_job on published_schedule
  for select using (exists (
    select 1 from schedule_job
    where schedule_job.id = published_schedule.job_id and schedule_job.created_by = auth.uid()
  ));

-- The caller's job's solution at `target_rank` as the next version. No such job of the caller's,
-- or no such rank, raises `P0002` (PostgREST answers it 404).
create function publish_schedule(target_job uuid, target_rank integer, schedule_names jsonb)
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

-- Withdraws the caller's job's feed. Returns how many versions it withdrew: 0 for no live feed,
-- and for a job that isn't the caller's.
create function revoke_schedule_feed(target_job uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  withdrawn integer;
begin
  update published_schedule set revoked_at = now()
   where job_id = target_job and revoked_at is null
     and exists (
       select 1 from schedule_job where id = target_job and created_by = auth.uid()
     );
  get diagnostics withdrawn = row_count;
  return withdrawn;
end
$$;

-- What a feed serves: the newest version behind a live token, or the one asked for. No row for an
-- unknown or revoked token.
create function published_feed(feed_token text, feed_version integer default null)
returns table (job_id uuid, version integer, published_at timestamptz, names jsonb, assignments jsonb)
language sql stable security definer set search_path = public as $$
  select published_schedule.job_id, published_schedule.version, published_schedule.published_at,
         published_schedule.names, schedule_solution.assignments
    from published_schedule
    join schedule_solution on schedule_solution.id = published_schedule.solution_id
   where published_schedule.ics_feed_token = feed_token
     and published_schedule.revoked_at is null
     and (feed_version is null or published_schedule.version = feed_version)
   order by published_schedule.version desc
   limit 1
$$;

revoke execute on function publish_schedule(uuid, integer, jsonb) from public, anon;
grant execute on function publish_schedule(uuid, integer, jsonb) to authenticated;
revoke execute on function revoke_schedule_feed(uuid) from public, anon;
grant execute on function revoke_schedule_feed(uuid) to authenticated;
grant execute on function published_feed(text, integer) to anon, authenticated;
