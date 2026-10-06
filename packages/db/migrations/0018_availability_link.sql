-- 0018_availability_link — account-free availability responses into a job (#457, D-2, NFR-5,
-- SSD §6.4, §12.2).
--
-- A job's owner makes a link; anyone holding it marks when they are busy, with no account. The
-- slot grid is the one agreed on #457: `slot_minutes`-long slots from the job's
-- `spec->'horizon'->>'start'`, offered only inside the coordinator's daily `window` (`HH:MM` in
-- the horizon's zone, `[start, end)`, `end` up to `24:00`, never wrapping midnight). A response's
-- `slots` is that grid's base64 bitmap, 1 = busy, kept as sent; the API checks it against the
-- grid with core's `decodeSlotBitmap` before it gets here.
--
-- The SSD's `availability_response` columns, plus `link_id`, `created_at` and `updated_at`.
-- `availability_link` is new (ADR-025): the token a link carries, the name respondents see (the
-- job holds only keys, as for #456's feeds), the window and the link's expiry.
--
-- **No email, no account, no cross-linking** (NFR-5): a response is a label the respondent
-- chose and a bitmap. Its `expires_at` is the link's, and `delete_expired_availability` (run by
-- the API's service role on a schedule) deletes it then. A link row holds nothing personal and
-- stays, so an expired link answers "closed" (410) rather than "unknown" (404).
--
-- Tokens are 244 random bits (two v4 uuids, dashes dropped), made here, as 0017's are.
--
-- Signed out, both tables are reached only through the `security definer` functions below and
-- only by token: no policy lets anon see either table. The owner reads their jobs' links and
-- responses through RLS (never the respondent token), and creates a link through
-- `create_availability_link`, which checks `auth.uid()` itself since the definer bypasses RLS.
--
-- Additive.

create table availability_link (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null references schedule_job (id) on delete cascade,
  token         text not null unique,
  job_name      text not null check (length(btrim(job_name)) between 1 and 120),
  window_start  text not null check (window_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_end    text not null check (window_end ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  slot_minutes  integer not null default 30 check (slot_minutes > 0),
  expires_at    timestamptz not null,
  created_at    timestamptz not null default now(),
  -- `HH:MM` compares as text in clock order, and `24:00` after every other.
  check (window_start < window_end)
);

create index availability_link_job on availability_link (job_id, created_at desc);

create table availability_response (
  id                uuid primary key default gen_random_uuid(),
  job_id            uuid not null references schedule_job (id) on delete cascade,
  link_id           uuid not null references availability_link (id) on delete cascade,
  respondent_token  text not null unique,
  respondent_label  text not null check (length(btrim(respondent_label)) between 1 and 80),
  slots             text not null,
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index availability_response_job on availability_response (job_id, created_at);
create index availability_response_expires_at on availability_response (expires_at);

alter table availability_link enable row level security;

create policy availability_link_select_via_job on availability_link
  for select using (exists (
    select 1 from schedule_job
    where schedule_job.id = availability_link.job_id and schedule_job.created_by = auth.uid()
  ));

alter table availability_response enable row level security;

create policy availability_response_select_via_job on availability_response
  for select using (exists (
    select 1 from schedule_job
    where schedule_job.id = availability_response.job_id and schedule_job.created_by = auth.uid()
  ));

-- A new link for the caller's job. No such job of the caller's raises `P0002` (PostgREST
-- answers it 404).
create function create_availability_link(
  target_job uuid,
  link_job_name text,
  link_window_start text,
  link_window_end text,
  link_expires_at timestamptz
)
returns availability_link
language plpgsql security definer set search_path = public as $$
declare
  created availability_link;
begin
  perform 1 from schedule_job where id = target_job and created_by = auth.uid();
  if not found then
    raise exception 'no job % for this caller', target_job using errcode = 'P0002';
  end if;
  insert into availability_link (job_id, token, job_name, window_start, window_end, expires_at)
  values (
    target_job,
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    link_job_name, link_window_start, link_window_end, link_expires_at
  )
  returning * into created;
  return created;
end
$$;

-- What a link shows a respondent: its name, the job's horizon, the window and the slot length,
-- and when it closes, so the API can answer 410. Nothing else about the job. No row for an
-- unknown token.
create function availability_link_by_token(link_token text)
returns table (
  job_name text, horizon jsonb, window_start text, window_end text, slot_minutes integer,
  expires_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select availability_link.job_name, schedule_job.spec -> 'horizon',
         availability_link.window_start, availability_link.window_end,
         availability_link.slot_minutes, availability_link.expires_at
    from availability_link
    join schedule_job on schedule_job.id = availability_link.job_id
   where availability_link.token = link_token
$$;

-- A respondent's answer to a live link. Returns its respondent token; an unknown or expired
-- link raises `P0002`.
create function submit_availability_response(link_token text, label text, response_slots text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  link availability_link;
  respondent text;
begin
  select * into link from availability_link
   where token = link_token and expires_at > now();
  if not found then
    raise exception 'no live link' using errcode = 'P0002';
  end if;
  respondent := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into availability_response
    (job_id, link_id, respondent_token, respondent_label, slots, expires_at)
  values (link.job_id, link.id, respondent, label, response_slots, link.expires_at);
  return respondent;
end
$$;

-- The answer behind a respondent token, on a live link. No row when either is gone.
create function availability_response_by_token(link_token text, respondent text)
returns table (respondent_label text, slots text)
language sql stable security definer set search_path = public as $$
  select availability_response.respondent_label, availability_response.slots
    from availability_response
    join availability_link on availability_link.id = availability_response.link_id
   where availability_link.token = link_token
     and availability_response.respondent_token = respondent
     and availability_response.expires_at > now()
$$;

-- Changes that answer. Returns whether there was one to change.
create function update_availability_response(
  link_token text, respondent text, label text, response_slots text
)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update availability_response
     set respondent_label = label, slots = response_slots, updated_at = now()
   where respondent_token = respondent
     and expires_at > now()
     and link_id = (select id from availability_link where token = link_token);
  return found;
end
$$;

-- The schedule's sweep (service role only): deletes every expired response. Returns how many.
create function delete_expired_availability()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  deleted integer;
begin
  delete from availability_response where expires_at <= now();
  get diagnostics deleted = row_count;
  return deleted;
end
$$;

revoke execute on function create_availability_link(uuid, text, text, text, timestamptz)
  from public, anon;
grant execute on function create_availability_link(uuid, text, text, text, timestamptz)
  to authenticated;
grant execute on function availability_link_by_token(text) to anon, authenticated;
grant execute on function submit_availability_response(text, text, text) to anon, authenticated;
grant execute on function availability_response_by_token(text, text) to anon, authenticated;
grant execute on function update_availability_response(text, text, text, text)
  to anon, authenticated;
revoke execute on function delete_expired_availability() from public, anon, authenticated;
