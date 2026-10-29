-- 0028_funnel — the conversion funnel, measured in Postgres (#716, SSD §9.4, ADR-036).
--
-- §9.4's chain is link answer → account → first Schedule Job → paid. Three of its steps are
-- already rows that stay: `app_user.created_at`, a user's first `schedule_job`, their first
-- `subscription` (0027). The answer is not: `availability_response` is deleted an hour after its
-- link expires (NFR-5, ADR-025). So each answer leaves one `funnel_answer` row when it is made,
-- holding only the SHA-256 of its random respondent token: never the label, the slots, the job
-- or the link (NFR-5). An account made from the link page joins it by handing the token back
-- (`join_funnel_answer`, called by `PUT /v1/availability/{token}/free-busy`).
--
-- No third-party tracker, and nothing new for NFR-10: one small row per answer.
--
-- RLS: on, with no policy, so no client reads or writes a row. The trigger and the join are
-- security definer; `funnel_weekly()` is the service role's (the owner, in the SQL editor).
--
-- Additive. Signed off by all three developers (relayed by Dev B, 2026-10-29).

create table funnel_answer (
  respondent_hash  text primary key,
  answered_at      timestamptz not null default now(),
  -- The account that answered, once it hands the token back. Kept anonymous if it is deleted.
  user_id          uuid references app_user (id) on delete set null,
  joined_at        timestamptz
);

create index funnel_answer_user_id on funnel_answer (user_id);

alter table funnel_answer enable row level security;

create function funnel_hash(respondent text)
returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(respondent, 'UTF8')), 'hex')
$$;

-- Every answer made through `submit_availability_response` (0018, 0022) leaves its hash.
create function record_funnel_answer()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into funnel_answer (respondent_hash) values (funnel_hash(new.respondent_token))
  on conflict (respondent_hash) do nothing;
  return new;
end
$$;

create trigger availability_response_funnel
after insert on availability_response
for each row execute function record_funnel_answer();

-- The caller made, or used, an account after answering with `respondent`. The first account to
-- hand a token back keeps it; an unknown token changes nothing.
create function join_funnel_answer(respondent text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'signed in only' using errcode = '42501';
  end if;
  update funnel_answer set user_id = auth.uid(), joined_at = now()
   where respondent_hash = funnel_hash(respondent) and user_id is null;
end
$$;

revoke execute on function join_funnel_answer(text) from public, anon;
grant execute on function join_funnel_answer(text) to authenticated;

-- The funnel by week (Monday, UTC). Answers are counted in the week they were made, and an
-- answer converts when its account was made after it. Accounts are a cohort by the week they
-- were made: how many have ever made a Schedule Job, and how many have ever paid (their own
-- subscription, or one for a group they created; 0027).
create function funnel_weekly()
returns table (
  week                date,
  link_answers        bigint,
  answers_to_accounts bigint,
  accounts            bigint,
  accounts_with_job   bigint,
  accounts_paid       bigint
)
language sql stable security definer set search_path = public as $$
  with answers as (
    select date_trunc('week', funnel_answer.answered_at)::date as week,
           count(*) as link_answers,
           count(*) filter (where app_user.created_at >= funnel_answer.answered_at)
             as answers_to_accounts
      from funnel_answer
      left join app_user on app_user.id = funnel_answer.user_id
     group by 1
  ),
  cohort as (
    select date_trunc('week', app_user.created_at)::date as week,
           count(*) as accounts,
           count(*) filter (where exists (
             select 1 from schedule_job where schedule_job.created_by = app_user.id
           )) as accounts_with_job,
           count(*) filter (where exists (
             select 1 from subscription
              where subscription.user_id = app_user.id
                 or subscription.group_id in (
                   select app_group.id from app_group where app_group.created_by = app_user.id
                 )
           )) as accounts_paid
      from app_user
     group by 1
  )
  select coalesce(answers.week, cohort.week) as week,
         coalesce(answers.link_answers, 0),
         coalesce(answers.answers_to_accounts, 0),
         coalesce(cohort.accounts, 0),
         coalesce(cohort.accounts_with_job, 0),
         coalesce(cohort.accounts_paid, 0)
    from answers
    full join cohort on cohort.week = answers.week
   order by 1
$$;

revoke execute on function funnel_weekly() from public, anon, authenticated;
