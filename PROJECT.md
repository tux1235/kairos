# Kairos — Project State

> **This file is the state; `docs/SSD.md` (the SSD) is the plan.**
> Read this first — top to bottom — at the start of every session. It exists so that
> a developer returning after a week, or an AI assistant with no memory, can reconstruct
> exactly where things stand in under two minutes.
>
> **Session ritual (SSD §11.4):**
>
> 1. `git fetch origin && git pull --ff-only` — then read this file.
> 2. Pick the top issue from your own stream's _Next 3_ list below.
> 3. Tell your assistant: _"Read PROJECT.md and docs/SSD.md §7. I am Dev X. Continue with issue #NNN."_
> 4. Work **one** issue. Open the PR. **Update this file in the same PR.**
> 5. Blocked > half a day? Apply the escalation rule (SSD §7.5): open a `blocked` issue, tag the owner, switch tasks.
>
> **Golden rule:** commit + push this file after any work; fetch it before any session.
> A session that changes code but not `PROJECT.md` is incomplete.

Last updated: 2026-09-01 by Dev A (Client) — P1 client shell landed on top of Dev B's Supabase +
RLS work; **P0 exit criterion now met**, phase is P1

---

## Current phase

**P1 — Skeleton & design system.** Started: 2026-09-01. P0 closed the same day.

**P0 status: CLOSED, exit criterion met as written.** The client shell landed, so
[ADR-003](docs/adr/ADR-003-p0-defers-client-scaffolding.md) (which deferred `expo init` to P1)
is closed. `pnpm dev` now brings up **mobile + web + API + solver against seeded data** — one
command, all four surfaces. `apps/mobile` is a real Expo Router app; `apps/web` is its web
target rather than a second application ([ADR-004](docs/adr/ADR-004-web-is-the-expo-router-target.md)).

**Exit criterion (P1):** a user can sign up on device and see an empty, correctly-labelled
calendar in their own time zone; recurrence tests are green in CI.
→ The calendar renders correctly-labelled in a time zone, but it is the _seeded_ user's zone on
_fixture_ data. Closing P1 needs Dev B's auth (to supply the signed-in user's `home_tz`) and
Dev C's recurrence suite. **Dev A's P1 build work is done; the exit is cross-stream.**

### Still open from P0 (everything else is done — git holds the history)

- [ ] GitHub _applied_: labels + milestones P0–P7, branch protection. **Needs `gh` and real handles.**
- [ ] Each dev installs 3 competitor apps, uses them a week, files 1 "worth stealing" issue. **Human task.**
- [ ] ADR-001 and ADR-002 written but **not ratified** — all three must approve.

### What is actually verified green

`pnpm verify` = format + lint + typecheck + test. **121 tests, all passing** — 96 at P0, plus 13
from Dev B's RLS migration and 12 from the client's month grid.

| Package              | Tests | Covers                                                                                 |
| -------------------- | ----- | -------------------------------------------------------------------------------------- |
| `packages/core`      | 35    | Time-zone/DST golden files. **100% coverage** — the 90% NFR-8 gate is a build failure. |
| `packages/contracts` | 10    | Schema compiles, fixtures validate, OpenAPI parses, operationIds unique.               |
| `packages/db`        | 22    | Migration hygiene (additive-only, `timestamptz`-only), RLS coverage, seed integrity.   |
| `services/api`       | 9     | Routes, range validation, degraded health, 502 when the solver is down.                |
| `services/solver`    | 33    | Contract parity with TS, `/validate` conflict codes, placement rules, job lifecycle.   |
| `packages/ui`        | 12    | Month-grid day bucketing: DST crossings, viewer-zone placement, 40-event density.      |

The web target is verified by `npx expo export --platform web` in `apps/mobile`: it statically
renders all four routes, and the month view shows the fixtures on the correct local days.
**This is not yet in CI** — see debt below.

---

## Where each stream stands

