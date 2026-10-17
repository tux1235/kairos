-- 0027_subscription — what a person or a group has paid for (#711, SSD §6.4, §9.2, §9.4,
-- ADR-034).
--
-- One row per purchase that grants a plan: a store subscription (App Store or Play, through
-- RevenueCat, #713), a Stripe one (#714), or one set by hand (`manual`). Free is the absence of
-- a row. The subject is a user or a group, so the row has both keys and exactly one is set
-- (the SSD's `subject_id`, split so each has a foreign key). A group's plan is Organisation or
-- Institution, which cover its members and its creator (§9.2).
--
-- `renews_at` is the next renewal, null when it won't renew (cancelled, Lifetime, manual).
-- `ends_at` is when access ends, null for never (Lifetime, or open-ended). A row is in force
-- until `ends_at`. The SSD's `entitlements` column is not here: what a plan grants is one table
-- in code (`services/api`'s `entitlements.ts`), so every check reads the same source (ADR-034).
--
-- `app_user.tier` stays, unread for entitlements: `app_user_update_own` (0002) lets a person
-- write their own row, tier included, so it can't be trusted. It goes at a phase boundary.
--
-- RLS: on, with no policy, so no client reads or writes a row. Writes are the service role's
-- (the store webhooks); a caller reads what covers them through `my_subscriptions()`, which
-- has to see `membership` rows RLS (0014) shows only to a group's creator.
--
-- Additive. Signed off by all three developers (relayed by Dev B, 2026-10-17).

create table subscription (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references app_user (id) on delete cascade,
  group_id    uuid references app_group (id) on delete cascade,
  plan        text not null check (plan in ('personal', 'lifetime', 'organisation', 'institution')),
  source      text not null check (source in ('app_store', 'play_store', 'stripe', 'manual')),
  renews_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  check (num_nonnulls(user_id, group_id) = 1),
  check (group_id is null or plan in ('organisation', 'institution'))
);

create index subscription_user_id on subscription (user_id);
create index subscription_group_id on subscription (group_id);

alter table subscription enable row level security;

-- The caller's subscriptions in force: their own, and those of every group they are a member
-- of or created.
create function my_subscriptions()
returns table (
  plan text, source text, renews_at timestamptz, ends_at timestamptz, group_id uuid
)
language sql stable security definer set search_path = public as $$
  select subscription.plan, subscription.source, subscription.renews_at,
         subscription.ends_at, subscription.group_id
    from subscription
   where (subscription.ends_at is null or subscription.ends_at > now())
     and (
       subscription.user_id = auth.uid()
       or subscription.group_id in (
         select membership.group_id from membership where membership.user_id = auth.uid()
       )
       or subscription.group_id in (
         select app_group.id from app_group where app_group.created_by = auth.uid()
       )
     )
$$;

revoke execute on function my_subscriptions() from public, anon;
grant execute on function my_subscriptions() to authenticated;
