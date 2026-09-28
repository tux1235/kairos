# infra — [Dev B; Railway is Dev A's, ADR-017]

Infrastructure as code, CI configuration and environments.

## What is here now (P0)

- `docker-compose.yml` — local Postgres 16, unused by `pnpm dev` but ready for P1 migration work.
- CI lives in `.github/workflows/ci.yml` (also Dev B's).

## The API on Railway (#318) — [Dev A, ADR-017]

`services/api` runs on Railway from `services/api/Dockerfile` (built from the repository root) and
`services/api/railway.json`. Every push to `main` that touches the API or a package it uses
redeploys it.

- **One instance, always on.** The sync loop is an in-process `setInterval` with no lock, so a
  second replica, or a laptop API with the service-role key, syncs every connection twice. Leave
  replicas at 1 and serverless (app sleeping) off.
- **Variables**, set in the service's Variables tab: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `KAIROS_TOKEN_ENCRYPTION_KEY` (the value that encrypted the stored
  tokens, or every connection needs reconnecting), `KAIROS_OAUTH_REDIRECT_ALLOWLIST` (unset
  means `kairos://,exp://`; a value must still include `kairos://`, or every store build's
  connect answers "The server doesn't recognise it" — #335), and
  `GOOGLE_OAUTH_*` and `MICROSOFT_OAUTH_*` with each `*_REDIRECT_URI` on the Railway domain
  (`/v1/connections/google/callback`, `/v1/connections/microsoft/callback`). `PORT` is Railway's;
  the image sets `HOST=0.0.0.0`.
- **Running** means the deploy log says `sync loop started` and `/health` reports
  `database: ok`. The solver isn't deployed, so `/health` says `degraded` until P4.
- **Restart** from the service's Deployments tab (Restart), or push to `main`.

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
