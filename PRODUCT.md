# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

**Maya — the individual (primary).** Student or professional, phone-first, 2–4 calendar accounts
she wants merged into one clean view. Success: she opens Kairos instead of the stock calendar, and
adds an event by typing one sentence. She is the adoption path — the personal calendar is the
distribution mechanism (SSD §2.2), so daily-use quality is what the whole product rests on.

**Tomas — the coordinator.** Deputy head at a 300-pupil school, or a club secretary. Owns the exam
week or the term rota. Not technical, and not a registrar with institutional software. Success:
imports the roster, presses Generate, gets a conflict-free timetable in minutes instead of a
weekend. He is the revenue path.

**Priya — the participant.** A student, coach or member who receives the schedule and must register
constraints ("I cannot do Tuesday mornings"). Success: answers a link on her phone in under 60
seconds, with **no account and no install**, and later sees the result in the calendar app she
already uses.

**Sam — the small team lead.** Runs a 5–15 person distributed team across time zones. Success:
finds a recurring meeting slot that works for everyone without a Doodle thread.

## Product Purpose

Kairos is a personal calendar that can also solve schedules. It is meant to be as fast and pleasant
as a modern personal calendar for daily use, and it contains a constraint-solving engine that turns
many individual availability patterns into one workable group schedule — exam weeks, rotas,
tournaments, rehearsals, lesson timetables.

It exists because the category has a gap in the middle. Personal calendars (Google, Apple,
Fantastical, Notion Calendar) display time you have already committed to but cannot generate a
schedule. Institutional timetabling systems (UniTime, aSc TimeTables, Coursedog) can, but assume a
university with dedicated registrar staff, real budget and a desktop-era learning curve. Between
them sit people whose scheduling problem is genuinely computational and who currently solve it with
a spreadsheet, a WhatsApp thread and several evenings: a department head arranging exams around 40
students with overlapping subject choices, a martial-arts club fitting 6 coaches into 4 mat spaces,
a ward doing shift swaps, a society booking a room around 18 different lecture timetables.

Success for v1.0 (SSD §12.4) is measured on both halves: people keep using it as their daily
calendar, and coordinators complete a real schedule job end to end.

## Positioning

**The personal calendar is the distribution mechanism; the scheduling engine is the revenue
mechanism.** Individuals adopt Kairos because it is a good calendar; organisations pay for it
because it removes a job that currently costs someone a weekend.

The mechanism a neighbouring product could not truthfully copy without rebuilding: a constraint
solver (OR-Tools CP-SAT — deterministic, not a language model) that runs on availability gathered
from people **outside any single organisation**, including people with no account, and publishes
the result as a subscribable ICS feed that lands in whatever calendar app they already use.
Google's "Find a Time" stops at the org boundary; Doodle collects availability but is single-event
and throwaway; the institutional solvers cannot be adopted by a 200-student school.

Every generated schedule carries an **explanation object** — which soft constraints were violated
and by how much, which participant was the binding constraint, and the single change that would
most improve the result. This is a deliberate answer to the widely reported complaint that AI
scheduling tools create more admin than they remove.

## Operating Context

- **Daily use is phone-first and glanceable**, in seconds, often one-handed and often offline
  (transit, corridors, a school with poor signal). This is the scene the calendar views are judged
  in, not a desk.
- **Coordination work is a sit-down session**, plausibly on the responsive web app: import a roster,
  set constraints, run a job, compare candidate schedules, publish.
- **Answering an availability link is a one-shot mobile-web task** by someone who has never seen the
  product, has no account, and will not install anything.
- Kairos **mirrors, but does not own, provider data** (Google Calendar, Microsoft Graph, CalDAV).
  On conflict the provider wins and the user is told; sync failures must be visible and retryable,
  never silent.
- The published-schedule ICS feed is the primary adoption mechanism and **must work for people who
  never install Kairos**.
- Built by a three-developer team split by architectural seam (SSD §7.2). The design system is Dev
  A's and lands before anyone else needs components; `packages/contracts` and `packages/db` are
  frozen surfaces requiring all-three sign-off.

## Capabilities and Constraints

