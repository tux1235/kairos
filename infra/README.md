# infra — [Dev B]

Infrastructure as code, CI configuration and environments.

## What is here now (P0)

- `docker-compose.yml` — local Postgres 16, unused by `pnpm dev` but ready for P1 migration work.
- CI lives in `.github/workflows/ci.yml` (also Dev B's).

## What lands later

| Phase | Item                                                                                |
| ----- | ----------------------------------------------------------------------------------- |
| P1    | Supabase project, RLS policies, auth providers, environment management              |
| P2    | PowerSync instance and bucket configuration — drafted in `powersync/` (see ADR-002) |
| P4    | Job queue (pgmq or Graphile Worker), solver container deployment                    |
| P7    | Load testing, error budgets, runbooks in `docs/runbooks/`                           |

## Cost ceiling

NFR-10 caps infrastructure at roughly €150/month at 10,000 monthly active users. Re-check the
running total at every phase boundary rather than at the end — architecture choices are what
move it, and they are cheap to change early and expensive to change late.