| Stream     | Owner | Status       | Now working on                                          | Blocked by                         |
| ---------- | ----- | ------------ | ------------------------------------------------------- | ---------------------------------- |
| Client     | Dev A | **P1 built** | P1 exit wiring (needs Dev B auth)                       | Dev B — signed-in user's `home_tz` |
| Platform   | Dev B | in progress  | P1 Supabase live, Google auth verified; Apple auth next | Dev C review on the RLS migration  |
| Scheduling | Dev C | scaffolded   | P1 RRULE engine on core                                 | —                                  |

> Names not yet assigned. **Immediate action (SSD §12.5): assign A/B/C by name and record here.**
> CODEOWNERS uses `@dev-a`/`@dev-b`/`@dev-c` placeholders that assign nobody until replaced.

---

## Next 3 issues per stream (ordered — start at the top)

_Not yet created on GitHub (needs `gh` or the web UI). These are the agreed next units of work._

- **Client (Dev A):** _the three P1 items below are done — shell, tokens + components, month view._
  1. `[P1][FR-4]` Render the **signed-in** user's `home_tz` instead of the hard-coded fixture zone.
     **Blocked on Dev B's auth** — pick up the moment it lands; this is the last of Dev A's P1 exit.
  2. `[P2][NFR-6]` A component-test harness for `packages/ui` (only the grid _logic_ is tested today;
     `Button`, `Text` and `MonthView` have none) + the web export wired into CI.
  3. `[P2][FR-4]` Day and week views on the same grid layer, then the event editor.
