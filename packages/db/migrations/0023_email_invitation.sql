-- 0023_email_invitation — invitation emails to a group's roster (#459, D-2, D-3, NFR-5, NFR-9).
--
-- A coordinator sends the people on a roster (`membership`, 0014) a job's availability link
-- (#457) or its published feed (#456), one email each. Recipients need no account.
--
-- `email_invitation` is one email to one address: what it carried (`kind`, `url`), and what
-- became of it (`status`), so a failure or a bounce is visible to the coordinator, never
-- silent (NFR-9). `queued` is written before the provider is called; the API then records
-- `sent` with the provider's message id, or `failed` with its error. The provider's webhook
-- later moves a sent email to `delivered`, `bounced` or `complained`. An address on the
-- suppression list is written straight away as `suppressed` and never sent.
--
-- `email_suppression` holds every address that must not be emailed again: it unsubscribed
-- through an email's link, or the provider reported it bounced or complained. It holds the
-- address and why, nothing else, and no policy lets a caller read it: only the functions below
-- touch it. Unsubscribing is GDPR's opt-out (NFR-5); it covers every coordinator, since the
-- address said no to email from Kairos, not to one person.
--
-- The coordinator reads their own invitations through RLS and updates their status after a
-- send (their own rows only; the suppression list is out of their reach). They create them only
-- through `queue_email_invitations`, which checks the group and the job are theirs and applies
-- the suppression list, since the definer bypasses RLS. Each invitation carries a
-- 244-random-bit `unsubscribe_token`, made here, for its email's link; `unsubscribe_email`
-- takes it signed out. `record_email_event` is the webhook's, as the service role only.
--
-- Additive.

create table email_invitation (
  id                   uuid primary key default gen_random_uuid(),
  created_by           uuid not null default auth.uid() references app_user (id) on delete cascade,
  group_id             uuid not null references app_group (id) on delete cascade,
  membership_id        uuid references membership (id) on delete set null,
  job_id               uuid not null references schedule_job (id) on delete cascade,
  email                text not null check (email = lower(email)),
  kind                 text not null check (kind in ('availability_link', 'published_feed')),
  url                  text not null,
  status               text not null default 'queued'
                       check (status in ('queued', 'sent', 'delivered', 'failed', 'bounced',
                                         'complained', 'suppressed')),
  error                text,
  provider_message_id  text unique,
  unsubscribe_token    text not null unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index email_invitation_group on email_invitation (group_id, created_at desc);
create index email_invitation_job on email_invitation (job_id, kind);
-- The rate limit counts a coordinator's emails over the last day.
create index email_invitation_created_by on email_invitation (created_by, created_at);

create table email_suppression (
  email       text primary key check (email = lower(email)),
  reason      text not null check (reason in ('unsubscribed', 'bounced', 'complained')),
  created_at  timestamptz not null default now()
);

alter table email_invitation enable row level security;
alter table email_suppression enable row level security;

create policy email_invitation_select_own on email_invitation
  for select using (created_by = auth.uid());

create policy email_invitation_update_own on email_invitation
  for update using (created_by = auth.uid()) with check (created_by = auth.uid());

-- One invitation per recipient (`[{ "membership_id": uuid | null, "email": text }]`) for the
-- caller's group and job. A suppressed address is written as `suppressed`, the rest as `queued`.
-- No such group or job of the caller's raises `P0002` (PostgREST answers it 404).
create function queue_email_invitations(
  target_group uuid, target_job uuid, invite_kind text, invite_url text, recipients jsonb
)
returns setof email_invitation
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from app_group where id = target_group and created_by = auth.uid();
  if not found then
    raise exception 'no group % for this caller', target_group using errcode = 'P0002';
  end if;
  perform 1 from schedule_job where id = target_job and created_by = auth.uid();
  if not found then
    raise exception 'no job % for this caller', target_job using errcode = 'P0002';
  end if;
  return query
  insert into email_invitation
    (created_by, group_id, membership_id, job_id, email, kind, url, status, unsubscribe_token)
  select auth.uid(), target_group, (recipient ->> 'membership_id')::uuid, target_job,
         lower(recipient ->> 'email'), invite_kind, invite_url,
         case when exists (
           select 1 from email_suppression
            where email_suppression.email = lower(recipient ->> 'email')
         ) then 'suppressed' else 'queued' end,
         replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
    from jsonb_array_elements(recipients) as recipient
  returning *;
end
$$;

-- An email's unsubscribe link, signed out: its address is never emailed again. Returns whether
-- the token was known.
create function unsubscribe_email(token text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  address text;
begin
  select email into address from email_invitation where unsubscribe_token = token;
  if not found then
    return false;
  end if;
  insert into email_suppression (email, reason) values (address, 'unsubscribed')
    on conflict (email) do nothing;
  return true;
end
$$;

-- The provider's webhook (service role only): what became of a sent email. A bounce or a
-- complaint also puts its address on the suppression list. Returns whether the message was ours.
create function record_email_event(message_id text, event text, detail text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  address text;
begin
  if event not in ('delivered', 'bounced', 'complained') then
    raise exception 'unknown email event %', event using errcode = '22023';
  end if;
  update email_invitation
     set status = case
                    -- A late `delivered` never hides a bounce or a complaint already recorded.
                    when event = 'delivered' and status in ('bounced', 'complained') then status
                    else event
                  end,
         error = coalesce(detail, error),
         updated_at = now()
   where provider_message_id = message_id
  returning email into address;
  if not found then
    return false;
  end if;
  if event in ('bounced', 'complained') then
    insert into email_suppression (email, reason) values (address, event)
      on conflict (email) do nothing;
  end if;
  return true;
end
$$;

revoke execute on function queue_email_invitations(uuid, uuid, text, text, jsonb)
  from public, anon;
grant execute on function queue_email_invitations(uuid, uuid, text, text, jsonb) to authenticated;
grant execute on function unsubscribe_email(text) to anon, authenticated;
revoke execute on function record_email_event(text, text, text) from public, anon, authenticated;
