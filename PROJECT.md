# Kairos — Project State

> **This file is the state; `docs/SSD.md` (the SSD) is the plan.**
> Read this first — top to bottom — at the start of every session. It exists so that
> a developer returning after a week, or an AI assistant with no memory, can reconstruct
> exactly where things stand in under two minutes.
>
> **Session ritual (SSD §11.4):**
> 1. `git fetch origin && git pull --ff-only` — then read this file.
> 2. Pick the top issue from your own stream's *Next 3* list below.
> 3. Tell your assistant: *"Read PROJECT.md and docs/SSD.md §7. I am Dev X. Continue with issue #NNN."*
> 4. Work **one** issue. Open the PR. **Update this file in the same PR.**
> 5. Blocked > half a day? Apply the escalation rule (SSD §7.5): open a `blocked` issue, tag the owner, switch tasks.
>
> **Golden rule:** commit + push this file after any work; fetch it before any session.
> A session that changes code but not `PROJECT.md` is incomplete.

Last updated: 2026-08-05 by (setup — no dev assigned yet) — SSD committed to `docs/SSD.md`

---

## Current phase

**P0 — Foundations.** Started: —. Target exit: —.

**Status: NOT STARTED.** The repository holds only `README.md`, this file, `CLAUDE.md` and
`docs/SSD.md`. The monorepo scaffold does not exist yet. No code is built.

**Exit criterion (P0):** a developer can clone the repo, run **one** command, and get the
mobile app, web app, API and solver stub all running locally with seeded data.

### What P0 requires (all three devs, together, one shared session)
- [ ] Monorepo scaffolded: pnpm workspaces + Turborepo; lint, format, typecheck; CI green on an empty build.
- [ ] Directory layout per SSD §8.1 (`apps/`, `packages/`, `services/`, `infra/`, `docs/`).
- [ ] GitHub configured: labels (`stream:*`, `phase:P0–P7`, `type:*`, `blocked`, `good-first-session`), milestones P0–P7, issue templates, CODEOWNERS, branch protection (1 review; `packages/contracts` + `packages/db` need all three).
- [x] `PROJECT.md` and `CLAUDE.md` created (this file + the working agreement at root).
- [ ] The three contracts drafted: `packages/contracts/openapi.yaml` skeleton, `packages/contracts/solver.schema.json`, initial `packages/db/migrations`.
- [ ] `docs/adr/ADR-001` (React Native + Expo) and `docs/adr/ADR-002` (PowerSync sync strategy) written with the whole team present.
- [x] `docs/SSD.md` — spec committed to the repo (converted from `Kairos-SSD.docx`, v1.0, full text).
- [ ] Each dev installs 3 competitor apps, uses them a week, files 1 "worth stealing" issue.

---

## Where each stream stands

| Stream       | Owner  | Status      | Now working on | Blocked by |
|--------------|--------|-------------|----------------|------------|
| Client       | Dev A  | not started | P0 scaffold    | —          |
| Platform     | Dev B  | not started | P0 scaffold    | —          |
| Scheduling   | Dev C  | not started | P0 scaffold    | —          |

> Names not yet assigned. **Immediate action (SSD §12.5): assign A/B/C by name and record here.**

---

## Next 3 issues per stream  (ordered — start at the top)

_No issues created yet. First action is P0: create the board and the P0 checklist above as issues._

- **Client (Dev A):** —, —, —
- **Platform (Dev B):** —, —, —
- **Scheduling (Dev C):** —, —, —

---

## Open decisions needing all three

- Assign Dev A / Dev B / Dev C by name.
- Confirm ADR-001 (React Native + Expo) and ADR-002 (PowerSync) — own them, don't just inherit them from the SSD.
- Find one real school / club / team as the P4 validation partner (do this in week one).
- Record the part-time effort multiplier against the SSD's ~23 focused weeks.

## Contract changes since last phase boundary

- _None yet._ (Contracts live in `packages/contracts` + `packages/db/migrations`; changing them mid-phase needs all-three sign-off.)

## Known problems / debt

- SSD §8.3 (issues table, "Milestones" row) says exit criteria are in "Section 9"; they are
  in **§10**. Carried over verbatim from the `.docx` — fix in the next SSD amendment PR.
- `Kairos-SSD.docx` still sits at the repo root; it is not in the §8.1 layout. Decide whether
  to delete it (markdown is now authoritative) or move it under `docs/`.

---

## How to run everything

_Not runnable yet — scaffold is P0. Target commands once P0 lands:_

```
pnpm install && pnpm dev        # all apps + api + solver, seeded
pnpm test --filter core         # recurrence golden files (NFR-3)
pnpm bench:solver               # nightly solver benchmark, locally
```

---
---

# Reference — Per-Dev Roadmaps

> This section mirrors SSD §7 (stream ownership) and §10 (phased roadmap), split by developer,
> so each dev sees their whole arc in one place. It is **reference** (changes only at phase
> boundaries); the **state** above the line is what gets pruned every session. Keep the *state*
> portion tight; this reference can be longer. Phase durations are focused-work estimates.

## Ownership at a glance (SSD §7.2)

| | **Dev A — Client & Experience** | **Dev B — Platform & Data** | **Dev C — Scheduling Intelligence** |
|---|---|---|---|
| **Owns** | `apps/mobile`, `apps/web`, `packages/ui`, native modules | `services/api`, `services/integrations`, `packages/db`, `infra`, auth, billing | `services/solver`, `packages/core`, `packages/contracts` |
| **Skills** | TypeScript, React Native, UI craft, some Swift/Kotlin | TypeScript, SQL, OAuth, infrastructure | TypeScript + Python, algorithms, optimisation |
| **Never touches** | DB migrations, solver internals | View components, solver internals | UI components, infrastructure |

**Split by architectural seam, not by feature.** Each dev owns directories nobody else edits.
`packages/core` is written by Dev C but consumed by all — others open issues against it, never edit it.
Migrations are Dev B's alone. Nobody but Dev A creates a `Button`.

---

### Dev A — Client & Experience  →  roadmap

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

### Dev B — Platform & Data  →  roadmap

- **P0** With A & C: scaffold, GitHub config, ADRs; own CI/CD, branch protection, CODEOWNERS.
- **P1** Supabase project, full schema migration, RLS policies, auth (magic link, Apple, Google), API skeleton generated from OpenAPI.
- **P2 (critical)** Local event CRUD through sync, PowerSync configured, WatermelonDB schema, ICS import/export (FR-10).
- **P3 (lead)** Google Calendar two-way sync, Microsoft Graph, CalDAV; incremental sync tokens; invitation send/receive via iTIP (FR-8).
- **P4** Job queue (pgmq / Graphile Worker), solver orchestration, groups/memberships/resources API, roster bulk CSV import.
- **P5** Public link pages, published ICS feeds with versioning (D-3), notification service, invitation emails.
- **P6** RevenueCat + Stripe, entitlement service (server-side, cached on client — never gate in client code alone), org admin console, conversion-funnel analytics.
- **P7** Load testing, error-budget review, runbooks, on-call rotation.

**Migrations are additive-only within a phase**; destructive changes batch to a phase boundary. Provider data is *mirrored, not owned* — respect etag/sync_token; on conflict the provider wins and the user is told.

---

### Dev C — Scheduling Intelligence  →  roadmap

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

- **P2 gates everything.** Exit is *dogfooding* (the whole team uses Kairos as their only calendar for a week) + NFR-1/NFR-2 met on a mid-range Android — **not** issue closure. A beautiful solver on a mediocre calendar is a product nobody keeps. **Do not start P3 until this holds.**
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
