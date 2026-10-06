-- 0019_free_busy_share — a Kairos user shares their free/busy with one job (#458, D-2, D-1,
-- SSD §5.2, §12).
--
-- D-2: "Participants who do have Kairos or a connected calendar can share automatically instead
-- of manually, and can share free/busy only, never event contents." A row is one user's consent
-- for one job; deleting it revokes. Consent is given through the job's availability link
-- (`0018`), signed in: the link is what a coordinator sends, and holding it is what entitles
-- anyone to answer for that job.
--
-- **The job's owner never reads the sharer's events.** `event` and `calendar` RLS (0002) stay as
-- they are. The owner reads through `shared_busy_events`, which returns each sharer's times only:
-- start, end, zone, all-day, busy status, rule, and per exception its recurrence id,
-- cancellation and those same time fields. No title, location, notes, calendar name or anything
-- else leaves the sharer's rows. The API turns the times into busy intervals over the horizon
-- (core's `expandRecurrence` and `computeBusyIntervals`), and that is all the owner receives.
--
-- All the sharer's calendars count, Kairos and mirrored, **except subscribed ICS feeds**
-- (`source = 'ics'`): those are overlays, someone else's schedule laid over one's own (#470),
-- and #470 asked that they stay out of shared free/busy.
--
-- The functions are `security definer` with the search path pinned, as 0017's and 0018's are;
-- each checks `auth.uid()` itself, since the definer bypasses RLS.
--
-- Additive.

create table free_busy_share (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references schedule_job (id) on delete cascade,
  user_id     uuid not null references app_user (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (job_id, user_id)
);

create index free_busy_share_user on free_busy_share (user_id);

alter table free_busy_share enable row level security;

-- The sharer sees their own consents; the job's owner sees who has shared with their job.
create policy free_busy_share_select on free_busy_share
  for select using (
    user_id = auth.uid()
    or exists (
      select 1 from schedule_job
      where schedule_job.id = free_busy_share.job_id and schedule_job.created_by = auth.uid()
    )
  );

-- Revoking is the sharer deleting their own row.
create policy free_busy_share_delete_own on free_busy_share
  for delete using (user_id = auth.uid());

-- The caller shares with the job behind a live link; sharing again keeps the first consent's
-- time. Returns when they first shared. An unknown or expired link raises `P0002`.
create function share_free_busy(link_token text)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  target_job uuid;
  shared timestamptz;
begin
  if auth.uid() is null then
    raise exception 'signed in only' using errcode = '42501';
  end if;
  select job_id into target_job from availability_link
   where token = link_token and expires_at > now();
  if target_job is null then
    raise exception 'no live link' using errcode = 'P0002';
  end if;
  insert into free_busy_share (job_id, user_id) values (target_job, auth.uid())
  on conflict (job_id, user_id) do nothing;
  select created_at into shared from free_busy_share
   where job_id = target_job and user_id = auth.uid();
  return shared;
end
$$;

-- When the caller shared with the job behind this link, expired or not; null if they haven't.
create function free_busy_shared_at(link_token text)
returns timestamptz
language sql stable security definer set search_path = public as $$
  select free_busy_share.created_at
    from free_busy_share
    join availability_link on availability_link.job_id = free_busy_share.job_id
   where availability_link.token = link_token and free_busy_share.user_id = auth.uid()
$$;

-- Withdraws the caller's consent for the job behind this link, expired or not. Returns how many
-- consents it withdrew (0 or 1).
create function unshare_free_busy(link_token text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  withdrawn integer;
begin
  delete from free_busy_share
   where user_id = auth.uid()
     and job_id in (select job_id from availability_link where token = link_token);
  get diagnostics withdrawn = row_count;
  return withdrawn;
end
$$;

-- For the caller's own job: each sharer, and the times of their events that may touch the job's
-- horizon (a series always may). Times only; see the header.
create function shared_busy_events(target_job uuid)
returns table (
  user_id uuid, display_name text, email text, shared_at timestamptz, events jsonb
)
language sql stable security definer set search_path = public as $$
  select free_busy_share.user_id, app_user.display_name, app_user.email,
         free_busy_share.created_at,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'start_utc', event.start_utc,
                    'end_utc', event.end_utc,
                    'tz', event.tz,
                    'all_day', event.all_day,
                    'busy_status', event.busy_status,
                    'rrule', event.rrule,
                    'exceptions', coalesce((
                      select jsonb_agg(jsonb_build_object(
                               'recurrence_id', event_exception.recurrence_id,
                               'cancelled', event_exception.cancelled,
                               'start_utc', event_exception.override_payload -> 'start_utc',
                               'end_utc', event_exception.override_payload -> 'end_utc',
                               'all_day', event_exception.override_payload -> 'all_day',
                               'busy_status', event_exception.override_payload -> 'busy_status'
                             ))
                        from event_exception
                       where event_exception.event_id = event.id
                    ), '[]'::jsonb)
                  ))
             from event
             join calendar on calendar.id = event.calendar_id
            where calendar.owner_id = free_busy_share.user_id
              and calendar.source <> 'ics'
              and (
                event.rrule is not null
                or (event.start_utc < (schedule_job.spec -> 'horizon' ->> 'end')::timestamptz
                    and event.end_utc > (schedule_job.spec -> 'horizon' ->> 'start')::timestamptz)
              )
         ), '[]'::jsonb)
    from free_busy_share
    join schedule_job on schedule_job.id = free_busy_share.job_id
    join app_user on app_user.id = free_busy_share.user_id
   where free_busy_share.job_id = target_job
     and schedule_job.created_by = auth.uid()
   order by free_busy_share.created_at
$$;

revoke execute on function share_free_busy(text) from public, anon;
grant execute on function share_free_busy(text) to authenticated;
revoke execute on function free_busy_shared_at(text) from public, anon;
grant execute on function free_busy_shared_at(text) to authenticated;
revoke execute on function unshare_free_busy(text) from public, anon;
grant execute on function unshare_free_busy(text) to authenticated;
revoke execute on function shared_busy_events(uuid) from public, anon;
grant execute on function shared_busy_events(uuid) to authenticated;
