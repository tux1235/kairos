-- 0024_publish_notification — telling a feed's subscribers about version n+1 (#460, D-3,
-- SSD §6.6, NFR-9).
--
-- "Changing a published schedule creates version n+1 and notifies subscribers" (SSD §6.6). A
-- calendar app subscribed to the feed URL is anonymous to us, so a subscriber is one of two
-- people we can name (decided on #460, ADR-031):
--
-- - an address the coordinator emailed the feed to (#459, `email_invitation` of kind
--   `published_feed`, sent or delivered, not suppressed): told by email;
-- - a Kairos user whose calendar subscribes to the feed's URL (an `ics` calendar, #470): told by
--   a push, through Expo, to each of their devices' tokens.
--
-- `push_token` is a device's Expo push token, one row per token, owned by the signed-in user who
-- registered it. A device that changes hands moves its token with `register_push_token`, which
-- takes it from whoever had it, since RLS would refuse the caller that row.
--
-- `published_schedule.notified_at` marks a version whose subscribers have been told; the API's
-- service role sweeps versions with none. Every version published before this is marked told
-- here, so nobody is told about an old change. A sweep claims a version before it sends, so a
-- restart never tells anyone twice; it may tell nobody instead, and the sweep's log says so.
--
-- `publish_notification` is one email or push about one version: to whom, and whether it went,
-- with the reason when it didn't (NFR-9). The job's owner reads them; only the service role
-- writes them. A push row names its user, never their token.
--
-- Additive.

create table push_token (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references app_user (id) on delete cascade,
  token       text not null unique check (length(token) between 1 and 200),
  platform    text not null check (platform in ('ios', 'android')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index push_token_user on push_token (user_id);

alter table push_token enable row level security;

create policy push_token_select_own on push_token
  for select using (user_id = auth.uid());

create policy push_token_delete_own on push_token
  for delete using (user_id = auth.uid());

-- The caller's device token, theirs from now on even if it was another user's.
create function register_push_token(device_token text, device_platform text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'signed in only' using errcode = '42501';
  end if;
  insert into push_token (user_id, token, platform)
  values (auth.uid(), device_token, device_platform)
  on conflict (token) do update
    set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
end
$$;

alter table published_schedule
  add column notified_at timestamptz;

update published_schedule set notified_at = published_at where notified_at is null;

create index published_schedule_unnotified on published_schedule (published_at)
  where notified_at is null;

create table publish_notification (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references schedule_job (id) on delete cascade,
  version     integer not null check (version >= 1),
  channel     text not null check (channel in ('email', 'push')),
  -- An email's address, or a push's user: exactly one.
  email       text check (email = lower(email)),
  user_id     uuid references app_user (id) on delete cascade,
  status      text not null check (status in ('sent', 'failed')),
  error       text,
  created_at  timestamptz not null default now(),
  check ((channel = 'email') = (email is not null)),
  check ((channel = 'push') = (user_id is not null))
);

create index publish_notification_job on publish_notification (job_id, version desc);

alter table publish_notification enable row level security;

create policy publish_notification_select_via_job on publish_notification
  for select using (exists (
    select 1 from schedule_job
    where schedule_job.id = publish_notification.job_id and schedule_job.created_by = auth.uid()
  ));

-- The sweep's (service role only): claims up to `batch` versions nobody has been told about,
-- oldest first, marking them told. Each comes with its job's zone, for the times in a message.
create function claim_unnotified_versions(batch integer)
returns table (
  job_id uuid, version integer, ics_feed_token text, names jsonb, tz text
)
language sql security definer set search_path = public as $$
  with claimed as (
    update published_schedule
       set notified_at = now()
     where id in (
       select id from published_schedule
        where notified_at is null
        order by published_at
        limit batch
          for update skip locked
     )
    returning published_schedule.job_id, published_schedule.version,
              published_schedule.ics_feed_token, published_schedule.names,
              published_schedule.revoked_at
  )
  select claimed.job_id, claimed.version, claimed.ics_feed_token, claimed.names,
         coalesce(schedule_job.spec -> 'horizon' ->> 'tz', 'UTC')
    from claimed
    join schedule_job on schedule_job.id = claimed.job_id
   where claimed.revoked_at is null
$$;

-- The sweep's: who to tell about a version of `target_job` behind `feed_token`. An email comes
-- with the newest invitation that carried the feed to that address: its unsubscribe token, and
-- its URL, whose origin the email's links are built on.
create function feed_subscribers(target_job uuid, feed_token text)
returns table (
  channel text, email text, unsubscribe_token text, url text, user_id uuid, push text
)
language sql stable security definer set search_path = public as $$
  (select distinct on (email_invitation.email)
          'email', email_invitation.email, email_invitation.unsubscribe_token,
          email_invitation.url, null::uuid, null::text
     from email_invitation
    where email_invitation.job_id = target_job
      and email_invitation.kind = 'published_feed'
      and email_invitation.url like '%/v1/feeds/' || feed_token || '.ics'
      and email_invitation.status in ('sent', 'delivered')
      and not exists (
        select 1 from email_suppression where email_suppression.email = email_invitation.email
      )
    order by email_invitation.email, email_invitation.created_at desc)
  union all
  (select 'push', null, null, null, push_token.user_id, push_token.token
     from push_token
    where exists (
      select 1 from calendar
       where calendar.owner_id = push_token.user_id
         and calendar.source = 'ics'
         and calendar.feed_url like '%/v1/feeds/' || feed_token || '.ics%'
    ))
$$;

revoke execute on function register_push_token(text, text) from public, anon;
grant execute on function register_push_token(text, text) to authenticated;
revoke execute on function claim_unnotified_versions(integer) from public, anon, authenticated;
revoke execute on function feed_subscribers(uuid, text) from public, anon, authenticated;