**Confirmed v1.0 scope.** Native iOS and Android from one codebase plus a responsive web app on the
same tree; two-way sync with Google, Microsoft/Outlook and CalDAV; the full baseline calendar
(FR-1…FR-15: accounts, multi-calendar, event CRUD, the six views, RFC 5545 recurrence, reminders,
search, iTIP invitations, per-event time zones, ICS import/export, widgets and Live Activity,
natural-language entry, colour and tags, tasks, settings); and the five differentiators D-1…D-5
(solver, account-free availability collection, schedule overlay and merge, true free time, conflict
radar). Freemium with individual and organisation tiers.

**Explicitly out of scope for v1.0** (SSD §3.3), and not to be designed for: a native desktop app,
an email client, video conferencing, a project-management tool, payroll/attendance/grade books,
real-time collaborative editing of one event (last-write-wins with a visible conflict banner is
sufficient), and self-hosting.

**Deliberately deferred** (SSD §5.3), recorded so they stop being re-litigated: energy/circadian
planning, meeting-cost estimation, Motion-style task auto-scheduling, shift-swap marketplaces,
attendance tracking, payment collection.

**Durable technical constraints that shape the interface:**

- **Design language: one Kairos language on iOS, Android and web** — confirmed by Dev A this
  session. Platform _affordances_ are still honoured (system back behaviour, sheets and modality,
  safe areas and edge-to-edge, Dynamic Type / font scaling, 44pt·48dp minimum targets), but the
  visual language does not fork per OS. ADR-004 commits the team to one component tree for mobile
  and web; per-OS divergence would double the design and test surface for a three-person team.
- **Offline-first is foundational, not a feature (NFR-2).** Every read and write works with the
  network disabled; writes queue and reconcile. Offline and sync-failure states are part of every
  screen's design, not an afterthought.
- **Times are UTC instants plus an IANA time-zone id — never naive local time.** Recurrence, time
  zones and DST must be exact, held by a 200+ case RFC 5545 golden-file suite in CI (NFR-3).
- **Performance floor (NFR-1):** cold start to a usable month view under 2s on a Pixel 6a, 60fps
  view switching and scrolling, optimistic UI for anything over 100ms. This constrains view
  complexity directly.
- **Views must not hide information (FR-4).** Month view needs a full-density mode that scrolls
  rather than truncating — a specific, frequent complaint about competitors.
- **Colour is a user-facing priority system (FR-13)** that must survive sync to external providers,
  and therefore cannot be freely reassigned by the design system.
- **Infrastructure cost ceiling of roughly €150/month at 10,000 MAU (NFR-10).**
- **Never paywalled (SSD §9.3):** responding to an availability link, subscribing to a published
  schedule, data export, and basic reliability. No ads, ever. These are the network effect.

**Explicitly undecided product facts** — record, do not invent:

- No named validation partner yet. Finding one real school, club or team is an open P4 task.
- Pricing tiers are specified in SSD §9.2 but no price has been charged or validated.
- Dev C is unassigned; the recurrence engine that FR-5 and the views depend on does not exist yet.
- Whether to keep the hand-rolled `Intl`-based time layer or adopt Temporal/Luxon.

## Brand Commitments

- **Name: Kairos.** Fixed and in use — Expo `name` "Kairos", slug/scheme `kairos`, bundle id
  `app.kairos.client`. **The app icon landed 2026-09-10** — the letter K drawn as a tensegrity
  joint (rod, two cords, a pin), rendered from `apps/mobile/scripts/build-icons.mjs` rather than
  stored as an uneditable asset; `DESIGN.md` holds the reasoning. **No wordmark exists yet.**
- **The visual world is Overprint by day and Black Stock by night** (ADR-024, #507, chosen by
  the team on 2026-10-05 from the design gallery). It replaces Tension (2026-09-02), which
  replaced Station Time; restore neither. Overprint is a risograph print: calendar colours are
  riso inks printed as halftone screens and multiplied into off-white paper, black is the key
  plate (2dp rules, the selected pill, the primary button), and fluorescent pink is the spot
  colour, kept to today, now, the poster numeral and the active tab. Black Stock is the same print
  on black paper, with lifted inks that screen instead of multiply. The face is **Bricolage
  Grotesque**, bundled as static cuts. The approved comps for Week, Month, the event editor and Tasks
  were the contract while #507 landed. **`DESIGN.md` now records the built world** (2026-10-06),
  and the tokens in `packages/ui/src/tokens.ts` are the build. `packages/ui/test/tokens.test.ts` asserts every contrast pair on both stocks, and every
  event's type against its own ink screen, and fails the build if one drifts. **The icon set** is
  the comps' stroked marks, drawn with `react-native-svg`; the tab bar carries a mark above each
  label, and the label is never dropped.
