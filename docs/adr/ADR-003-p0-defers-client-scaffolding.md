# ADR-003 — P0 ships the workspace and the services; the client apps are scaffolded in P1

- **Status:** Accepted — **closed 2026-09-01**, revisit condition met (see below)
- **Date:** 2026-08-18
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §10 (P0 exit criterion), ADR-001

## Context

The SSD's P0 exit criterion reads:

> a developer can clone the repo, run **one** command, and get the mobile app, web app, API and
> solver stub all running locally with seeded data.

P0 as built delivers the monorepo, the three contracts, the initial migration, `packages/core`
with its golden-file harness, a runnable API and a runnable solver stub — but `apps/mobile` and
`apps/web` are placeholder workspace packages, not Expo applications. `PROJECT.md` must never
contradict the SSD, so the divergence is recorded here rather than glossed over.

## Decision

**`expo init` is deferred to Dev A's first P1 issue.** P0 closes with the client apps present in
the workspace as typed placeholder packages that build, lint and consume `@kairos/core`.

## Why

1. **P1 already owns the shell.** The SSD assigns Dev A "navigation shell, design tokens,
   `packages/ui` core components, a static month view on fixture data" in P1. Scaffolding Expo
   in P0 only to restructure it in P1 is work done twice.
2. **P0's real purpose is the seams, not the surfaces.** The value of the phase is that the
   contract, the workspace graph, CI and the two services provably fit together. That is
   demonstrable now, and it is what unblocks all three streams.
3. **An Expo scaffold is a large, opinionated commitment** (routing layout, native directories,
   EAS config) that deserves to be made by its owner while building the shell, not by whoever
   ran the P0 session.

## What this costs

The P0 exit criterion is **not fully met**: `pnpm dev` starts the API and the solver, and prints
an explicit notice for each client app pointing at this ADR. Nobody should record P0 as closed
on the SSD's own terms until the P1 shell lands.

This is a real gap, not a redefinition. It is tracked as the top item on Dev A's next-3 list.

## Alternatives considered

- **Scaffold Expo in P0 anyway.** Rejected: ~1GB of native tooling and a structure P1 rewrites.
- **Redefine the P0 exit criterion in the SSD.** Rejected: the criterion is a good one. The
  honest position is that P0 is partially met, not that the bar was wrong.

## Revisit

Closed automatically when the P1 shell lands and `pnpm dev` brings up all four surfaces. At that
point this ADR becomes history and the P0 exit criterion is satisfied as written.

**Closed 2026-09-01.** The P1 shell landed: `apps/mobile` is an Expo Router app whose web target
serves `apps/web` (ADR-004), and `pnpm dev` brings up mobile, web, API and solver against seeded
data. The P0 exit criterion is now met as written. This ADR is history.