- **Platform (Dev B):**
  1. `[P1][FR-1]` Supabase project + auth. **Partly done:** project live at
     `izeepfiekmtttktvrqvp.supabase.co`; magic link (on by default) and Google both confirmed
     working — `/auth/v1/settings` reports `google: true`, and `/auth/v1/authorize?provider=google`
     302s to `accounts.google.com` with the right `client_id`/`redirect_uri`. **Remaining:**
     Apple Sign In (needs a paid Apple Developer enrollment — human task), and wiring
     `SUPABASE_URL` / `SUPABASE_ANON_KEY` into `services/api` (not started, no code changed yet).
  2. `[P1][NFR-10]` **Done, pending review:** `0002_rls_policies.sql` — RLS + policies for all six
     P0 tables (branch `b/p1-schema-rls-policies`, **PR #1** open against
     `abc/p0-scaffold-monorepo`). Wording corrected: the old phrasing ("remaining SSD §6.4
     entities + RLS") overstated scope — `0001_init.sql` already defers
     `group`/`resource`/`schedule_job`/etc. to P4/P5/P6, each bringing its own policies.
  3. `[P1]` Generate API types from `openapi.yaml`; add the OpenAPI breaking-change diff to CI.
- **Scheduling (Dev C):**
  1. `[P1][FR-5][NFR-3]` RRULE expansion engine on top of the time-zone layer.
  2. `[P1][NFR-3]` Grow the golden-file suite from 15 cases to 200+, adding `recurrence-cases.json`.
  3. `[P4 prep]` Synthetic fixtures: 200-student school, 6-coach club, for benchmarking.

---

## Open decisions needing all three

- **Assign Dev A / Dev B / Dev C by name**, then replace the `@dev-a`/`@dev-b`/`@dev-c` placeholders in `.github/CODEOWNERS` and enable branch protection.
- **Ratify ADR-001 and ADR-002** by approving them — written, but explicitly not owned yet.
- **Ratify ADR-004** (`apps/web` is the Expo Router web target, not a second app). Dev A proposed it
  while scaffolding; it commits the whole team to one component tree for mobile and web.
- Find one real school / club / team as the P4 validation partner (do this in week one).
- Record the part-time effort multiplier against the SSD's ~23 focused weeks.
- P1: keep the hand-rolled `Intl`-based time layer, or adopt Temporal / Luxon before the RRULE engine is built on top of it.

## Contract changes since last phase boundary

- **2026-08-18 — `solver.schema.json` v1.0.0 created.** First version; nothing to diff against.
  Constraint types are **closed enums**, so an unrecognised constraint is a schema error rather
  than a silently dropped rule. Validated from both TypeScript (ajv) and Python (jsonschema)
  against shared fixtures — that parity is the drift alarm.
- **2026-08-18 — `openapi.yaml` v0.1.0 created.** `/health`, `/v1/calendars`, `/v1/events`,
  `/v1/schedule-jobs/validate` only.
- **2026-08-18 — `packages/db/migrations/0001_init.sql` created.** Tier-0 calendar core only
  (`app_user`, `account_connection`, `calendar`, `event`, `event_exception`, `participant`).
  Named `app_user` because `user` is reserved in Postgres — a naming detail, not a model change.
- **2026-09-01 — `packages/db/migrations/0002_rls_policies.sql` drafted, NOT yet merged.**
  Enables RLS + ownership/self-access policies for all six 0001 tables (SSD §12.2), additive-only.
  Needs sign-off from **all three developers** (CLAUDE.md §2) — on branch
  `b/p1-schema-rls-policies`, open for review from Dev A and Dev C.

## Known problems / debt

- **The client fixture duplicates the `@kairos/db` seed by hand.**
  `apps/mobile/src/fixtures/calendar.ts` copies five events value-for-value from
  `packages/db/src/seed.ts` because `@kairos/db` imports `node:fs` and Metro cannot bundle it.
  Nothing detects drift. **Needs an issue against Dev B: expose a browser-safe `@kairos/db/seed`
  subpath.**
- **`packages/ui` has no component tests.** The 12 tests cover `buildMonthGrid`, which is pure
  logic; `Button`, `Text` and `MonthView` are unverified beyond typecheck and the web export.
- **The web export is not in CI.** It is currently run by hand (`npx expo export --platform web`),
  so a change that breaks web bundling would pass `pnpm verify`.
- **Dark mode is not in the tokens.** `colour` is a single light palette. P2 adds the second
  palette behind the same token names (SSD §10) — no new names, or every component changes twice.
- **Only the first instance of the recurring seed event is shown.** The client will not hand-roll
  RRULE expansion; it renders one instance until Dev C's `packages/core` engine lands.
- **The `packages/db` RLS migration still needs Dev C's sign-off.** `0002_rls_policies.sql` is a
  frozen surface (CLAUDE.md §2); Dev A has now seen it, Dev C has not.
- **GitHub is configured in files but not applied**: labels, milestones and branch protection
  still need `gh label create` / `gh api` runs, and real handles in CODEOWNERS.
- **The solver stub enforces only 3 of 5 hard constraints.** `resource_capacity` and
  `opening_hours` are refused at `/validate` with `unknown_constraint` rather than silently
  ignored — correct behaviour, but it means the stub happily schedules an exam at midnight.
  P4 replaces the greedy placer with CP-SAT.
- **No OpenAPI breaking-change diff in CI yet** (SSD §8.4 asks for one). Dev B, P1.
- **Client types are not generated from `openapi.yaml`.** Hand-written types in
  `packages/contracts/src/types.ts` are kept honest by a drift test, not by codegen.
- SSD §8.3 "Section 9" → "Section 10" typo: **fixed** in this PR.
- `Kairos-SSD.docx` at the repo root: **resolved** — gitignored, not in the tree.
- **No `.gitattributes`.** Windows checkouts (`core.autocrlf=true`, the Git default) get CRLF
  everywhere, so `pnpm format:check` fails repo-wide against Prettier's LF default. Reproduces on
  a clean clone, not caused by this session. Fix: repo-root `.gitattributes` (`* text=auto
eol=lf`). Flagged for Dev B, not applied here to keep this branch to one issue (CLAUDE.md §7).
- **`0002_rls_policies.sql` needs Supabase, not vanilla Postgres** — policies call `auth.uid()`,
  which `infra/docker-compose.yml`'s plain `postgres:16-alpine` doesn't have. Verified via the
  string-based hygiene tests instead (`pnpm --filter @kairos/db test`, 22/22 green). The hosted
  Supabase project now exists (`izeepfiekmtttktvrqvp.supabase.co`) — 0002 has not yet been applied
  to it; still needs an actual `psql`/migration run against the real project, not just the string
  checks.
- **Credential hygiene reminder:** the `kairos.kalendar.app@gmail.com` password was pasted into an
  AI chat session during Google OAuth setup — rotate it. The Google OAuth client secret and the
  Apple `.p8` key (once created) must never be committed; they belong in Supabase's dashboard and
  local `.env` files only.

---

## How to run everything

```
pnpm install && pnpm solver:setup   # one-off; the solver needs a Python 3.11+ venv
pnpm dev                            # api :3001 + solver :8000, seeded
pnpm verify                         # format + lint + typecheck + test (what CI runs)
pnpm --filter @kairos/core test     # time-zone golden files (NFR-3) + coverage gate
```

---

# Reference — Per-Dev Roadmaps

> This section mirrors SSD §7 (stream ownership) and §10 (phased roadmap), split by developer,
> so each dev sees their whole arc in one place. It is **reference** (changes only at phase
> boundaries); the **state** above the line is what gets pruned every session. Keep the _state_
> portion tight; this reference can be longer. Phase durations are focused-work estimates.

## Ownership at a glance (SSD §7.2)

|                   | **Dev A — Client & Experience**                          | **Dev B — Platform & Data**                                                    | **Dev C — Scheduling Intelligence**                      |
| ----------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| **Owns**          | `apps/mobile`, `apps/web`, `packages/ui`, native modules | `services/api`, `services/integrations`, `packages/db`, `infra`, auth, billing | `services/solver`, `packages/core`, `packages/contracts` |
| **Skills**        | TypeScript, React Native, UI craft, some Swift/Kotlin    | TypeScript, SQL, OAuth, infrastructure                                         | TypeScript + Python, algorithms, optimisation            |
| **Never touches** | DB migrations, solver internals                          | View components, solver internals                                              | UI components, infrastructure                            |

**Split by architectural seam, not by feature.** Each dev owns directories nobody else edits.
`packages/core` is written by Dev C but consumed by all — others open issues against it, never edit it.
Migrations are Dev B's alone. Nobody but Dev A creates a `Button`.

---

### Dev A — Client & Experience → roadmap

- **P0** With B & C: scaffold, GitHub config, ADRs, competitor research.
- **P1** Navigation shell, design tokens, `packages/ui` core components, static month view on fixture data. **The design system lands here, before anyone else needs components.**
- **P2 (critical)** All views (FR-4: day/3-day/week/month/agenda/year + full-density month), event editor, search (FR-7), reminders (FR-6), settings (FR-15), offline states, dark mode.
- **P3** Multi-account UI, per-calendar colour & visibility (FR-13), sync status / error surfaces, conflict banners.
- **P4** Schedule Job creation wizard, constraint editor, solution comparison view, publishing flow.
- **P5** Account-free availability grid (D-2, mobile-web-first, sub-60s, no login); schedule overlay UI (D-3).
- **P6** Paywall & upgrade flows, onboarding, widgets + iOS Live Activity (FR-11), full accessibility pass (NFR-6).
- **P7** Beta fixes only; store listings, screenshots, privacy manifests.

**Build against mocks (MSW):** exercise the awkward cases from day one — 40-event days, events crossing DST, all-day events in the wrong time zone, a failed sync.

---

### Dev B — Platform & Data → roadmap

- **P0** With A & C: scaffold, GitHub config, ADRs; own CI/CD, branch protection, CODEOWNERS.
- **P1** Supabase project, full schema migration, RLS policies, auth (magic link, Apple, Google), API skeleton generated from OpenAPI.
- **P2 (critical)** Local event CRUD through sync, PowerSync configured, WatermelonDB schema, ICS import/export (FR-10).
- **P3 (lead)** Google Calendar two-way sync, Microsoft Graph, CalDAV; incremental sync tokens; invitation send/receive via iTIP (FR-8).
- **P4** Job queue (pgmq / Graphile Worker), solver orchestration, groups/memberships/resources API, roster bulk CSV import.
- **P5** Public link pages, published ICS feeds with versioning (D-3), notification service, invitation emails.
- **P6** RevenueCat + Stripe, entitlement service (server-side, cached on client — never gate in client code alone), org admin console, conversion-funnel analytics.
- **P7** Load testing, error-budget review, runbooks, on-call rotation.

**Migrations are additive-only within a phase**; destructive changes batch to a phase boundary. Provider data is _mirrored, not owned_ — respect etag/sync_token; on conflict the provider wins and the user is told.

---

### Dev C — Scheduling Intelligence → roadmap

- **P0** With A & B: scaffold; **author `packages/contracts/solver.schema.json`** (SSD §6.5) so you can benchmark against synthetic fixtures while A & B build around you.
- **P1** `packages/core` v0 — RRULE expansion engine + time-zone/DST layer, with the **200-case golden-file suite passing** (NFR-3). Times are UTC instants + IANA tz, never naive local.
- **P2 (critical)** Conflict detection, free/busy computation, first natural-language parser (FR-12, deterministic first).
- **P3** Cross-provider deduplication + event-identity rules that stop one meeting appearing three times.
- **P4 (lead)** OR-Tools CP-SAT model: hard + soft constraints, objective functions (`compact` / `max_attendance` / `balanced`), multiple ranked solutions, the **explanation object**, benchmark harness against synthetic fixtures (200-student school, 6-coach club).
- **P5** Availability aggregation, max-attendance objective, D-4 true free time, D-5 conflict radar.
- **P6** Solver performance tuning, priority queue for paid tiers, NL-parser hardening.
- **P7** Beta fixes only.

**`packages/core` has the strictest tests in the repo (90%+, NFR-8) — write the test first.** Pin every solver release with `solver_version` so regenerating an old job reproduces the old result. Anything the solver can't express must fail loudly at `/validate`, never silently.

---

## Phase gates & sequencing (SSD §10.1)

- **P2 gates everything.** Exit is _dogfooding_ (the whole team uses Kairos as their only calendar for a week) + NFR-1/NFR-2 met on a mid-range Android — **not** issue closure. A beautiful solver on a mediocre calendar is a product nobody keeps. **Do not start P3 until this holds.**
- **P3 ↔ P4** may overlap ~1 week if Dev C is ahead — only if the P0 solver contract hasn't changed.
- **P5** depends on P4 (job model) and P3 (real availability data).
- **P4 exit:** synthetic 200-student exam fixture solves conflict-free within NFR-4 timing, judged usable by a real coordinator. Run it past a real school/club before closing.
- Total ≈ 23 focused weeks. Multiply by an honest part-time factor and record it above.

## Definitions of done that never move

- **NFR-1** Cold start → usable month view < 2s on a Pixel 6a; 60fps scroll; >100ms interactions show optimistic UI.
- **NFR-2** Every read/write works offline; writes queue and reconcile on reconnect.
- **NFR-3** RFC 5545 correctness — 200+ golden-file recurrence/DST cases green in CI.
- **NFR-4** 60 events / 200 participants → first feasible < 10s, optimised < 60s, async with progress.
- **NFR-8** Domain logic is pure, platform-independent, 90%+ covered.

## Must never be paywalled (SSD §9.3)

Responding to an availability link · subscribing to a published schedule · data export · basic reliability (no ads, ever). These are the network effect — gating them kills adoption.