- **British English throughout**, in code and in copy — `colour`, `localisation`, `synchronisation`.
  The token names encode this (`colour`, not `color`).
- **Product terminology to use consistently:** a _Schedule Job_ contains _sessions_, _participants_
  and _resources_, under _hard constraints_ (must hold) and _soft constraints_ (penalised and
  traded off), and returns ranked candidate schedules each with an _explanation_. Availability is
  collected by an _availability link_; schedules layer as _overlays_ or _tracks_.
- **Voice is not yet established.** No confirmed tone, tagline or marketing copy exists; do not
  invent one and present it as settled.

## Evidence on Hand

- **Competitive research is real and specific** — SSD §2.3 (eight products, strength worth copying
  and gap exploited for each) and §2.4 (six recurring user complaints, each mapped to a
  requirement). Usable as grounding. The per-developer "install three competitors for a week" task
  is still open.
- **Fixture data only.** `apps/mobile/src/fixtures/calendar.ts` hand-copies the `@kairos/db` seed;
  nothing detects drift between them. Every view built so far renders the seeded user's zone on
  fixture data. Realistic awkward cases are mandated by SSD §7.3 and are the right thing to design
  against: 40-event days, events crossing DST, all-day events in the wrong time zone, a failed sync.
- **No real users, no design partner, no testimonials, no press, no benchmarks, no revenue.** The
  synthetic solver fixtures (200-student school, 6-coach club) are planned for P4 and not built.
  **Future work must not fabricate any of these** — no invented customer names, quotes, logos,
  usage numbers or app-store ratings in any surface.
- Live infrastructure exists (a Supabase project, working magic-link and Google auth), but the
  signed-in user's `home_tz` is not yet wired into the client.

## Product Principles

1. **The baseline calendar earns the right to solve schedules.** A beautiful solver on a mediocre
   calendar is a product nobody keeps. Daily-use quality is the gate, and it is judged by
   dogfooding, not by closed issues.
2. **Deterministic and explainable, never a guessing machine.** The scheduling engine is a
   constraint solver; anything it cannot express fails loudly rather than silently. Every result
   says why it chose what it chose and what would improve it.
3. **Never hide information to look tidy.** Truncated views and silent sync failures are the
   competitor complaints this product exists to answer. Density is a user choice; problems are
   surfaced, not swallowed.
4. **The network effect is never paywalled.** Answering a link, subscribing to a published
   schedule, and exporting your data stay free for people who will never install the app or pay.
5. **Correct in time, and working offline, are foundations.** They constrain architecture and
   interface from the first screen rather than being retrofitted.

## Accessibility & Inclusion

- **AA contrast, keyboard use and reflow on web** (NFR-6). Enforced today by
  contrast assertions in `packages/ui/test/tokens.test.ts`. Screen-reader support is out of
  scope for v1.0 (ADR-034).
- **No information conveyed by colour alone.** This is load-bearing rather than boilerplate, because
  colour-coding is a core user-facing feature (FR-13): every semantic colour ships alongside an
  icon, label or pattern. Today is the spot pink's first use, and never the pink by itself: in
  the month and the year its date stands inside a **ring**, a difference in shape. On the week, its
  weekday is printed in key ink where the others are faint, and the now line runs solid only across
  its column. Its name is in every accessible label. (The first collar was Tension's, 2026-09; the
  ring replaced it with Overprint, ADR-024.) A calendar's colour is never a mark that has to be read
  alone: an event's title is printed on its own ink, and that pair is what the contrast test checks.
- **Dynamic Type / OS font scaling must be supported**, which constrains fixed-height rows and
  dense grids — directly relevant to the day, week and month views.
- **Localisation readiness from day one (NFR-7):** no hardcoded strings, and locale-aware date
  formatting, first day of week and 12/24-hour display, even though v1.0 ships English only.
- **Priya's path must work for anyone**: a one-shot mobile-web task, under 60 seconds, no account,
  on an unknown device.
