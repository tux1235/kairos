# ADR-001 — React Native with Expo for the client

- **Status:** Accepted
- **Date:** 2026-08-18
- **Deciders:** Dev A, Dev B, Dev C
- **Supersedes / superseded by:** —
- **Related:** SSD §6.1, §6.2, ADR-003

> **Sign-off required.** SSD §12.5 asks the team to write this ADR _together_ so the decision
> is genuinely owned rather than inherited from the spec. This document records the reasoning
> as the SSD states it; it is not ratified until all three developers have approved the PR that
> introduces it. If anyone disagrees, that disagreement belongs in this file, not in a thread.

## Context

The client framework choice determines how three people can work in parallel, so it is decided
first and explicitly. The 2026 landscape is genuinely split. Flutter holds roughly 46% of the
cross-platform market against React Native's ~35%, leads on rendering performance, and covers
more platforms from one codebase. React Native has a far larger developer pool — around six
times more US job postings despite the smaller share — and the whole JavaScript/TypeScript
ecosystem behind it.

This is not a general claim that one framework is better. It is a decision about what a
three-person, part-time team can sustain.

## Decision

**React Native with Expo, plus react-native-web for the web client, in a TypeScript monorepo.**

- Mobile: React Native + Expo (New Architecture / Fabric), Expo Router.
- Web: the Expo Router web target via react-native-web. Next.js is used only for marketing and
  the public link pages, where SEO and cold-load matter. _(Amended 2026-10-03, ADR-021: the link
  pages are Expo web routes too; Next.js is for marketing only.)_
- Everything shares `packages/core`, pure TypeScript with zero I/O.

## Why

1. **One language across the whole system.** TypeScript on mobile, on web and in the API means
   all three developers can review each other's pull requests and cover for each other. With
   three people, one sick developer must not be able to stall a stream. For an app that is
   mostly grids, lists and text, this outweighs Flutter's rendering advantage.
2. **Shared domain logic is the core architectural asset.** Recurrence expansion, conflict
   detection and availability maths are written once and consumed identically by mobile, web
   and the API. That is only possible if client and server speak the same language.
3. **Real DOM on web.** Flutter's web output is a canvas: heavier initial load, weaker text
   selection, SEO and accessibility. Our adoption strategy depends on link-based, no-install
   participation (D-2), so the web experience must be fast on a bad connection and indexable.
4. **Expo removes native build maintenance.** EAS Build and over-the-air updates mean no
   dedicated mobile-infrastructure owner — a role three people cannot spare.

## Trade-offs accepted

- Heavily animated, pixel-identical custom UI is harder than in Flutter.
- Widgets and iOS Live Activities require Swift and Kotlin regardless of framework. That native
  surface work is assigned explicitly to Dev A (SSD §7.2) and scheduled in P6.
- We inherit the JavaScript dependency surface, including its supply-chain risk.

## Revisit condition

**If, by the end of P2, month-view scroll cannot hit 60fps on a mid-range Android device
(reference: Pixel 6a) after optimisation, reopen this ADR.** That is a measurement, not an
opinion, and NFR-1 is the threshold. Reopening late is expensive, so the measurement is taken
during P2 rather than at its exit.

## Consequences

- `packages/core` must stay free of platform APIs so it runs on device, in a browser and in
  Node (NFR-8). The build config for `@kairos/core` sets `types: []` to enforce this — it cannot
  reach for Node built-ins even accidentally.
- The web client cannot be trivially swapped for a different framework later; the shared
  component layer in `packages/ui` is the seam that would have to be rewritten.
