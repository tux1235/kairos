# CLAUDE.md — Kairos AI Assistant Working Agreement

How an AI assistant (and any developer) works in this repository. This is the root
working agreement referenced by SSD §11.3. Merge with the user's own global guidelines.

**Kairos** is a cross-platform calendar (React Native + Expo, TypeScript monorepo) with a
constraint-solving scheduling engine (Python + OR-Tools). Built by a three-developer team —
**Dev A** (Client), **Dev B** (Platform), **Dev C** (Scheduling) — split by architectural
seam, not by feature. The full spec is `docs/SSD.md`; the live state is `PROJECT.md`.

---

## 0. The PROJECT.md contract — do this every time (non-negotiable)

**Before every session — fetch and read state first:**

```
git fetch origin && git pull --ff-only
```

Then read, in order: **`PROJECT.md`** → the relevant section of **`docs/SSD.md`** → the issue being worked on.
**Do not begin coding before confirming the current phase and your stream boundary.**

**After any work — commit and push, updating state in the same PR:**

```
# ... your code changes ...
# update PROJECT.md: phase, per-stream status, next issues, new debt
git add -A && git commit -m "<conventional message>"
git push
```

A session that changes code but **not** `PROJECT.md` is **incomplete**. `PROJECT.md` records
_state_, not history (git holds history); keep the state portion under ~150 lines and prune aggressively.
It must never contradict the SSD — if reality diverges, amend the SSD in the same PR and add an ADR.

---

## 1. Stay inside one stream per session

Each session picks one stream (A / B / C) and touches only that stream's directories (SSD §7.2):

- **Dev A — Client:** `apps/mobile`, `apps/web`, `packages/ui`, native modules, and Railway —
  the hosted services, their variables and deploys, each service's Railway settings (ADR-017).
- **Dev B — Platform:** `services/api`, `services/integrations`, `packages/db`, `infra` (except
  Railway), auth, billing.
- **Dev C — Scheduling:** `services/solver`, `packages/core`, `packages/contracts`.

If a change needs another stream's directories, **stop and open an issue** — do not cross the seam.
`packages/core` is Dev C's; others open issues against it rather than editing it. Nobody but Dev A creates UI components. Migrations are Dev B's alone.

## 2. Contracts are frozen mid-phase

`packages/contracts` (OpenAPI + `solver.schema.json`) and `packages/db/migrations` require
human sign-off from **all three developers**. **Never change them unprompted.** Client types
and solver I/O are generated from these — a silent change breaks builds downstream. Migrations
are additive-only within a phase; destructive changes batch to a phase boundary.

## 3. Write the test first for anything in `packages/core`

`packages/core` (recurrence, time-zone/DST maths, conflict detection, availability algebra) is
the correctness foundation for the whole product: pure TypeScript, zero I/O, **90%+ coverage
(NFR-8)**, 200+ RFC 5545 golden-file cases green in CI (NFR-3). Test first, always. Times are
stored as UTC instants + IANA time-zone id — **never naive local time** (the #1 calendar bug).

## 4. Never invent scope

If something seems missing from the spec, **say so — do not build it.** The deferred list
(SSD §5.3) and the out-of-scope list (SSD §3.3) exist to be pointed at. Anything not in the
current phase and not in the SSD goes to the backlog with a `phase:P8+` label. Requirements are
tagged FR-x / NFR-x / D-x; reference these tags in issues and commits so spec and board stay linked.

## 5. Design requirements go through the Impeccable skill

**Any work that decides how something looks — visual design, layout, spacing, type, colour,
tokens, component appearance, dark mode — is done with the Impeccable skill, not from memory
and not by eye.** This covers all of Dev A's design-system work in `packages/ui` and every view
in `apps/mobile`; it does not cover pure view _logic_ (grid bucketing, event geometry, overlap
resolution), which is ordinary TypeScript with ordinary tests.

**Status: installed.** `impeccable@impeccable` v4.1.2 (Apache 2.0, `github.com/pbakaus/impeccable`),
user scope, enabled. Invoke it as `/impeccable <command>` — `shape`, `audit`, `critique`,
`typeset`, `colorize`, `layout`, `polish`, `distill`, `harden`, `document`, `live` and more.
Kairos is an **Operate** surface (the visitor completes a task): scanability, consistency and
native expectations outrank expression; brand lives in precise details.

If it is ever missing again, an assistant must **not** substitute another design skill or
improvise the design — split the work, ship the logic layer with its tests, and leave the visual
layer as a named next step. Do not guess a look and call it done.

Two repo-specific notes:

- `/impeccable init` writes **`PRODUCT.md`** and offers `DESIGN.md`. `PRODUCT.md` is **not**
  `PROJECT.md` — one letter apart, and only `PROJECT.md` is the state file this working
  agreement is built on (§0). Do not let one overwrite or absorb the other.
- `DESIGN.md` records the visual world. When it and `packages/ui/src/tokens.ts` disagree, the
  tokens are the build and `DESIGN.md` is the intent — fix them together in the same PR, the
  way §0 requires of the SSD.

---

## 6. Think before coding

- State assumptions explicitly; if uncertain, ask. If multiple interpretations exist, present them — don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop, name what's confusing, ask.

## 7. Simplicity first

Minimum code that solves the problem — nothing speculative. No features beyond what was asked,
no abstractions for single-use code, no unrequested "flexibility," no error handling for
impossible scenarios. We deliberately avoid CRDTs and hand-built sync protocols (SSD §6.6) —
match that bias. If a senior engineer would call it overcomplicated, simplify.

## 8. Surgical changes

Touch only what the task requires; every changed line should trace to the request. Don't
"improve" adjacent code, don't refactor what isn't broken, match existing style. Remove only the
imports/variables your own changes orphaned; mention pre-existing dead code, don't delete it.

## 9. Goal-driven execution

Turn tasks into verifiable goals with explicit success criteria, then loop until met:

- "Add validation" → write tests for invalid inputs, then make them pass.
- "Fix the bug" → write a test that reproduces it, then make it pass.
- Phase work is done when the **phase exit criterion** (SSD §10) is demonstrably met — not when issues happen to be closed.

---

## Session boundaries — start & end (SSD §11.3)

**Start:** `git fetch && pull` → read `PROJECT.md` → read the relevant SSD section → read the issue.
Confirm current phase and stream boundary **before** coding.

**End:** update `PROJECT.md` (phase, per-stream status, next-3 issues, new debt), then summarise
**what changed, what is unfinished, and what the next person should pick up first.** Commit and
push in the same PR as the work.

## Conventions enforced from commit one (SSD §8)

- **Branches:** `<initials>/<phase>-<issue>-<slug>` (e.g. `ab/p2-114-month-view-density`); live ≤ 2 days; longer work goes behind a feature flag.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`). **Squash merge only** — one issue, one commit on main.
- **PRs:** reference the issue, state the stream, pass CI. One review normally; `packages/contracts` + `packages/db` need all three.
- **Issues:** title as `[P3][FR-12] …`; not `Ready` without acceptance criteria, the contract it touches, and how to verify manually. WIP limit: 2 in-progress per dev.
