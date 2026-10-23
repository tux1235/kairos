# infra — [Dev B; Railway is Dev A's, ADR-017]

Infrastructure as code, CI configuration and environments.

## What is here now (P0)

- `docker-compose.yml` — local Postgres 16, unused by `pnpm dev` but ready for P1 migration work.
- CI lives in `.github/workflows/ci.yml` (also Dev B's).

## The API on Railway (#318) — [Dev A, ADR-017]

`services/api` runs on Railway from `services/api/Dockerfile`, built from the repository root. Its
settings live in the dashboard, as the solver's do (#373; `services/api/railway.json` is gone,
since Railway stops reading Config as Code on 2026-12-01).

- **Build:** the variable `RAILWAY_DOCKERFILE_PATH=services/api/Dockerfile`; Watch Paths
  `/services/api/**`, `/services/integrations/**`, `/packages/db/**`, `/packages/core/**`,
  `/packages/contracts/**` and `/pnpm-lock.yaml`, so only a push that touches the API or a
  package it uses redeploys it.
- **Deploy:** Healthcheck Path `/health`; restart policy On Failure, at most 10 retries (the
  free plan offers no Always). The dashboard offers no overlap or draining setting, so for a
  moment during a deploy the old and new instances can both run their sync loop.
- **One instance, always on.** The sync loop is an in-process `setInterval` with no lock, so a
  second replica, or a laptop API with the service-role key, syncs every connection twice. Leave
  replicas at 1 and serverless (app sleeping) off.
- **Variables**, set in the service's Variables tab: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `KAIROS_TOKEN_ENCRYPTION_KEY` (the value that encrypted the stored
  tokens, or every connection needs reconnecting), `KAIROS_OAUTH_REDIRECT_ALLOWLIST` (unset
  means `kairos://,exp://`; a value must still include `kairos://`, or every store build's
  connect answers "The server doesn't recognise it" — #335; the web app's connect needs
  `https://app.justkairos.com/`, trailing slash included, since entries are prefixes), `KAIROS_WEB_ORIGINS` (#405: the
  comma-separated origins a browser may call the API from, never `*`; unset means none, so the
  web target is refused; outside production `http://localhost:8082` is always allowed), and
  `GOOGLE_OAUTH_*` and `MICROSOFT_OAUTH_*` with each `*_REDIRECT_URI` on the Railway domain
  (`/v1/connections/google/callback`, `/v1/connections/microsoft/callback`). `PORT` is Railway's;
  the image sets `HOST=0.0.0.0`.
- **Running** means the deploy log says `sync loop started` and `/health` reports
  `database: ok` and `solver: ok`.
- **Restart** from the service's Deployments tab (Restart), or push to `main`.

## Invitation email (#459) — [Dev B, ADR-030]

The API sends invitation emails through Resend. Setting the variables on Railway is the Railway
owner's (ADR-017); without the first two, `POST /v1/groups/{id}/invitations` answers 503.

- `RESEND_API_KEY`: a Resend API key with sending access.
- `KAIROS_EMAIL_FROM`: the sender, e.g. `Kairos <invite@your-domain>`, on a domain verified in
  Resend (its SPF and DKIM records added at the DNS host). Until then Resend sends only to the
  account's own address.
- `RESEND_WEBHOOK_SECRET`: the `whsec_…` secret of a Resend webhook pointed at
  `https://<api domain>/v1/webhooks/email`, subscribed to `email.delivered`, `email.bounced`
  and `email.complained`. Without it bounces are not recorded.
- `KAIROS_API_BASE_URL` (optional): the API's public origin, for the feed and one-click
  unsubscribe URLs in an email; unset, the request's own origin is used.
