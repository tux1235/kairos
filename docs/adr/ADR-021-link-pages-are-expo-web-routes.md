# ADR-021 — Public link pages are routes in the Expo web target

- **Status:** Accepted — Dev A and Dev B agreed on 2026-10-03 (relayed by the owner)
- **Date:** 2026-10-03
- **Deciders:** Dev A, Dev B
- **Related:** SSD §6.2, §8.1, §10 (P5), D-2, D-3, NFR-1, ADR-001, ADR-004, ADR-017, issues #461,
  #457, #468

## Context

SSD §6.2 and ADR-001 put the public link pages in Next.js ("real HTML where SEO and cold-load
matter"), and SSD §10 gives "public link pages" to Dev B. ADR-004 then made the web the Expo
Router target and said D-2's grid stays there unless "measurement shows the RN-Web bundle misses
its sub-60-second budget on a cold mobile connection". CLAUDE.md §1 says nobody but Dev A builds
UI components. Before #468 starts, the team needs to know where the pages run and who builds what.

**The measurement** (2026-10-03, `main` at `7a2990a`). `expo export --platform web`, served with
gzip. Headless Chrome on an i5-12450H laptop, emulating a phone: 412×915 viewport, 4× CPU
slowdown, an empty cache per run, and Chrome DevTools' 3G presets (Fast 3G: 1.44 Mb/s, 562 ms
latency; Slow 3G: 0.4 Mb/s, 2 s latency). The clock starts at navigation and stops when the page's
own control is in the DOM. Neither page's static HTML contains that control, so it stops once the
page is drawn by script. These are medians of 3 runs:

| Page                                                | Over the wire | Fast 3G | Slow 3G |
| --------------------------------------------------- | ------------- | ------- | ------- |
| Expo web target today (`/settings/system`)          | 465 KB        | 4.7 s   | 14.1 s  |
| React 19 alone drawing a tap grid (the React floor) | 70 KB         | 1.8 s   | 5.6 s   |

The Expo bundle is a single 1.75 MB entry. Its composition, from the source map: `expo-router`
25%, `react-native-web` 16%, `react-dom` 10%, Supabase 13%, `@kairos/ui` 9%, the app's own code
6.5%, and smaller packages for the rest. The first three are the framework, and no route can drop
them.

## Decision

**The account-free pages (D-2's availability grid first) are routes in the Expo Router web target
in `apps/mobile`, not a Next.js app.** `apps/site` stays reserved for marketing and is not created
for this.

The split:

- **Dev A:** the routes and every component on them. Hosting the static export as a new Railway
  service (ADR-017), including the rewrite that serves a token route's HTML for any token. Adding
  that origin to `KAIROS_WEB_ORIGINS`. A generic link preview (Open Graph title and image).
- **Dev B:** the public API behind the pages: looking up a link's token, taking and changing a
  response (#457), rate limiting, expiry, and building link URLs from a configured web base URL.
  The path is agreed on #457.

## Why

1. **It meets D-2's budget.** The slowest case measured, Slow 3G, leaves about 46 s of the 60 to
   answer. ADR-004 moves the page out only if it misses that budget.
2. **Next.js would not get the floor.** A Next.js page built on `packages/ui` still ships
   `react-native-web` and `react-dom`, the bulk of the cost. One that doesn't is a second set of
   components that `DESIGN.md` and the Impeccable work would have to keep in step.
3. **SEO doesn't apply.** A link page exists only behind an unguessable token and must not be
   indexed. Of SSD §6.2's two reasons, only cold load is left, and that is measured above.
4. **One app, one deploy.** No second framework, build or service.

## Trade-offs accepted

- **A respondent waits 2.6× longer than the React floor:** about 3 s more on Fast 3G and 8.5 s
  more on Slow 3G.
- **Link previews are generic.** A static export can't put the job's name in the preview without
  a server. That keeps the job's name away from link-unfurling services too.
- **The page loads the whole app's bundle**, Supabase included, and mounts the root layout's
  providers. #468 keeps it out of the tab shell and starts nothing for a respondent. Route groups
  or async routes could shed up to the non-framework ~45% later, if it is ever needed.
- **The figures come from emulation, not a phone.** #468's timed test, three people on a
  mid-range Android, is the real check.

## Revisit condition

- Anyone in #468's timed test takes over 60 s, and the load is a material part of it, or
- a link page needs per-link server rendering (a preview naming the job, or a crawlable page).

The first is answered by trimming the route's bundle first and moving it second. Either moves the
pages to `apps/site`, with Dev A still building their components.

## Consequences

- SSD §6.2, §8.1 and §10 (P5) carry amendment notes pointing here. Dev B's P5 "public link
  pages" becomes the public API behind them. ADR-001's web bullet and ADR-004's D-2 trade-off
  note the outcome.
- #468 and #457 name the split. The hosting service is part of #468: a link can't be answered
  on a phone until the export is served somewhere.
- The signed-in web app is served from the same export. It becomes reachable at the new origin
  too, still behind sign-in.
