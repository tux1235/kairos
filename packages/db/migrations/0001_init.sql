-- 0001_init — the Tier 0 calendar core (SSD §6.4).
--
-- Scope note: P0 lands only the entities the baseline calendar needs. Groups, resources,
-- schedule_job, availability_response, schedule_solution, published_schedule and subscription
-- are specified in SSD §6.4 but are not created here — they arrive with the phases that use
-- them (P4/P5/P6). RLS policies land in P1 with the Supabase project.
--
-- Migrations are additive-only within a phase (SSD §7.3). Destructive statements are rejected
-- by test/migrations.test.ts; batch them to a phase boundary instead.

-- ---------------------------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------------------------

-- Named app_user, not user: `user` is a reserved word in Postgres and would need quoting in
-- every single query. The SSD calls this entity `user`; this is a naming detail, not a model change.
create table app_user (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  display_name  text,
  -- IANA time zone id. Every instant in the system is rendered relative to a zone like this one.
  home_tz       text not null default 'UTC',
  -- {"mon": [["09:00","17:00"]], ...} — wall-clock, deliberately: working hours are a local concept.
  working_hours jsonb not null default '{}'::jsonb,
  tier          text not null default 'free'
                check (tier in ('free', 'personal', 'lifetime', 'organisation', 'institution')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table account_connection (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references app_user (id) on delete cascade,
  provider    text not null check (provider in ('google', 'microsoft', 'caldav')),
  -- Encrypted at rest with a managed KMS key; never logged, never sent to the client (SSD §12.2).
  tokens      bytea,
  sync_token  text,
  status      text not null default 'active'
              check (status in ('active', 'reauth_required', 'revoked', 'error')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, provider)
);

-- ---------------------------------------------------------------------------------------------
-- Calendars and events
-- ---------------------------------------------------------------------------------------------

create table calendar (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null references app_user (id) on delete cascade,
  account_connection_id uuid references account_connection (id) on delete cascade,
  source                text not null default 'local'
                        check (source in ('local', 'google', 'microsoft', 'caldav')),
  name                  text not null,
  colour                text not null default '#3B82F6' check (colour ~ '^#[0-9a-fA-F]{6}$'),
  visible               boolean not null default true,
  writable              boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index calendar_owner_idx on calendar (owner_id);

-- One row per series master. Instances are expanded from rrule by packages/core, not stored.
create table event (
  id          uuid primary key default gen_random_uuid(),
  calendar_id uuid not null references calendar (id) on delete cascade,
  title       text not null default '',
  -- UTC instants plus the IANA zone the event was authored in. Never a naive local time
  -- (SSD §6.4) — this pairing is what makes DST-correct rendering possible.
  start_utc   timestamptz not null,
  end_utc     timestamptz not null,
  tz          text not null,
  all_day     boolean not null default false,
  rrule       text,
  location    text,
  geo         point,
  notes       text,
  url         text,
  busy_status text not null default 'busy' check (busy_status in ('busy', 'free', 'tentative')),
  -- Provider concurrency token. Providers are mirrored, not owned (SSD §6.6).
  etag        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint event_ends_after_it_starts check (end_utc >= start_utc)
);

create index event_calendar_time_idx on event (calendar_id, start_utc, end_utc);
-- Recurring events have no meaningful end_utc for range queries; they are fetched separately.
create index event_recurring_idx on event (calendar_id) where rrule is not null;

-- Detached instance overrides and EXDATEs (FR-5).
create table event_exception (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references event (id) on delete cascade,
  -- The original UTC instant of the occurrence being overridden (RFC 5545 RECURRENCE-ID).
  recurrence_id    timestamptz not null,
  override_payload jsonb,
  cancelled        boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (event_id, recurrence_id)
);

create table participant (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references event (id) on delete cascade,
  -- null for external invitees who have no Kairos account.
  user_id     uuid references app_user (id) on delete set null,
  email       text not null,
  role        text not null default 'required'
              check (role in ('organiser', 'required', 'optional')),
  rsvp_status text not null default 'needs_action'
              check (rsvp_status in ('needs_action', 'accepted', 'declined', 'tentative')),
  created_at  timestamptz not null default now(),
  unique (event_id, email)
);

create index participant_user_idx on participant (user_id);