- `EXPO_ACCESS_TOKEN` (optional, #460, ADR-031): needed only if push security is turned on in
  Expo; the publish notifier pushes through Expo's service without it otherwise.

## The solver on Railway (#367) — [Dev A, ADR-017]

`services/solver` runs as its own Railway service, `solver` (live since 2026-09-29), from
`services/solver/Dockerfile`, built from the repository root, since it reads
`packages/contracts/solver.schema.json`. **Its settings live in the dashboard, not a file:**
Railway's Config as Code (`railway.json`) is deprecated and closed to new services, and its
replacement, Infrastructure as Code, isn't applied on deploy — it needs the Railway CLI and a
CI token, more than two services need.

- **The build is chosen by a variable,** `RAILWAY_DOCKERFILE_PATH=services/solver/Dockerfile`.
  Without it, Railpack detects the pnpm workspace and fails with "No start command detected".
- **Settings:** Healthcheck Path `/health`; Watch Paths `/services/solver/**` and
  `/packages/contracts/solver.schema.json`, so only a push that touches the solver redeploys it.
- **Private only.** No public domain: only the API calls it, over Railway's private network,
  which reaches the container on IPv4 (`0.0.0.0`).
- **One instance.** Finished jobs live in a process-local dict until the P4 job queue, so a
  second replica answers `GET /solve/{id}` for jobs it never saw.
- **Variables:** on `solver`, `RAILWAY_DOCKERFILE_PATH` (above) and `PORT=8000`, so the API's
  address can name the port. On the API,
  `KAIROS_SOLVER_URL=http://${{solver.RAILWAY_PRIVATE_DOMAIN}}:8000`.
- **Running** means the API's `/health` reports `solver: ok`, and a `POST` to
  `/v1/schedule-jobs/validate` with `packages/contracts/fixtures/solve-request.valid.json`
  answers `200`.

## The web target on Railway (#468) — [Dev A, ADR-017, ADR-021]

The `web` service (live since 2026-10-03; at `https://app.justkairos.com` since 2026-10-11, #619): the
static web export of `apps/mobile`, served by `apps/mobile/scripts/serve-web.mjs`. It is what
an availability link opens (`/availability/<token>`, every token answered with the one exported
link page), and the signed-in web app at the same origin. Built from `apps/mobile/Dockerfile`,
from the repository root; that Dockerfile has its own `Dockerfile.dockerignore`, because the root
`.dockerignore` leaves `apps/` out of the API's and the solver's builds (Railway honours it).

- **Build:** `RAILWAY_DOCKERFILE_PATH=apps/mobile/Dockerfile`; Watch Paths `/apps/mobile/**`,
  `/packages/ui/**`, `/packages/core/**`, `/packages/contracts/**` and `/pnpm-lock.yaml`.
- **Variables** — read **at build time**, since Metro inlines them into the bundle, so a change
  needs a redeploy: `EXPO_PUBLIC_API_URL` (the API's public URL), and for the signed-in app
  `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`, as references to the API's
  `SUPABASE_*`. `PORT=8080`, which the domain targets.
- **Deploy:** a public domain; Healthcheck Path `/`. Any number of replicas: it holds no state.
- **Custom domains (#619):** `app.justkairos.com` on this service (port `8080`) and
  `api.justkairos.com` on the API, each a CNAME plus a `_railway-verify` TXT record at
  Squarespace. The Railway addresses stay attached for builds and links that already name them.
  On the API, `KAIROS_LINK_BASE_URL` and `KAIROS_API_BASE_URL` name the new hosts, so links and
  feed addresses carry them; the Google and Microsoft OAuth redirect URIs do too, listed in both
  consoles next to the old ones.
- **Then, on the API:** add this service's origin to `KAIROS_WEB_ORIGINS`, or the browser is refused
  every call (#405).
- **Running** means `/availability/anything` answers 200 with `X-Robots-Tag: noindex, nofollow`,
  and the page in a browser says the link has closed (the API answered) rather than that Kairos
  can't be reached (CORS refused it).

## What lands later

| Phase | Item                                                                                |
| ----- | ----------------------------------------------------------------------------------- |
| P1    | Supabase project, RLS policies, auth providers, environment management              |
| P2    | PowerSync instance and bucket configuration — drafted in `powersync/` (see ADR-002) |
| P4    | Job queue (pgmq or Graphile Worker)                                                 |
| P7    | Load testing, error budgets, runbooks in `docs/runbooks/`                           |

## Cost ceiling

NFR-10 caps infrastructure at roughly €150/month at 10,000 monthly active users. Re-check the
running total at every phase boundary rather than at the end — architecture choices are what
move it, and they are cheap to change early and expensive to change late.
