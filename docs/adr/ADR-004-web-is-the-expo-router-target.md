# ADR-004 — `apps/web` is the Expo Router web target, not a second application

- **Status:** Accepted
- **Date:** 2026-09-01
- **Deciders:** Dev A (proposed) — B and C to ratify
- **Related:** SSD §6.2 (client stack), SSD §8.1 (repository layout), ADR-001, ADR-003

## Context

SSD §8.1 lists `apps/web/` as "RN-Web app [Dev A]", a sibling directory to `apps/mobile/`.
Read alone, that table suggests two applications. SSD §6.2 is more specific and says the web
app is the "Expo Router web target with react-native-web; Next.js only for marketing and public
link pages".

Scaffolding the P1 shell forced the question: does `apps/web` hold its own entry point, router
and component tree, or does it point at `apps/mobile`?

## Decision

**`apps/web` is a delegating workspace package with no sources of its own.** One Expo Router
tree in `apps/mobile/app/` serves iOS, Android and web. `apps/web` keeps its place in the
layout — so the SSD's directory table stays true and the web surface has an owner and a name —
but it holds a `package.json` and nothing else.

`apps/mobile/app.json` sets `web.bundler: "metro"` and `web.output: "static"`, so a single
`expo start` serves all three platforms and `expo export --platform web` statically renders
every route.

## Why

1. **SSD §6.2 already decided it.** Maximum code reuse is the stated reason for choosing React
   Native at all (ADR-001). A second component tree for web would spend that reuse immediately.
2. **One router, one set of routes.** Expo Router derives routes from the filesystem. Two app
   directories means two route tables that drift, and every screen written twice.
3. **The seam it protects is real.** `apps/site` (Next.js marketing and public link pages,
   SSD §8.1) is genuinely a separate application with different constraints — SEO, cold load,
   no login. That is where a second web codebase is justified. This is not.

## Trade-offs accepted

- **Web ships React Native's abstractions**, not hand-written HTML. Bundle size is larger than
  a purpose-built web app and the DOM is div-heavy. Acceptable for the signed-in application;
  explicitly _not_ acceptable for public pages, which is why `apps/site` stays separate.
- **`pnpm --filter @kairos/web dev` cannot start the web app on its own** — it has nothing to
  start. Its `dev` script prints where the web app is served instead of launching a second
  Metro bundler over the same project directory, which would race on `apps/mobile/.expo/` and
  double the memory for one app.
- **D-2's account-free availability grid (P5) is mobile-web-first.** If measurement shows the
  RN-Web bundle misses its sub-60-second budget on a cold mobile connection, that page moves to
  `apps/site`, not this package.
  _(Amended 2026-10-03, ADR-021: measured, it meets the budget, 14.1 s on emulated Slow 3G, so
  the link pages are routes here. `apps/site` stays for marketing.)_

## Revisit

Revisit if either holds:

- The web app's cold load on a mid-range mobile connection exceeds the NFR-1 budget once real
  data replaces fixtures, and profiling attributes it to react-native-web rather than to
  payload size.
- A web-only requirement lands that Expo Router cannot express — deep SSR, or a route that must
  be crawlable while signed in.

Either would move screens to `apps/site`. Neither would resurrect `apps/web` as a second app.

## Consequences

- `apps/web` never grows a `src/`. A PR adding sources there is a signal this ADR needs
  revisiting, not a routine change.
- The P0 exit criterion's "web app running" is satisfied by the single `expo start`, which is
  what ADR-003 was waiting for.
