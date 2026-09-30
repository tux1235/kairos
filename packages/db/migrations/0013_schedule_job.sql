-- 0013_schedule_job — a submitted solve and its ranked solutions (#360, D-1, NFR-4, SSD §6.4).
--
-- `schedule_job` is both the record and the queue (SSD §6.2's "Postgres-backed queue", without a
-- second queue table): the API inserts a `queued` row and answers at once, and `services/api`'s
-- job worker (service role) claims it (`queued` → `running`, `started_at`), calls the solver, and
-- writes the outcome. No request thread waits on a solve (NFR-4).
--
-- `spec` is the whole `SolveRequest` (`packages/contracts/solver.schema.json`), kept as sent.
-- `solver_version` is what the solver reported it ran with, pinned on the job (SSD §6.5), so it
-- is null until the solver has answered. `error` is the solver's own sentence for `infeasible`
-- and `failed`, null otherwise. `group_id` (SSD §6.4) arrives with `group` in the next migration.
--
-- `schedule_solution` holds each ranked candidate (`Solution` in the solver contract): its
-- `assignments` and `explanation` as the solver sent them. The worker writes a job's solutions
-- before it marks the job `succeeded`, so a reader never sees `succeeded` with none.
--
-- RLS: a caller sees and creates only their own jobs, and only `queued` ones; nothing but the
-- worker (service role, which bypasses RLS) moves a job on or writes a solution. Solutions are
-- read through their job. No update or delete policy for callers: a job is a record of a solve.
--
-- Neither table is in a sync stream: the client reads both through `/v1/schedule-jobs`.
--
-- Additive. Signed off by all three developers (relayed by the owner, 2026-09-30).

create table schedule_job (
  id              uuid primary key default gen_random_uuid(),
  created_by      uuid not null default auth.uid() references app_user (id) on delete cascade,
  status          text not null default 'queued'
                  check (status in ('queued', 'running', 'succeeded', 'infeasible', 'failed')),
  spec            jsonb not null check (jsonb_typeof(spec) = 'object'),
  solver_version  text,
  error           text,
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  finished_at     timestamptz
);

-- The worker's claim (`status = 'queued'`, oldest first) and a caller's list (newest first).
create index schedule_job_status_created_at on schedule_job (status, created_at);
create index schedule_job_created_by on schedule_job (created_by, created_at desc);

create table schedule_solution (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references schedule_job (id) on delete cascade,
  rank         integer not null check (rank >= 1),
  score        double precision not null,
  assignments  jsonb not null,
  explanation  jsonb not null,
  unique (job_id, rank)
);

alter table schedule_job enable row level security;

create policy schedule_job_select_own on schedule_job
  for select using (created_by = auth.uid());

create policy schedule_job_insert_own on schedule_job
  for insert with check (created_by = auth.uid() and status = 'queued');

alter table schedule_solution enable row level security;

create policy schedule_solution_select_via_job on schedule_solution
  for select using (exists (
    select 1 from schedule_job
    where schedule_job.id = schedule_solution.job_id and schedule_job.created_by = auth.uid()
  ));
