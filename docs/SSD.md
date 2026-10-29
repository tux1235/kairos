# KAIROS — Software Specification & Design Document

*A cross-platform calendar with a constraint-solving scheduling engine*

**Version 1.0 · Draft for team review**
Prepared for a three-developer team · August 2026

---

## Contents

1. [Document Control & How to Use This Spec](#1-document-control--how-to-use-this-spec)
2. [Product Vision & Market Position](#2-product-vision--market-position)
3. [Users & Scope](#3-users--scope)
4. [Non-Functional Requirements](#4-non-functional-requirements)
5. [Functional Requirements](#5-functional-requirements)
6. [System Architecture](#6-system-architecture)
7. [Working as Three Developers](#7-working-as-three-developers)
8. [GitHub Workflow](#8-github-workflow)
9. [Monetisation](#9-monetisation)
10. [Roadmap](#10-roadmap)
11. [PROJECT.md and Working With an AI Assistant](#11-projectmd-and-working-with-an-ai-assistant)
12. [Quality, Security & Risk](#12-quality-security--risk)

---

## 1. Document Control & How to Use This Spec

This is the Software Specification & Design Document (SSD) for Kairos, a cross-platform calendar application. "Kairos" is a working codename — the Greek word for the right moment, as opposed to *chronos*, clock time. Replace it before the first public release if marketing research says otherwise.

The document is written for a three-person development team working in parallel on a shared GitHub repository. It is deliberately structured so that Sections 1–5 are read once by everyone at kickoff, Sections 6–8 are the reference each developer returns to during work, and Sections 9–10 are the operational heart: the phased roadmap and the PROJECT.md contract that lets any team member (or an AI assistant working with them) resume work exactly where the last person stopped.

| Field | Value |
|---|---|
| Document type | Software Specification & Design Document (SSD) |
| Version | 1.0 — Draft for team review |
| Status | Living document. Amend by pull request against `/docs/SSD.md` |
| Audience | Three developers (Dev A, Dev B, Dev C), plus any AI coding assistant |
| Source of truth for | Scope, architecture, work-split, roadmap, definitions of done |
| NOT source of truth for | Day-to-day task state — that lives in GitHub Issues and `PROJECT.md` |

### 1.1 Reading order

1. Everyone reads Sections 2–5 at kickoff and signs off on scope in a single meeting.
2. Each developer reads Section 7 (their own stream) and Section 6 (the architecture they must integrate with).
3. Section 8 (GitHub conventions) is enforced from commit one — retrofitting conventions is painful.
4. Section 10 defines `PROJECT.md`, which is created in Phase 0 and updated at the end of every working session.

Convention used throughout: requirements are tagged **FR-x** (functional), **NFR-x** (non-functional), and **D-x** (differentiator). Roadmap phases are **P0–P7**. GitHub issues should reference these tags in their titles so the spec and the board stay linked.

---

## 2. Product Vision & Market Position

### 2.1 The problem

Calendar software is a mature category with a strange gap in the middle of it. On one side there are personal calendars — Google Calendar, Apple Calendar, Fantastical, Notion Calendar — which are excellent at displaying time you have already committed to. On the other side there are heavyweight institutional systems — UniTime, aSc TimeTables, Coursedog — which can generate schedules under complex constraints but are built for universities with dedicated registrar staff, cost real money, and are impossible for a school of two hundred students or a sports club to adopt.

Between those two extremes sits a very large group of people who have a scheduling problem that is genuinely computational, but who have no tool for it: the head of a small department arranging an exam week around forty students with overlapping subject choices; a martial arts club fitting six coaches and four mat spaces into a term timetable; a hospital ward doing shift swaps; a university society booking a room that suits eighteen members with different lecture timetables. These people currently solve it with a spreadsheet, a WhatsApp thread, and several evenings of their life.

The research is consistent on where the friction actually sits. Coordination tools report that scheduling a single cross-functional meeting can consume hours when handled by email alone, and that when you go outside a single organisation the problem gets worse, because shared calendar visibility simply does not exist between different institutions and mixed groups of people.

### 2.2 Positioning statement

Kairos is a personal calendar that can also solve schedules. It is as fast and pleasant as a modern personal calendar for daily use, and it contains a constraint-solving engine that turns many individual availability patterns into one workable group schedule — for exam weeks, rotas, tournaments, rehearsals and lesson timetables — without requiring the institutional software that small organisations cannot afford or operate.

The strategic bet is that **the personal calendar is the distribution mechanism and the scheduling engine is the revenue mechanism.** Individuals adopt Kairos because it is a good calendar; organisations pay for Kairos because it removes a job that currently costs someone a weekend.

### 2.3 Competitive analysis

The table below summarises the apps whose behaviour we should study directly during Phase 0. Every developer should install at least three of them and use them for a week before writing calendar UI code.

| Product | Strength worth copying | Gap we exploit |
|---|---|---|
| Google Calendar | Universal sync, free, "Find a Time", reliable invitations. The de facto data backbone. | Only finds time inside one organisation. No constraint solving. Rudimentary task integration. |
| Fantastical | Best-in-class natural-language event entry, calendar sets that switch by time or location, polished widgets. | Apple-only. No Android, no real web app. Static grid — no scheduling intelligence. |
| Vimcal | Keyboard-first speed, excellent multi-timezone handling, clean booking links. | Expensive, aimed narrowly at executives and their assistants. Individual, not group, scheduling. |
| Motion / Reclaim | Auto-planning of tasks into free slots; protecting focus time. | Optimises one person's day. Users report AI that creates more admin than it removes. High price. |
| Notion Calendar | Free, cross-platform, clean, two-way sync with a database. | No scheduling engine; value depends on being inside the Notion ecosystem. |
| TimeTree | Genuinely good shared/family calendars, low friction, mobile-native. | No constraint solving, no institutional features, ad-supported feel. |
| Doodle / When2Meet / availability grids | The one thing they do — collecting availability from people without accounts — is exactly right. | Single-event only. Throwaway. No persistence, no calendar, no recurring or multi-slot schedules. |
| UniTime, aSc TimeTables | Real constraint optimisation over rooms, instructors, capacities. | Enterprise complexity and cost. Steep learning curve. Desktop-era UX. Unusable for a 200-student school. |

### 2.4 What users say is missing

Recurring themes from reviews, forums and comparison write-ups, each mapped to a design response in Section 5:

1. **Subscription resentment is the main cause of churn, not missing features.** One long-form 2026 review of eight calendar apps concluded that people quit because the renewal email arrives and the question becomes whether the app is worth the annual figure — the app working fine is not sufficient. *Our response:* a genuinely usable free tier, a low individual price, and revenue weighted toward organisations rather than squeezing individuals (Section 9).
2. **Coordination outside your own organisation is unsolved.** Shared-calendar features assume everyone is in one Google Workspace. *Our response:* D-2, account-free availability collection by link.
3. **Task and calendar live in separate worlds.** A common complaint about Google Calendar is half-hearted task integration. *Our response:* FR-14, first-class tasks with optional scheduling.
4. **Views hide information.** Month views that truncate events and force you into a day view are a persistent complaint. *Our response:* FR-4, density-adaptive views with an explicit "show everything, let me scroll" mode.
5. **Apps break without connectivity.** Productivity apps are widely reviewed down for being useless offline. *Our response:* NFR-2, offline-first architecture as a foundational decision, not a later feature.
6. **AI features that add admin instead of removing it.** *Our response:* the scheduling engine is deterministic and explainable (a constraint solver, not a language model guessing), and every generated schedule shows why each slot was chosen and which constraints were relaxed.

---

## 3. Users & Scope

### 3.1 Primary personas

| Persona | Context | What success looks like |
|---|---|---|
| **Maya — the individual** | Student or professional, phone-first, has 2–4 calendar accounts she wants merged into one clean view. | Opens Kairos instead of the stock calendar; adds an event by typing one sentence. |
| **Tomas — the coordinator** | Deputy head at a 300-pupil school, or club secretary. Owns the exam week / term rota. Not technical. | Imports the roster, presses Generate, gets a conflict-free timetable in minutes instead of a weekend. |
| **Priya — the participant** | A student, coach or member who receives the schedule and must register constraints ("I cannot do Tuesday mornings"). | Answers a link on her phone in 60 seconds, no account, and later sees the result in her own calendar. |
| **Sam — the small team lead** | Runs a 5–15 person distributed team across time zones. | Finds a recurring meeting slot that works for everyone without a Doodle thread. |

### 3.2 In scope for v1.0

- Native mobile applications for iOS and Android from one codebase.
- A responsive web application sharing the same codebase and domain logic.
- Two-way synchronisation with Google Calendar, Microsoft/Outlook, and any CalDAV server (which covers Apple iCloud and Fastmail).
- The full baseline calendar feature set (Section 5.1).
- The five differentiators D-1 to D-5 (Section 5.2).
- Freemium monetisation with individual and organisation tiers (Section 9).

### 3.3 Explicitly out of scope for v1.0

Recording these prevents the most common three-person-team failure, which is scope drift into work nobody committed to:

- **A native desktop application.** The responsive web app covers desktop; a wrapper can come in v1.2 if demand appears.
- **An email client, video conferencing, or a full project-management tool.** We integrate; we do not rebuild.
- **Payroll, attendance registers, or grade books.** Adjacent to the school use case but a different product.
- **Real-time collaborative editing of a single event by multiple users.** Last-write-wins with a visible conflict banner is sufficient (Section 6.6).
- **Self-hosting and on-premise deployment.** Note the request if it arrives from schools; it is a v2 conversation.
- **Screen-reader support** (VoiceOver, TalkBack, NVDA). *(Added 2026-10-17, ADR-035.)* Kairos is read by eye; NFR-6 keeps contrast, text scaling and the colour-alone rule.

---

## 4. Non-Functional Requirements

| ID | Requirement | Target / acceptance test |
|---|---|---|
| **NFR-1** | Perceived performance | Cold start to a usable month view under 2s on a mid-range Android device (reference: Pixel 6a). View switching and month scrolling at 60fps. Any interaction over 100ms shows optimistic UI. |
| **NFR-2** | Offline-first | Every read and write works with the network disabled. Writes queue and reconcile on reconnect. Automated test: airplane-mode suite creating, editing and deleting events, then syncing. *(Amended 2026-09-24, ADR-014: FR-10's ICS import, export and feed subscription are exempt. They run on the server, and offline each says it can't reach the account and changes nothing.)* |
| **NFR-3** | Correctness of time | Recurrence, time zones and DST transitions must be exact. Golden-file test suite of at least 200 RFC 5545 recurrence cases, including DST-crossing and leap-year rules, run in CI. |
| **NFR-4** | Solver responsiveness | A schedule of 60 events / 200 participants returns a first feasible solution within 10s and an optimised one within 60s. Jobs run asynchronously with progress feedback; never block a request thread. |
| **NFR-5** | Privacy & data protection | GDPR-compliant. Calendar contents encrypted at rest. Availability responses from non-account participants store the minimum viable data and expire automatically. Full export and account deletion in-app. |
| **NFR-6** | Accessibility | WCAG 2.2 AA on web; full screen-reader labelling on mobile; dynamic type support; no information conveyed by colour alone (relevant given colour-coding is a core feature). *(Amended 2026-10-17, ADR-035: screen-reader support is out of scope for v1.0, so no screen-reader labelling is required and no screen-reader pass is run. AA contrast, keyboard use and reflow on web, dynamic type and the colour-alone rule still hold.)* |
| **NFR-7** | Localisation readiness | No hardcoded strings; locale-aware date, first-day-of-week and 12/24-hour formatting from day one, even if v1.0 ships English only. |
| **NFR-8** | Testability | Domain logic (recurrence, conflict detection, availability maths) is a pure, platform-independent package with no UI or network dependencies, covered at 90%+. |
| **NFR-9** | Reliability | 99.5% API availability target. Sync failures must be visible and retryable, never silent. |
| **NFR-10** | Cost ceiling | Infrastructure under roughly €150/month at 10,000 monthly active users. This constrains architecture choices in Section 6. |

---

## 5. Functional Requirements

### 5.1 Tier 0 — the baseline calendar

None of this is differentiating, and all of it is mandatory. A calendar that solves exam timetables but cannot reliably show next Tuesday will not be adopted. **Treat this section as the definition of the Phase 2 milestone.** *(Amended 2026-09-13, ADR-005: FR-10 import/export is P3 work, not P2's.)* *(Amended 2026-09-13, ADR-006: FR-13 is P3, FR-14 is P5, FR-11 is P6.)*

| ID | Feature | Notes |
|---|---|---|
| **FR-1** | Accounts & auth | Email/passwordless magic link, Sign in with Apple (mandatory for App Store if any social login exists), Google. Anonymous local-only mode for users who refuse accounts. *(Amended 2026-09-15, ADR-007: email + password as well — the email is the username; reset mail doubles as "set a password" for link/Google accounts.)* |
| **FR-2** | Multi-calendar management | Multiple accounts, per-calendar visibility toggles, colours, and read/write designation. *(Clarified 2026-09-21, ADR-013: also making a calendar in the app, and choosing which calendar an event is in — neither was stated, and without them the rest of FR-2 governs calendars a user can neither create nor target. Amended 2026-09-23: and deleting one the user made, with its events — #239. Amended 2026-09-30: and renaming one the user made — ADR-019, #385.)* |
| **FR-3** | Event CRUD | Title, time, all-day, location, notes, URL, attachments, attendees, availability status, alerts. |
| **FR-4** | Views | Day, 3-day, week, month, agenda/list, and year. Month view must have a "full density" mode that scrolls rather than truncating — a specific and frequent complaint about competitors. |
| **FR-5** | Recurrence | Full RFC 5545 RRULE support including EXDATE/RDATE, "this and all future" edits, and detached instance overrides. |
| **FR-6** | Reminders & notifications | Multiple alerts per event, location-based arrival alerts, quiet hours, and a daily agenda push. |
| **FR-7** | Search | Fast local full-text search across events, notes and attendees, working offline. |
| **FR-8** | Invitations | Send, receive, RSVP and propose-new-time via standard iCalendar/iTIP so it interoperates with Google and Outlook users. |
| **FR-9** | Time zones | Per-event time zones, a secondary timezone rail in day/week views, and a travel mode that shifts the display on arrival. |
| **FR-10** | Import / export | ICS import and export, subscription to remote ICS feeds (how most schools already publish timetables), and full data export. *(Amended 2026-10-12, ADR-032, #656: a file import folds obvious weekly and monthly repeats, written one by one, into one series.)* |
| **FR-11** | Widgets & platform surfaces | Home-screen widgets on both platforms, iOS Live Activity for the next event, Siri/Google Assistant intents for "add event", share-sheet capture. |
| **FR-12** | Natural language entry | Type "coffee with Ana thursday 3pm at Kaffeine for 45m" and get a correct event. Deterministic parser first; an optional model-assisted fallback for unparsed input. |
| **FR-13** | Colour & categorisation | Per-calendar and per-event colours, plus tags. Colour is a priority system for users, so it must survive sync to external providers where possible. |
| **FR-14** | Tasks | Lightweight tasks with optional due dates that appear in the calendar surface, addressing the widely reported weakness of Google Calendar's task integration. *(Amended 2026-10-07, ADR-028, #537: tasks can be put in named groups the owner makes, renames and deletes. Deleting a group keeps its tasks.)* |
| **FR-15** | Settings & appearance | Dark mode, first day of week, working hours, default alert times, week numbers, density control. |

### 5.2 Tier 1 — the differentiators

#### D-1 Schedule Solver — the flagship feature

The feature the user asked for first: take many people's individual schedules and constraints, and generate a new schedule that works for all of them. This is not a heuristic or a language model; it is a constraint-satisfaction problem solved with an established solver. The literature and industry practice both point to **Google OR-Tools CP-SAT**, which is open source, and has been used to produce optimised university exam schedules by encoding institutional rules as constraints rather than by trial and error.

A **Schedule Job** consists of:

- **Sessions to be placed** — exams, lessons, matches, shifts, rehearsals. Each has a duration, a set of required participants, an optional required resource (room, mat, pitch), and an optional eligible-window. *(Amended 2026-10-06, ADR-027: a session may also name optional participants, who are invited but may be left out — only when no schedule has everybody, and the result says who. This is what the `max_attendance` objective weighs.)*
- **Participants**, each contributing a busy/free profile drawn from their connected calendars or from a link response (D-2).
- **Resources**, each with a capacity and its own availability calendar.
- **Hard constraints**, which must hold: no participant in two places at once, room capacity not exceeded, a session inside its window, minimum gap between two exams for the same student, no session outside institutional opening hours.
- **Soft constraints**, which are penalised and traded off: compactness, preferred times of day, avoiding three exams in one day for any student, fairness of load across staff, minimising total span.

The engine returns a ranked set of candidate schedules with an **explanation object** for each: which soft constraints were violated and by how much, which participant was the binding constraint, and what single change would most improve the result ("relaxing Room B's Friday closure would shorten the exam week by one day"). This explainability is a deliberate answer to the complaint that AI scheduling tools create more admin than they remove.

Concrete v1.0 scenarios the solver must handle end to end:

- **Exam week at a small school.** 25 subjects, 200 students with different subject combinations, 6 rooms, a two-week window, hard rule of no two exams for one student on the same day.
- **Term timetable for a club.** 6 coaches, 4 spaces, 20 weekly classes, coach availability and qualification constraints.
- **Recurring team meeting.** 12 people across 4 time zones, find the weekly hour with maximum attendance inside everyone's working hours.
- **One-off group event.** 30 invitees, no accounts, find the evening with the highest headcount — noting the well-made point that the goal is maximising attendance, not unanimity.

#### D-2 Availability collection without accounts

A shareable link that lets anyone — no account, no app install — mark when they are busy on a mobile-friendly grid, in under a minute. This is the mechanism that makes D-1 work outside a single organisation, which is precisely where shared calendar visibility does not exist and manual coordination takes over. Responses feed straight into a Schedule Job. Participants who do have Kairos or a connected calendar can share automatically instead of manually, and can share free/busy only, never event contents.

#### D-3 Schedule overlay and merge

Any number of schedules can be layered as translucent tracks in one view: my calendar, my child's school timetable, the team rota, the exam schedule. Each overlay is an independent, subscribable object with its own colour, and can be toggled, shared, versioned and published as an ICS feed. Publishing a generated schedule creates such a feed automatically, so participants receive it in whatever calendar app they already use — **this is the single most important adoption mechanism in the product and must not be gated behind installing Kairos.**

#### D-4 True free time

A computed layer, not a stored one: given working hours, commitments, travel time between locations, buffers, and declared recovery needs, Kairos shows the time that is genuinely available rather than the gaps that merely look empty. It powers "when could I actually fit this?", protects focus blocks, and feeds the solver as a participant's soft preference profile. Travel-time awareness between consecutive events with physical locations is included here.

#### D-5 Conflict radar

Continuous background analysis that surfaces problems before they happen, rather than showing them only once you open the day: a recurring event that will clash with a new commitment six weeks out, back-to-back events in locations 40 minutes apart, a generated schedule invalidated by someone's newly added constraint. Each alert carries one-tap resolutions (propose new time, shorten, delegate, decline).

### 5.3 Deliberately deferred ideas

Good ideas that are not v1.0. Record them so they stop being re-litigated in every planning meeting: energy/circadian-aware planning, meeting cost estimation, automatic task auto-scheduling in the style of Motion, shift-swap marketplaces, attendance tracking, and payment collection for booked sessions. Several are strong v1.2+ candidates, particularly shift swapping (which extends the rota use case) and paid bookings (which extends monetisation).

---

## 6. System Architecture

### 6.1 The decision that shapes everything else

The client framework choice determines how three people can work in parallel, so it is made first and explicitly. The 2026 landscape is genuinely split: Flutter holds roughly 46% of the cross-platform market against React Native's ~35%, leads on rendering performance and has broader official platform coverage from one codebase, while React Native benefits from a far larger developer pool — around six times more US job postings despite the smaller share — and the enormous JavaScript/TypeScript ecosystem.

**Decision (ADR-001): React Native with Expo, plus react-native-web for the web client, in a TypeScript monorepo.**

The reasoning is specific to a three-person team, not a general claim that React Native is better:

- **One language across the whole system.** TypeScript on mobile, on web, and in the backend means all three developers can review each other's pull requests and cover for each other. With a three-person team, a single sick developer must not be able to stall a stream. This outweighs Flutter's rendering advantages for an app that is mostly grids, lists and text.
- **Shared domain logic is the core architectural asset.** Recurrence expansion, conflict detection and availability maths are written once in `packages/core` and consumed identically by mobile, web and the API. This is only possible if the client and server speak the same language.
- **Real DOM on web.** Flutter's web output is a canvas: heavier initial load and weaker text selection, SEO and accessibility. Since our adoption strategy depends on link-based, no-install participation (D-2), the web experience must be fast on a bad connection and indexable.
- **Expo removes native build maintenance.** EAS Build and over-the-air updates mean the team does not need a dedicated mobile-infrastructure owner, which is a role three people cannot spare.

**Trade-off accepted:** heavily animated, pixel-identical custom UI is harder than in Flutter, and some native calendar surfaces (widgets, Live Activities) require writing Swift and Kotlin regardless of framework. That native surface work is assigned explicitly in Section 7. **Revisit condition:** if by the end of Phase 2 the month-view scroll cannot hit 60fps on a mid-range Android device after optimisation, reopen ADR-001.

### 6.2 Stack summary

| Layer | Technology | Why |
|---|---|---|
| Mobile app | React Native + Expo (New Architecture / Fabric), Expo Router | iOS and Android from one codebase; OTA updates; managed builds. |
| Web app | Expo Router web target with react-native-web; Next.js only for marketing and public link pages | Maximum code reuse for the app; real HTML where SEO and cold-load matter. *(Amended 2026-10-03, ADR-021: the public link pages are routes in the Expo web target too. Measured cold load meets D-2's budget, and token-only pages have no SEO need. Next.js is for marketing only.)* |
| Shared logic | `packages/core` — pure TypeScript, zero I/O | Recurrence, time maths, conflict detection, availability algebra. Fully unit tested (NFR-8). |
| Local database | SQLite, via the PowerSync client SDK's own `op-sqlite` database | Observable local store; components re-render on record change without polling. **Amended 2026-09-10** (ADR-002): this cell read "WatermelonDB (or op-sqlite + Drizzle)"; PowerSync ships its own SQLite and reactive queries, and pairing it with a second local database would mean hand-bridging two of them. |
| Sync | PowerSync over Postgres | Purpose-built Postgres↔SQLite sync with first-class offline support and bucket-based partial sync; avoids hand-building a sync protocol, which is where small teams lose months. |
| Backend & data | Supabase (managed Postgres, Auth, Storage, Row Level Security) | Removes backend plumbing; RLS gives per-user data isolation declaratively; fits the NFR-10 cost ceiling. |
| API layer | TypeScript service (Fastify or Hono) on a container host, exposing OpenAPI | Owns invitations, external calendar sync, billing webhooks, and orchestration of solver jobs. |
| Solver service | Python + Google OR-Tools CP-SAT, containerised, queue-driven | Constraint programming is the right tool for timetabling; OR-Tools is open source and competitive with commercial solvers on scheduling problems. |
| Job queue | Postgres-backed queue (pgmq or Graphile Worker) | One less piece of infrastructure than Redis; adequate at our scale. |
| Payments | RevenueCat (mobile IAP) + Stripe (web) | One entitlement abstraction across App Store, Play Store and web checkout. |
| CI/CD | GitHub Actions + EAS Build + Fastlane submission | See Section 8. |
| Observability | Sentry (crash/error), PostHog (product analytics, self-hostable) | Privacy-respecting analytics matters for a calendar product. |

### 6.3 Component diagram (textual)

```
  ┌──────────────────┐   ┌──────────────────┐   ┌────────────────────┐
  │  iOS / Android   │   │    Web app       │   │  Public link page  │
  │  (Expo RN)       │   │ (RN-Web / Next)  │   │  no account (D-2)  │
  └────────┬─────────┘   └────────┬─────────┘   └─────────┬──────────┘
           │  packages/core (shared TS domain logic)      │
           ├──────────────────────┬──────────────────────┬┘
           │                      │                      │
   ┌───────▼────────┐    ┌────────▼────────┐    ┌────────▼─────────┐
   │ Local SQLite   │    │  PowerSync      │    │  API (Fastify)   │
   │ (op-sqlite)    │◄──►│  sync service   │◄──►│  OpenAPI + auth  │
   └────────────────┘    └────────┬────────┘    └───┬──────────┬───┘
                                  │                 │          │
                          ┌───────▼─────────────────▼───┐  ┌───▼──────────┐
                          │  Postgres (Supabase + RLS)  │  │ Job queue    │
                          └───────────┬─────────────────┘  └───┬──────────┘
                                      │                        │
            ┌─────────────────────────▼──┐        ┌────────────▼───────────┐
            │ Integrations worker        │        │ Solver service         │
            │ Google / Graph / CalDAV    │        │ Python + OR-Tools      │
            └────────────────────────────┘        └────────────────────────┘
```

The three vertical bands map directly onto the three developer streams in Section 7.

### 6.4 Core data model

Simplified; the authoritative schema lives in `packages/db/migrations`. **Times are stored as UTC instants plus an IANA time zone identifier, never as naive local times** — this is the single most common source of calendar bugs.

| Entity | Key fields | Notes |
|---|---|---|
| `user` | `id, email, display_name, home_tz, working_hours, tier` | `tier` drives entitlement checks. *(Amended 2026-10-17, ADR-034, #711: a user can write their own row, so `tier` is no longer read for entitlements; `subscription` is. It goes at a phase boundary.)* |
| `account_connection` | `id, user_id, provider, tokens (encrypted), sync_token, status` | Google, Microsoft, CalDAV. |
| `calendar` | `id, owner_id, source, name, colour, visibility, writable` | Local or mirrored from a provider. *(Amended 2026-10-12, ADR-033, #655: adds `overlay`, whether the calendar is drawn as somebody else's schedule (D-3); any calendar can be one, and a subscribed feed is one by default.)* |
| `event` | `id, calendar_id, title, start_utc, end_utc, tz, all_day, rrule, location, geo, busy_status, alerts, alarm, etag, uid, colour, tags` | One row per series master. *(Amended 2026-09-16, ADR-008: an all-day event runs local midnight to local midnight in its `tz` and follows `busy_status`; `alerts`/`alarm` are columns here. Amended 2026-09-17, ADR-009: `uid` is the iCalendar UID, the cross-provider identity key — nullable, populated by provider sync and ICS import. Amended 2026-09-17, ADR-010: `colour` is a nullable hex, `null` meaning the calendar's colour; `tags` is a `text[]` of names.)* |
| `event_exception` | `id, event_id, recurrence_id, override_payload, cancelled` | Detached instances and EXDATEs. *(Amended 2026-09-16, ADR-008: `override_payload` is a partial patch of the occurrence; a row is cancelled or carries one, never both.)* |
| `participant` | `id, event_id, user_id?, email, role, rsvp_status, proposed_start_utc?, proposed_end_utc?` | `user_id` null for external invitees. *(Amended 2026-09-26, #161: the proposed times are an attendee's iTIP COUNTER, both or neither; only Microsoft Graph carries one.)* |
| `provider_tombstone` | `id, calendar_id, provider_event_id, etag, event_id?, recurrence_id?, instance_id?` | *(Added 2026-09-26, ADR-015.)* A mirrored event deleted in Kairos, or one occurrence put back, that the provider has yet to be told. Written by delete triggers, drained by the sync before its pull; server-only. |
| `task` | `id, owner_id, title, due_utc?, due_tz?, due_all_day, event_id?, occurrence_start_utc?, completed_at?, group_id?` | *(Added 2026-10-03, ADR-022, FR-14.)* A lightweight task, its owner's alone. A due is an instant plus its zone, or a date (ADR-008's all-day rule). A task may belong to one occurrence of an event (its original start), and then takes its due from it. If that occurrence goes, the task stays as a standalone task. Replicated; never synced to a provider. *(Amended 2026-10-07, ADR-028: adds `group_id?`, at most one group; deleting the group sets it null.)* |
| `task_group` | `id, owner_id, name, position, created_at` | *(Added 2026-10-07, ADR-028, FR-14.)* A named group of tasks, its owner's alone. `position` orders the groups. Replicated; never synced to a provider. |
| `group` | `id, name, org_id, join_policy` | A school, club or team. *(Amended 2026-09-30, #360: the table is `app_group` — `group` is reserved in Postgres, as `user` is — owned by its `created_by`. `org_id` and `join_policy` wait for organisations (P6) and for joining (P5).)* |
| `membership` | `group_id, user_id, role, attributes (jsonb)` | `attributes` hold subject choices, qualifications, cohort. *(Amended 2026-09-30, #360: most of a roster has no account, so `user_id` is nullable and a row has its own `id`, `name` and `email`; the roster CSV import writes these rows.)* |
| `resource` | `id, group_id, name, capacity, availability_calendar_id` | Rooms, pitches, equipment. *(Amended 2026-09-30, #360: adds `class`, the solver contract's resource class; `availability_calendar_id` waits until a room's busy time is read from a calendar.)* |
| `schedule_job` | `id, group_id, status, spec (jsonb), created_by, solver_version` | The full CSP definition. *(Amended 2026-09-30, #360: the table is also the job queue (§6.2) — a worker in the API claims `queued` rows; it adds `error` and `created_at`/`started_at`/`finished_at`, and `group_id` waits until a job is made from a group. Amended 2026-10-08, ADR-029, #469: `status` may be `draft` (saved, or edited since its last solve), and a job is solved again in place; `revision` counts its solves.)* |
| `availability_link` | `id, job_id, token, job_name, window_start, window_end, slot_minutes, expires_at` | *(Added 2026-10-06, ADR-025, #457.)* What an account-free link carries: its token, the name respondents see, the coordinator's daily window and the slot length (the grid agreed on #457), and when it closes. Kept after it expires, so the link answers "closed". |
| `availability_response` | `id, job_id, respondent_token, respondent_label, slots (bitmap), expires_at` | Account-free responses; auto-expiring per NFR-5. *(Amended 2026-10-06, ADR-025, #457: adds `link_id`, `created_at` and `updated_at`; `slots` is the grid's base64 bitmap, 1 = busy; a response expires with its link and is deleted hourly.)* |
| `free_busy_share` | `id, job_id, user_id, created_at` | *(Added 2026-10-06, ADR-026, #458.)* A Kairos user's consent to share free/busy with one job, given through its availability link and revoked by deleting the row. The owner reads the sharer's busy intervals only, never event contents (D-2); subscribed ICS feeds don't count. |
| `schedule_solution` | `id, job_id, rank, assignments (jsonb), score, explanation (jsonb)` | Multiple candidates per job. *(Amended 2026-10-08, ADR-029: adds `revision`, the job's revision that produced it; kept after a re-solve for the versions published from it.)* |
| `published_schedule` | `id, solution_id, ics_feed_token, version, published_at` | Backs the subscribable ICS feed (D-3). *(Amended 2026-10-04, ADR-023, #456: adds `job_id`, the line versions count along, so a republish is version n+1 behind the same token; `names`, the schedule's, sessions' and rooms' names sent at publish time, since the solver contract carries only keys; and `revoked_at`, a withdrawn feed. A feed is the whole schedule.)* |
| `subscription` | `id, subject_id, plan, source, entitlements, renews_at` | `subject` is a user or a group. *(Amended 2026-10-17, ADR-034, #711: `subject_id` is `user_id` and `group_id`, exactly one set, each a foreign key; a group's plan is Organisation or Institution and covers its members and creator. No `entitlements` column: what a plan grants is one table in the API's code. Adds `ends_at`, when access ends. Free is no row; only the service role writes.)* |
| `funnel_answer` | `respondent_hash, answered_at, user_id, joined_at` | *(Added 2026-10-29, ADR-036, #716.)* One row per link answer, kept after the answer is deleted: the SHA-256 of its respondent token, and the account that later joined it. Nothing else of the answer. Read by `funnel_weekly()` (§9.4). |

### 6.5 The solver contract

The boundary between the TypeScript world and the Python solver is a versioned JSON contract, defined in `packages/contracts/solver.schema.json` **before either side is implemented**. This is what allows Dev C to build and benchmark the solver against synthetic fixtures while Dev A and Dev B are still building the calendar around it.

```
POST /solve            → { job_id }          (enqueue; returns immediately)
GET  /solve/{job_id}   → { status, progress, solutions[], explanation }
POST /validate         → { feasible: bool, conflicts[] }   (fast, synchronous)

SolveRequest {
  horizon:      { start, end, tz }
  sessions:     [{ id, duration_min, participants[], optional_participants?,
                   resource_class?, window?, fixed_at? }]
  participants: [{ id, busy[], preferences[], max_per_day? }]
  resources:    [{ id, class, capacity, busy[] }]
  hard:         [Constraint]      soft: [Constraint & { weight }]
  objective:    "compact" | "max_attendance" | "balanced"
}
```

Anything the solver cannot express must **fail loudly at validation time** rather than silently producing a schedule that ignores a rule. Every solver release is pinned by `solver_version` on the job so that regenerating an old job reproduces the old result.

### 6.6 Sync and conflict policy

- The local SQLite database is the source of truth for the UI. All reads and writes hit it first; the sync engine reconciles in the background (NFR-2).
- Writes are queued and uploaded when connectivity returns; conflict resolution is server-side and last-write-wins at field level, with a visible banner when a user's pending change was superseded. **We deliberately avoid CRDTs** — they are the right tool for collaborative text editing and unnecessary complexity for queued writes.
- External providers are **mirrored, not owned**. Provider `etag`/`sync_token` values are stored and respected; on conflict the provider wins for events it owns, and the user is told.
- Published schedules are **immutable and versioned**. Changing a published schedule creates version n+1 and notifies subscribers rather than mutating what people have already put in their calendars.

---

## 7. Working as Three Developers

### 7.1 Principle: split by architectural seam, not by feature

Splitting a three-person team by feature ("you do exams, I do reminders") guarantees that everyone edits the same files and every merge is a conflict. Splitting by architectural layer, with contracts agreed before implementation, means each developer owns directories nobody else touches. The three vertical bands of the diagram in Section 6.3 are the three streams.

### 7.2 Stream ownership

| | **Dev A — Client & Experience** | **Dev B — Platform & Data** | **Dev C — Scheduling Intelligence** |
|---|---|---|---|
| **Owns** | `apps/mobile`, `apps/web`, `packages/ui`, native modules, Railway hosting | `services/api`, `services/integrations`, `packages/db`, `infra` (except Railway), auth, billing | `services/solver`, `packages/core`, `packages/contracts` |
| **Delivers** | All calendar views, event editor, navigation, design system, widgets, Live Activity, notifications, accessibility, offline UX states | Postgres schema & migrations, RLS policies, sync configuration, Google/Microsoft/CalDAV integration, ICS import/export & feeds, invitations, payments, CI/CD, observability | Recurrence engine, time-zone maths, conflict detection, availability algebra, OR-Tools solver service, explanation generation, natural-language parser, benchmark harness |
| **Primary skills** | TypeScript, React Native, UI craft, some Swift/Kotlin | TypeScript, SQL, OAuth, infrastructure | TypeScript + Python, algorithms, optimisation |
| **Does not touch** | DB migrations, solver internals | View components, solver internals | UI components, infrastructure |

*(Amended 2026-09-28, ADR-017: Railway — the hosted services, their variables and deploys, each service's Railway settings — moved from Dev B to Dev A, who set it up. The rest of `infra` stays Dev B's.)*

### 7.3 Contracts before code

Three artefacts are written in Phase 0, before feature work begins, and changing any of them requires a pull request with **all three developers as reviewers**:

- `packages/contracts/openapi.yaml` — every API endpoint, with request and response types. Client types are code-generated from it, so a breaking API change breaks Dev A's build immediately rather than silently at runtime.
- `packages/contracts/solver.schema.json` — the solver contract from Section 6.5.
- `packages/db/migrations` — the schema. Additive-only during a phase; destructive changes are batched into a phase boundary.

With contracts fixed, each developer works against mocks rather than against each other. Dev A builds every screen against a fixture server (MSW) with realistic data including the awkward cases: 40-event days, events crossing DST, all-day events in the wrong time zone, and a failed sync. Dev C benchmarks the solver against generated fixtures — a synthetic 200-student school and a synthetic 6-coach club — long before real data exists. **Nobody waits.**

### 7.4 Shared surfaces and how to avoid collisions

- `packages/core` is written by Dev C but consumed by everyone. Dev A and Dev B open issues against it rather than editing it. It has the strictest test requirements in the repo (NFR-8).
- The design system is Dev A's, and it lands in Phase 1, before other people need components. **Nobody else creates a `Button`.**
- Migrations are Dev B's alone. Two people writing migrations concurrently is the fastest way to corrupt a development database.
- **Rotate the release role weekly.** Whoever holds it that week owns the CI dashboard, the dependency updates and the store submission. This prevents a single point of failure and stops one person becoming the only one who understands the build.
- One synchronous checkpoint per week, thirty minutes, with the sole agenda of contract changes and blockers. Everything else is asynchronous in issues and pull requests.

### 7.5 Escalation rule

If a developer is blocked for more than half a day by another stream, they must open a `blocked` issue, tag the owner, and switch to a different task on their own board. **Waiting silently is the primary way three-person teams lose weeks.**

---

## 8. GitHub Workflow

### 8.1 Repository layout

A single monorepo (`kairos`) managed with pnpm workspaces and Turborepo. One repository keeps the contracts, the clients and the services versioned together, which matters enormously when three people are changing an interface.

```
kairos/
├── apps/
│   ├── mobile/            # Expo app (iOS + Android)      [Dev A]
│   ├── web/               # RN-Web app                    [Dev A]
│   └── site/              # Next.js marketing + link pages[Dev A/B]
├── packages/
│   ├── core/              # pure domain logic             [Dev C]
│   ├── contracts/         # OpenAPI + solver JSON schema  [shared, PR-gated]
│   ├── ui/                # design system                 [Dev A]
│   └── db/                # schema + migrations           [Dev B]
├── services/
│   ├── api/               # Fastify + OpenAPI             [Dev B]
│   ├── integrations/      # Google / Graph / CalDAV       [Dev B]
│   └── solver/            # Python + OR-Tools             [Dev C]
├── infra/                 # IaC, CI config, envs          [Dev B]
├── docs/
│   ├── SSD.md             # this document, in markdown
│   ├── adr/               # architecture decision records
│   └── runbooks/
├── PROJECT.md             # ← the living state file (Section 10)
└── CLAUDE.md              # AI assistant working agreement
```

*(Amended 2026-10-03, ADR-021: `apps/site` is marketing only and is not created yet. The link pages are routes in `apps/mobile`, Dev A's.)*

### 8.2 Branching and pull requests

- Trunk-based with short-lived branches. `main` is always releasable. Branch names: `<initials>/<phase>-<issue>-<slug>`, e.g. `ab/p2-114-month-view-density`.
- Branches live at most two days. Longer-lived work goes behind a feature flag and merges incrementally. Long branches are how three-person teams create week-long merge conflicts.
- Every pull request references its issue, states which stream it belongs to, and passes CI. One approving review is required; `packages/contracts` and `packages/db` require all three.
- CODEOWNERS enforces the ownership table in Section 7.2, so reviewers are assigned automatically and nobody merges into someone else's stream unnoticed.
- Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`) so the changelog and semantic version can be generated.
- **Squash merge only.** One issue, one commit on `main`, one revertable unit.

### 8.3 Issues and the board

| Element | Convention |
|---|---|
| Issue title | `[P3][FR-12] Natural language parser: relative dates` — phase and requirement tag first, so the spec and the board stay linked. |
| Labels | `stream:client` / `stream:platform` / `stream:scheduling`; `phase:P0–P7`; `type:feat\|bug\|chore\|spike`; `blocked`; `good-first-session`. |
| Milestones | One milestone per phase. A phase closes only when its exit criteria (Section 10) are met — not when the issues happen to be done. |
| Project board | GitHub Projects with columns Backlog → Ready → In progress → In review → Done, and a per-stream swimlane view. |
| WIP limit | Two issues in progress per developer, maximum. Enforced socially, checked at the weekly checkpoint. |
| Issue template | Must include: context, acceptance criteria, which contract it touches, and how to verify manually. An issue without acceptance criteria is not `Ready`. |

### 8.4 CI/CD

- **On every pull request** that changes more than Markdown (a Markdown-only one checks its formatting alone; ADR-011): typecheck, lint, unit tests for changed packages (Turborepo affected-graph), `packages/core` recurrence golden-file suite, and an OpenAPI diff that fails the build on an unannounced breaking change.
- **On merge to `main`:** build web preview deployment, run Detox/Maestro end-to-end suite on one iOS and one Android simulator, publish an Expo preview build.
- **Weekly:** the pull-request suite again on `main`, plus migration drift (ADR-011).
- **Nightly:** solver benchmark suite against the synthetic school and club fixtures, with results posted to the repository as an artefact — performance regressions in a solver are invisible without this.
- **Release:** tag on `main` → EAS Build → TestFlight and Play internal track → promote manually. Over-the-air updates for JavaScript-only fixes between store releases.

---

## 9. Monetisation

### 9.1 Strategy

The market evidence is that calendar apps monetise through freemium subscriptions rather than advertising, and that individual pricing clusters in a narrow band — Fantastical around $4.75–6.99/month, Vimcal considerably higher at around $20/month for its standard tier, with Google Calendar free as the benchmark that anchors every user's expectations. The same evidence shows the failure mode clearly: people cancel because of subscription fatigue rather than because the product stopped working.

Kairos therefore prices the individual tier defensively and puts the real margin where the value is genuinely large and the payer is an organisation rather than a person: the coordinator who saves a weekend on the exam timetable.

### 9.2 Tiers

| Tier | Price (indicative) | Includes |
|---|---|---|
| **Free** | €0 | Full baseline calendar (FR-1 to FR-15), unlimited events, two connected accounts, all views, widgets, offline. One active Schedule Job at a time with up to 10 participants. Responding to any availability link is always free, forever, for anyone. |
| **Personal** | ≈ €3.99/mo or €34.99/yr | Unlimited connected accounts, D-4 true free time, D-5 conflict radar, unlimited personal Schedule Jobs up to 25 participants, priority natural-language parsing, custom widgets, calendar sets. |
| **Lifetime** | ≈ €89 one-off | Personal tier, purchased once. Directly targets subscription resentment; caps our revenue per user but converts the segment that will otherwise never pay at all. Cap availability to a defined launch window. |
| **Organisation** | ≈ €4/member/mo, min. 10 members, education discount ≈50% | Groups, resources and rooms, unlimited participants per Schedule Job, published ICS schedule feeds, roles and permissions, admin console, bulk roster import, audit log, priority solver queue, support SLA. |
| **Institution** | Quoted annually | SSO/SAML, data residency, custom constraint templates, onboarding assistance, procurement paperwork. This is where a 300-pupil school actually lands, and where a single sale exceeds hundreds of individual subscriptions. |

### 9.3 What must never be paywalled

- **Responding to an availability link.** Gating participation kills the network effect that makes the product spread.
- **Subscribing to a published schedule.** The recipient of an exam timetable is not the customer.
- **Data export.** Locking calendar data in is both hostile and, under GDPR, non-compliant.
- **Basic reliability.** No ads, ever, in any tier — the category has moved away from advertising and users explicitly prefer freemium to being shown ads while planning their day.

### 9.4 Billing mechanics

- Mobile purchases must use App Store and Play in-app purchase (15–30% commission), so RevenueCat abstracts entitlements across stores. Web checkout uses Stripe at full margin; the pricing page may direct users there where store rules permit.
- Organisation and Institution tiers are sold through the web only — never through IAP — which avoids commission on the highest-value contracts entirely.
- Entitlements are evaluated **server-side** against the `subscription` table and cached on the client. Never gate a feature purely in client code. *(Amended 2026-10-17, ADR-034, #711: this holds for every feature the server runs. D-4 and D-5 run only on the device over the person's own data, so they are gated there by the server's entitlement, cached on the device, accepting that a modified client can bypass them.)*
- Instrument the funnel from day one: link-response → account creation → first Schedule Job → paid conversion. That chain is the business model, and it must be measurable before launch, not after. *(Amended 2026-10-29, ADR-036, #716: measured in Postgres with no tracker; `funnel_answer` keeps each answer's hashed token, the link page's share joins it to the account, and `funnel_weekly()` reports by week.)*

---

## 10. Roadmap

Eight phases. Each has an explicit **exit criterion** — the phase is not complete because the issues are closed, but because the criterion is demonstrably met. This is what a returning developer reads first.

### P0 — Foundations (≈1 week)

- All three, together. Monorepo scaffolded; pnpm + Turborepo; lint, format, typecheck, CI green on an empty build.
- GitHub configured: labels, milestones P0–P7, issue templates, CODEOWNERS, branch protection.
- `PROJECT.md` and `CLAUDE.md` created (Section 11).
- The three contracts drafted: OpenAPI skeleton, solver JSON schema, initial migration.
- ADR-001 (client framework) and ADR-002 (sync strategy) written into `docs/adr/`.
- Each developer installs and uses three competitor apps for a week, and files one issue each describing something worth stealing.

**Exit:** a developer can clone the repo, run one command, and get the mobile app, web app, API and solver stub all running locally with seeded data.

### P1 — Skeleton & design system (≈2 weeks)

- **Dev A:** navigation shell, design tokens, `packages/ui` core components, a static month view rendering fixture data.
- **Dev B:** Supabase project, full schema migration, RLS policies, auth (magic link, Apple, Google), API skeleton generated from OpenAPI.
- **Dev C:** `packages/core` v0 — the RRULE expansion engine and the time-zone/DST layer, with the 200-case golden-file suite passing.

**Exit:** a user can sign up on device and see an empty, correctly-labelled calendar in their own time zone; recurrence tests are green in CI.

### P2 — The calendar works (≈4 weeks) — the critical phase

- **Dev A:** all views (FR-4), event editor, search, reminders, settings, offline states, dark mode.
- **Dev B:** local event CRUD through sync, PowerSync configured, client sync schema. *(Amended 2026-09-13, ADR-005: ICS import/export (FR-10) moved to P3.)* *(The client-side half of this line lives in `apps/mobile` and is Dev A's by directory — see PROJECT.md's open decision on this line, and issue #69.)*
- **Dev C:** conflict detection, free/busy computation, first version of the natural-language parser (FR-12).

**Exit:** the whole team uses Kairos as their only calendar for one week — dogfooding is the acceptance test — and NFR-1 and NFR-2 are measured and met on a mid-range Android device. **Do not start P3 until this holds. A beautiful solver on a mediocre calendar is a product nobody keeps.**

### P3 — External calendars (≈3 weeks)

- **Dev B (lead):** Google Calendar two-way sync, Microsoft Graph, CalDAV; incremental sync tokens; invitation send/receive via iTIP (FR-8); ICS import/export and remote feed subscription (FR-10, from P2 — ADR-005).
- **Dev A:** multi-account UI, per-calendar colour and visibility, per-event colour and tags (FR-13, ADR-006), sync status and error surfaces, conflict banners.
- **Dev C:** cross-provider deduplication and the event-identity rules that stop the same meeting appearing three times.

**Exit:** a user with Google, Outlook and iCloud accounts sees one coherent merged calendar, edits propagate both ways within 60 seconds, and a two-week soak test shows no duplicate or lost events. *(Amended 2026-09-28, ADR-016: P3 closed on the first two without the soak.)*

### P4 — The solver (≈4 weeks) — the differentiator

- **Dev C (lead):** OR-Tools CP-SAT model, hard and soft constraints, the objective functions, multiple ranked solutions, the explanation object, and the benchmark harness against synthetic fixtures.
- **Dev B:** job queue, solver orchestration, groups/memberships/resources API, roster bulk import (CSV).
- **Dev A:** Schedule Job creation wizard, constraint editor, solution comparison view. *(Amended 2026-09-29, ADR-018: the publishing flow moved to P5.)*

**Exit:** the synthetic 200-student exam-week fixture produces a valid, conflict-free schedule that a human coordinator judges usable, within NFR-4 timing. Run it past one real school or club before declaring the phase closed. *(Amended 2026-10-02, ADR-020: judged on `gimnazija-mock-matura.json`, a school built from public Matura data, by the team acting as coordinator; the real school or club moves to P7's closed beta.)*

### P5 — Coordination & sharing (≈3 weeks)

- **All three, first:** lightweight tasks with due dates on the calendar surface (FR-14, ADR-006) — schema and sync (Dev B), views (Dev A), tasks in D-4 free time (Dev C). If P5 cannot hold them, they go to `phase:P8+`.
- **Dev A:** the account-free availability grid (D-2) — mobile web first, sub-60-second completion, no login; schedule overlay UI (D-3); the publishing flow, on Dev B's published ICS feeds (ADR-018, from P4).
- **Dev B:** public link pages, published ICS feeds with versioning, notification service, invitation emails. *(Amended 2026-10-03, ADR-021: Dev B's part of the link pages is the public API behind them. The pages are routes in the Expo web target, built and hosted by Dev A.)*
- **Dev C:** availability aggregation, max-attendance objective, D-4 true free time, D-5 conflict radar.

**Exit:** an outsider with no account can respond to a link in under 60 seconds on a phone, and the coordinator can publish a schedule that a Google Calendar user subscribes to without installing anything.

### P6 — Monetisation & polish (≈3 weeks)

- **Dev B:** RevenueCat and Stripe, entitlement service, organisation admin console, the conversion funnel analytics.
- **Dev A:** paywall and upgrade flows, onboarding, widgets, Live Activity, Siri/Google Assistant "add event" intents and share-sheet capture (FR-11, ADR-006), full accessibility pass (NFR-6).
- **Dev C:** solver performance tuning, priority queue for paid tiers, natural-language parser hardening.

**Exit:** a purchase completes on iOS, Android and web, entitlements are honoured across devices, and a full accessibility audit passes. *(Amended 2026-10-17, ADR-035, #722: the audit runs no screen-reader pass.)*

### P7 — Beta and launch (≈3 weeks)

- Closed beta with at least one real school or club running an actual exam week or term timetable through the product.
- Store listings, screenshots, privacy manifests, data-safety declarations; App Store review is a known source of delay — submit early.
- Kairos on its own addresses: the web app and API on `justkairos.com` subdomains (#619, done 2026-10-11), and sign-in naming Kairos rather than the Supabase project — an auth custom domain plus verified Google and Microsoft branding, both weeks-long reviews, so start early (#620). *(Amended 2026-10-11: the spec named no address for the web release.)*
- The signed-in web app syncs like the phones: PowerSync's web SDK (`@powersync/web`, wa-sqlite in workers) replicating the same sync streams, with the cross-origin isolation headers the `web` service needs for it (#594). *(Amended 2026-10-23, the owner: the web target was built for the link pages (ADR-021) and kept its events on the device; a web release whose calendar shows none of the user's events isn't one.)*
- Load testing, error-budget review, runbooks, on-call rotation among three people.
- Fix only what beta reveals. Resist adding features; the deferred list in Section 5.3 exists for exactly this moment.

**Exit:** public release on both stores and the web, with the funnel instrumented and a support channel staffed.

### 10.1 Sequencing constraints

- **P2 gates everything.** The solver depends on `packages/core` free/busy logic being correct.
- P3 and P4 can overlap by roughly a week if Dev C is ahead — but only if the solver contract from P0 has not changed.
- P5 depends on P4 for the job model and on P3 for real availability data.
- Total: roughly 23 weeks of focused work. For a part-time team, multiply by whatever is honest rather than optimistic, and record the multiplier in `PROJECT.md`.

---

## 11. PROJECT.md and Working With an AI Assistant

The roadmap above is the plan; `PROJECT.md` is the state. It sits at the repository root, is updated at the end of every working session, and is the first thing any developer — or any AI assistant working alongside them — reads. It exists so that a developer returning after a week away, or an assistant starting a fresh session with no memory, can reconstruct exactly where things stand in under two minutes.

### 11.1 Rules for PROJECT.md

- **Update it at the end of every session, in the same pull request as the work.** A session that changes code but not `PROJECT.md` is incomplete.
- **It records state, not history.** Git holds the history. Keep it under roughly 150 lines; prune aggressively.
- **It never contradicts the SSD.** If reality has diverged from the spec, amend the spec in the same pull request and note the decision as an ADR.
- **Decisions go in `docs/adr/`, not here.** `PROJECT.md` links to them.

### 11.2 Template

```
# Kairos — Project State
Last updated: 2026-08-04 by Dev C

## Current phase
P4 — The solver.  Started 2026-07-22.  Target exit: 2026-08-19.
Exit criterion: synthetic 200-student exam fixture solves conflict-free
within NFR-4 timing, validated by a real coordinator.

## Where each stream stands
| Stream        | Owner | Status  | Now working on        | Blocked by     |
|---------------|-------|---------|-----------------------|----------------|
| Client        | Dev A | on tra… | #142 constraint editor| —              |
| Platform      | Dev B | ahead   | #151 roster CSV import| —              |
| Scheduling    | Dev C | at risk | #138 soft constraints | #151 (fixtures)|

## Next 3 issues per stream  (ordered — start at the top)
Client:     #142, #145, #147
Platform:   #151, #153, #156
Scheduling: #138, #140, #144

## Open decisions needing all three
- Should soft-constraint weights be user-editable or preset? → #139

## Contract changes since last phase boundary
- 2026-07-30  solver.schema.json v1.2: added `max_per_day` to participant

## Known problems / debt
- Month view drops frames on Android with >30 events/day → #133
- CalDAV sync fails against Fastmail with recurring exceptions → #129

## How to run everything
pnpm install && pnpm dev            # all apps + api + solver
pnpm test --filter core             # recurrence golden files
pnpm bench:solver                   # nightly benchmark, locally
```

### 11.3 CLAUDE.md — the assistant working agreement

A separate root file telling an AI assistant how to behave in this repository. It should be short and specific:

- **Start of session:** read `PROJECT.md`, then the relevant section of `docs/SSD.md`, then the issue being worked on. Do not begin coding before confirming the current phase and the stream boundary.
- **Stay inside one stream per session.** If a change requires touching another stream's directories, stop and open an issue instead.
- **Contracts are frozen mid-phase.** Changing `packages/contracts` or `packages/db/migrations` requires human sign-off from all three developers — never do it unprompted.
- **Write the test first for anything in `packages/core`.** That package is the correctness foundation for the whole product.
- **End of session:** update `PROJECT.md` (phase, status, next issues, new debt) and summarise what changed, what is unfinished, and what the next person should pick up first.
- **Never invent scope.** If something seems missing from the spec, say so rather than building it.

### 11.4 The session ritual

This is the pattern that makes the roadmap usable in practice. Each developer, at the start of a working session, does this:

1. Pull `main`. Read `PROJECT.md`.
2. Pick the top issue from their own stream's next-three list.
3. Say to their assistant, in effect: *"Read PROJECT.md and docs/SSD.md section 7. I am Dev A. Continue with issue #142."*
4. Work on one issue. Open the pull request. Update `PROJECT.md` in the same pull request.
5. If blocked for more than half a day, apply the escalation rule in Section 7.5.

---

## 12. Quality, Security & Risk

### 12.1 Testing strategy

| Layer | Approach | Owner |
|---|---|---|
| Domain logic | Unit tests, 90%+ coverage; 200+ golden-file recurrence and DST cases; property-based tests for availability algebra. | Dev C |
| Solver | Benchmark suite over synthetic fixtures, run nightly. Assert feasibility, timing, and score non-regression. | Dev C |
| API | Contract tests generated from OpenAPI; integration tests against an ephemeral Postgres. | Dev B |
| Sync | Scripted offline/online scenarios including conflicting edits on two devices and a two-week soak test against real providers. | Dev B |
| UI | Component tests plus Maestro end-to-end flows on one iOS and one Android simulator per merge. | Dev A |
| Manual | Weekly dogfooding by all three. Every bug found in dogfooding becomes an issue before the week ends. | All |

### 12.2 Security & privacy

- A calendar is among the most sensitive datasets a person holds — it reveals location, health appointments, relationships and employment. Treat it accordingly.
- Provider OAuth tokens encrypted at rest with a managed KMS key; never logged; never sent to the client.
- Row Level Security in Postgres as the primary authorisation boundary, with the API as a second layer, not the only one.
- Availability responses from non-account participants store a random token and a display label — no email required, no cross-linking to other data — and expire on a schedule (NFR-5).
- Free/busy sharing is the default for every group feature; sharing event contents is always explicit and revocable.
- Full data export and hard account deletion available in-app, satisfying GDPR portability and erasure obligations.
- A documented incident runbook before beta, not after.

### 12.3 Risk register

| Risk | Impact | Mitigation |
|---|---|---|
| Solver complexity absorbs the whole timeline | High | Timebox P4 strictly. A working solver for the exam-week case only is a complete v1.0; the club rota can be v1.1. Dev C benchmarks from P1 so difficulty is discovered early, not in week 16. |
| External calendar sync is harder than it looks | High | It always is. P3 is deliberately three weeks for what looks like one. Use provider sync tokens correctly, and soak-test for two weeks before trusting it. |
| Three-person team loses a member | High | Contracts-first design plus one shared language means streams are handoverable. Rotate the release role. No single person is the only one who can ship. |
| Baseline calendar is merely adequate | High | The P2 exit criterion is dogfooding, not issue closure. If the team does not want to use it, no differentiator will save it. |
| Subscription fatigue caps conversion | Medium | Generous free tier, low personal price, a lifetime option, and revenue weighted toward organisations (Section 9). |
| App Store review delays or rejects | Medium | Submit a skeleton build for review during P2 to surface metadata issues early. Sign in with Apple and privacy manifests handled in P1. |
| Scope creep from the deferred list | Medium | Section 5.3 exists to be pointed at. Anything not in it and not in the current phase goes to the backlog with a `phase:P8+` label. |
| Time-zone and DST bugs erode trust | Medium | NFR-3 golden-file suite in CI from P1. A calendar that is wrong once is uninstalled. |

### 12.4 Success metrics for v1.0

- **Retention:** 40% of users who create an account are still opening the app in week 4.
- **Core value:** 25% of active users have created or participated in at least one Schedule Job.
- **Viral loop:** each Schedule Job produces on average at least 1.5 new account creations from link participants.
- **Correctness:** fewer than 0.1% of synced events show a discrepancy against the source provider in the weekly audit.
- **Conversion:** 3–5% free-to-paid on individuals; at least three paying organisations within 90 days of launch.

### 12.5 Immediate next actions

1. Agree the three streams and assign A, B, C by name.
2. Create the repository and complete P0 in one shared working session — it is much faster together than apart.
3. Write ADR-001 and ADR-002 with the whole team present, so the framework and sync decisions are genuinely owned rather than inherited from this document.
4. Find one real school, club or team willing to be the P4 validation partner. Do this in week one; a real constraint set will reshape the solver design, and finding one later means rework.
5. Each developer installs three competitor apps and uses them for a week.
