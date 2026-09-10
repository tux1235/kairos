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
>
> **This file records _state_, not history.** Git holds the history — thirteen sittings of
> `Last updated:` narrative were pruned out of it on 2026-09-03 (see `git log PROJECT.md`).
> Do not add a session block on top; **edit the sections below to say what is true now.**

Last pruned: 2026-09-03. **Adding to this file is not free — if a section stops being true, delete
it.** Keep everything above `# Reference` under ~150 lines (CLAUDE.md §0).

---

## Current phase

**P1 — Skeleton & design system.** Started 2026-09-01; P0 closed the same day (`pnpm dev` brings
up mobile + web + API + solver on seeded data in one command). Dev A is already working P2 items.

**P1 exit:** a user can sign up on device and see an empty, correctly-labelled calendar in their
own time zone; recurrence tests green in CI.
→ Recurrence is **done** (Dev C's suite is on `main`, green). The calendar renders correctly
labelled, but in the _seeded_ user's zone on _fixture_ data. **Dev A's P1 build work is done; the
exit is cross-stream and waits on Dev B's auth** to supply the signed-in user's `home_tz`.

**P2 exit** (SSD §10, and it gates everything downstream) is _dogfooding_ — the whole team on
Kairos as their only calendar for a week, NFR-1/NFR-2 met on a mid-range Android — **not** issue
closure.

**Still open from P0:** GitHub labels/milestones + branch protection are not applied (`gh` is
authenticated as `tux1235`, so nothing blocks it); competitor research (3 apps each — human task);
ADR-001, ADR-002 and ADR-004 written but **not ratified**.

---

## Where each stream stands

| Stream     | Owner | Status                                                                       | Now working on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Blocked by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | ----- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client     | Dev A | **P2 in progress — NFR-1 passes; the silent alarm is built and unverified**  | **Run 3 cleared NFR-1 on the `preview` build** (cold start under 2s, 60fps on the 40-appointment day) and ticked sections 3, 4 and 6. The home zone is no longer a hardcoded constant. **The alarm was redirected by the owner and rebuilt silent** — it vibrates and plays nothing. **Next: run 4, which needs a build**                                                                                                                                                                                                                                                                                                                                                                                     | **The silent alarm is entirely unverified** — it is native and the channel id moved to `event-alarms-v3`. **Do Not Disturb still silences everything on One UI 8, and silence does not fix it.** `home_tz` from the account waits on `/v1/me`, which is **unmerged and unratified**. The NFR-9 failure strip is parked. iOS still waits on EAS iOS credentials — the Apple enrolment itself is confirmed active                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Platform   | Dev B | **P1 in progress — one fix merged, one reviewed and updated, one held back** | **~~#38~~ merged 2026-09-10**, closing finding 1 of Dev A's `#17` review. **[#57](https://github.com/tux1235/kairos/pull/57)** (`GET /v1/me`) got Dev A's review 2026-09-10 — not approved yet but not blocked: dropped `working_hours` from `User` (Dev A's finding — no schema, and the DB's per-weekday model doesn't match the client's single-range one; `home_tz` ships alone), added `format: uuid`/`format: email`, and closed the open question to **`404`** (Dev A's own argument: the server can't infer a sensible `home_tz`, only the client can — client-creates-the-row stands). Rebased onto current `main`. **[#39](https://github.com/tux1235/kairos/pull/39)** unchanged — still held back | **#57** now needs Dev C's sign-off too (two of three needed on a frozen `openapi.yaml` change) — Dev A's findings are addressed, not yet re-approved. **Per Dev A's review: merging #57 alone does not unblock Dev A's P1 exit** — `apps/mobile` has no auth session or HTTP client yet, so the chain is auth (Dev B, not started) → generated types (Dev B, blocked on this same sign-off) → a fetch in `HomeTimeZoneProvider` (Dev A, small, seam already there). #57 is the first link, not the last. **#39** needs Dev C's re-review (`packages/db/migrations` frozen — Dev C unassigned, nobody can give it yet) and a human with live credentials to apply `0002`+`0003`. Findings 2/3 of Dev A's `#17` review (undeclared `502`s, no `400` discriminator) still need a separate `openapi.yaml` change, not started. **Apple Developer enrolment confirmed active 2026-09-10.** |
| Scheduling | Dev C | **P1 done; P2 first pass on `main`, wiring question answered**               | Nothing blocking. [#31](https://github.com/tux1235/kairos/issues/31) resolved it: only the parser had a P2 caller and it is Dev A's build; the other two wait for P3/P4 by design                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | **Nothing** — but the queue is genuinely thin, which is a staffing question now rather than a blocked one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

**Dev A = `matija-tusek`, Dev B = `marko-majstorovic`. Dev C is unassigned.** `.github/CODEOWNERS`
still uses `@dev-a`/`@dev-b`/`@dev-c` placeholders, which assign nobody — which is why review is
never requested. See Open decisions.

---

## Next 3 issues per stream (ordered — start at the top)

_Not created on GitHub yet. These are the agreed next units of work._

**Client (Dev A)** — the shell, tokens, all six FR-4 views, the editor, the **Tension** world, the
wheels, event persistence, the picker plane, the FR-12 parse **and its undo**, search (FR-7),
**all of FR-15**, **FR-6's first clause** and **NFR-9's visible failure** are done; the review owed
to Dev B is delivered; the last device pass is through with its one defect closed. `DESIGN.md`
holds the reasoning for each surface.

**Dev A's own SSD §10 P2 line is now built.** What is left on it is not code: nothing added since
2026-09-03 has been seen on hardware, and that needs an EAS rebuild before it can be.

**FR-6 landed 2026-09-08, three of its four clauses deferred.** An event carries a set of alerts
(signed minutes before its start, one unit for both kinds of event), ticked on a list that opens
on the editor's existing docked plane; a new one starts from the FR-15 defaults, which are what
completed FR-15. `RemindersProvider` cancels everything and re-lays the soonest 60 on every
change (iOS keeps 64 and drops the wrong end). `expo-notifications` is Dev A's first native
module; `notifications.web.ts` keeps it out of the web bundle, verified against the export.
**Deferred for reasons, not for time**, each with an issue and each needing a phase (see Open
decisions): [#42](https://github.com/tux1235/kairos/issues/42) quiet hours wants a product answer
to what an alert inside the window does; [#43](https://github.com/tux1235/kairos/issues/43)
arrival alerts want a geocoder and a background-location permission;
[#44](https://github.com/tux1235/kairos/issues/44) a daily agenda push wants its text at fire
time, which a local notification cannot do and which is Dev B's P5 notification service.

**NFR-9 landed 2026-09-09, and it closed the FR-12 undo with it.** `Notice` is one component in
two configurations, which is what the debt register meant by designing them once: a sentence, a
quiet button and the 2dp rod, differing only in ink and in who owns the lifetime. The **failure**
is hosted at the shell above the tab bar (`NoticeProvider` above the three stores, `NoticeHost`
inside the theme — a provider above `AppearanceProvider` has no palette to draw with), persists
until a retry succeeds, and **retries what the store holds now rather than the payload that
failed**, so an event deleted after the failure is not resurrected. `writeEvents`,
`writeSettings` and `writeAppearance` return `false` instead of swallowing. The **undo** sits on
the editor sheet's new `notice` slot and lasts exactly as long as the parse is the last thing
that happened — derived, not timed, so it can never discard a later edit. Direction through
Impeccable `shape`; the owner took all three decisions.

**Runs 1 and 2 of the device pass (2026-09-09) are history now that run 3 has landed** — six
findings, all closed: the inexact-alarm defect (`USE_EXACT_ALARM`/`SCHEDULE_EXACT_ALARM`, since
verified), the editor plane leaking between events, dark as a hard default, `None` as a row of
the alert list, a week column header opening its day, and `#49` taken off the shelf. `git log`
holds the detail. **One decision from them still binds:** `#49` is `[P2]` by the owner's
instruction and is **not in FR-6** (SSD §5.1) — a decision taken, not a requirement discovered,
recorded here so the SSD and the board do not disagree about what P2 contains.

**The alarm landed 2026-09-09 (#49), and it is one switch and one channel.** An event carries an
`alarm` flag beside its alerts — **one flag over the whole set**, because "I cannot miss this"
is a fact about the event and somebody who wants one alert to sound and another to whisper is
describing two events. It is a `Switch` on the alerts plane, below the list and deliberately not
in it (`DESIGN.md` says why), and the row behind names it first: `Alarm, 10 minutes before +1`.
Never said of an empty set. Three things are worth knowing before anyone touches this again:

- **An Android channel is immutable once created**, so an alarm cannot be the alert channel
  turned up — importance, sound and audio attributes are fixed at creation and every later
  edit is ignored **in silence**, the same failure class as the inexact-alarm bug. Alarms
  therefore have a channel of their own, created only when the calendar actually contains one.
  It is **`event-alarms-v2`**, and the `-v2` is not decoration: run 2 found the first channel
  baked with the wrong sound, and Android restores a _deleted_ channel's settings when one of the
  same id is made again — so correcting a channel means retiring its id. `notifications.ts`
  deletes `event-alarms` on the way, or the phone keeps two rows called `Event alarms`, one inert.
  The id is load-bearing: it is what the Settings row's intent names.
- **What makes it an alarm is the audio stream, not the volume — and on One UI that alone did
  not carry it through Do Not Disturb.** Run 2 read the channel back off a Galaxy S24 on Android
  16 and Android held exactly what was asked for: `usage: 4` (ALARM), `contentType: 4`,
  importance `7` (MAX), the vibration pattern entry for entry. DND silenced it anyway. **The note
  that used to stand here — that DND's default policy allows alarms — is disproven on One UI 8**
  and is not something to design on. `bypassDnd` is still not set: it needs a special access
  granted on a system screen and is ignored in silence without it. Whether to ask for that access
  is an open question, and the free check comes first — whether Alarms is an allowed DND
  exception on that phone at all.
- **The alarm's sound is the phone's, and creating that channel is native.** `expo-notifications`
  can set every field of a channel except a system sound: `SoundResolver.resolve` returns a
  `res/raw` resource of the app's own, or `DEFAULT_NOTIFICATION_URI` when `sound` is absent. So
  the first alarm build rang with the **notification chime** while reporting a perfectly
  configured alarm channel — nothing threw, and the readout is the only reason anyone knows.
  **`apps/mobile/modules/alarm-channel` is the repo's first native module**, Android only, and it
  exists for that one field: it creates the channel with `Settings.System.DEFAULT_ALARM_ALERT_URI`,
  an indirection that follows whatever the owner has set as their alarm rather than a tone we
  ship. It is `requireOptionalNativeModule`, so iOS and the browser get `null` rather than a
  throw at import, and `test/alarm-channel.ts` stubs it for the harness — `expo` wants `__DEV__`
  the moment it is imported, which took nine of thirteen suites down before the stub existed.
  Above it nothing changed: Settings still carries **one row that reads a place rather than a
  value**: `Alarm sound` → `In the phone's settings` → `Open`, which sends
  `android.settings.CHANNEL_NOTIFICATION_SETTINGS` and **creates the channel on the way**, since
  it is made lazily and a phone that has never held an alarm has nothing for Android to show.
  Absent where there is no such screen (iOS files by category; a browser has neither).
  The intent has to name the application id, which is written out in `notifications.ts` rather
  than read from `expo-constants` — same `__DEV__` problem — and `app-identity.test.ts` fails if
  it ever drifts from `app.json`.

## The alarm, redirected and rebuilt (2026-09-10)

**Run 3's verdict on `#49` was not "the fix failed" but "this is not what an alarm should be."**
The owner asked for the phone's own alarm app, opened with the event's title; failing that, for
vibration and no sound. **The first is not reachable and the second is now built.**

Why the first is out, established rather than assumed:

- **`AlarmClock.ACTION_SET_ALARM` does create a real entry in the phone's clock app** with
  `EXTRA_MESSAGE` carrying the title. But its extras are `EXTRA_HOUR`/`EXTRA_MINUTES` only —
  **there is no date** — so it fires at the next occurrence of a time of day and **cannot
  schedule an event more than ~24h out**. And **an app cannot cancel an alarm it created**, which
  `RemindersProvider`'s cancel-and-replace requires; deleting an event would strand an alarm in
  the owner's clock app. Viable as a button a person presses, not as the mechanism.
- **A full-screen intent is what "opens like an alarm app" means** — our own screen over the lock
  screen. `USE_FULL_SCREEN_INTENT` is granted by default only to calling and alarm apps, and
  since 22 Jan 2025 Play revokes it from apps outside that profile, **a calendar being the
  reported casualty**. A native activity and a Play Console declaration on top.

**What shipped: an alarm vibrates and plays nothing.** Six half-second pulses, unchanged.
`AlarmChannelModule.kt` sets the channel's sound to `null` and **keeps the `USAGE_ALARM` audio
attributes**, which is also the only reason the module is still native — `expo-notifications`
reads a null `sound` as silence from JavaScript but omits `audioAttributes` from
`NotificationChannelInput` entirely, and `USAGE_ALARM` is what Do Not Disturb policy reads.
**If that ever stops being worth a native module, the whole directory can go.**

**The channel id is `event-alarms-v3`, and two dead ids are now deleted on the way** —
`event-alarms` (the notification chime) and `event-alarms-v2` (the alarm tone). A channel is
immutable and Android restores a deleted id's settings when one returns, so **each change to what
an alarm _is_ costs an id**, and every retired id must keep being deleted or the phone shows two
or three rows called `Event alarms`, all but one inert.

**Settings says so, through Impeccable `clarify`.** The row was `Alarm sound` → `In the phone's
settings`; it is now **`Alarm` → `Vibration, no sound`**, keeping the quiet `Open`. The old row
named a _place_ because the sound was the phone's and Kairos did not hold it — that argument went
with the sound. Somebody who ticks Alarm expecting a noise has to learn it here and not at 07:00.
`DESIGN.md` carries the reasoning; the plumbing renamed with it
(`canOpenAlarmSettings`, `openAlarmChannelSettings`).

⚠️ **None of this is verified on hardware, and it is native** — the channel id changed again, so
run 4 needs a build. **Nothing here answers Do Not Disturb.** The free check still comes first:
whether Alarms is an allowed DND exception on that phone at all (Samsung → Notifications → Do not
disturb), before `bypassDnd` and its special-access grant are worth costing.

1. `[P2][FR-6]` **Run 4 of the device pass, on a new build.** The silent alarm is built and
   **entirely unverified** — it is native and the channel id changed again, so nothing on the
   shelf can show it. Section 1 of the checklist carries its lines, and **DND is still
   unanswered**. Last thing between P2 and its exit criterion, with the parked NFR-9 strip.
   The checklist is [The device pass](#the-device-pass--dev-as-p2-checklist).
2. `[P1][FR-4]` **Wire `home_tz` to the account** once `/v1/me` is ratified and a session exists
   to call it with. The client half is built; this is a fetch and a piece of state inside one
   provider, and **no consumer moves**. Blocked on the sign-off conversation, not on Dev A.
3. `[P2]` **The failure strip (NFR-9) is still unwitnessed** and parked. It needs a throwaway
   build with a temporary throw in `writeEvents`. The device pass is not clean while it is open.

**Platform (Dev B)**

1. `[P1][FR-1]` **Auth.** Supabase project is live (`izeepfiekmtttktvrqvp.supabase.co`); magic link
   and Google both confirmed working; `SUPABASE_URL`/`SUPABASE_ANON_KEY` feed `/health`. **`GET
/v1/me` on [#57](https://github.com/tux1235/kairos/pull/57)**, reviewed by Dev A 2026-09-10 and
   updated in response: `working_hours` **dropped** from `User` (the DB's per-weekday model and
   the client's single-range one are different shapes, not different encodings of one —
   `home_tz`, `email`, `display_name`, `tier` ship alone), `id`/`email` now carry `format:
uuid`/`format: email`, and the open 404-vs-auto-create question is **closed to `404`** — Dev A's
   review supplied the reason `services/api` couldn't: only the client knows the device's zone at
   sign-up, the server would hand back the column default (`'UTC'`) confidently wrong. Rebased onto
   current `main`. CI green, **still not merged** — needs Dev C's sign-off too (frozen
   `openapi.yaml`), and per Dev A's review, merging it alone does not close this line: `apps/mobile`
   has no auth session or HTTP client yet, so the remaining chain is auth (below, not started) then
   generated types then a fetch inside `HomeTimeZoneProvider` (Dev A, small). Apple Sign-In itself
   is client work (`apps/mobile`, Dev A's stream) — Supabase's Apple provider is configured and
   **the enrolment is confirmed active (2026-09-10)**, so nothing server-side blocks it now.
2. `[P1][NFR-10]` **Apply `0002_rls_policies.sql` + `0003_participant_rsvp_trigger.sql` to the
   live project.** The column-level gap Dev C flagged in `0002` now has a fix —
   [#39](https://github.com/tux1235/kairos/pull/39), additive, CI green — but still needs Dev C's
   re-review before sign-off, and a human with live credentials to apply both.
3. `[P1]` **Generate API types from `openapi.yaml`.** Its output lands in
   `packages/contracts/src/types.ts`, a frozen surface — so it waits for the same sign-off the
   contract requires rather than being built unprompted. (The other half of this line, the
   breaking-change diff, is done and in CI.)

**Scheduling (Dev C)** — all three P2 items have a first pass on `main`, test-first and fully
covered. **The wiring question is answered** ([#31](https://github.com/tux1235/kairos/issues/31),
Dev A, 2026-09-07), and the answer is that two of the three were never P2 work.

1. `[P2]` ~~**Wire all three into a caller.**~~ **Answered.** Only `parseEventText` has a P2
   caller, and it is Dev A's build. `detectConflicts` surfaces as conflict banners at **P3**;
   `computeBusyIntervals` feeds the **solver at P4** (SSD §10: "the solver depends on
   `packages/core` free/busy logic being correct"). **Both are correct as they stand and are
   waiting for their phase, not for a caller** — a different thing from being unwired.
2. `[P2]` **Both deferred product questions resolved, and both to what is already built.**
   All-day never conflicts and is never busy; a bare weekday/time correctly does not default,
   because the caller holds the missing half. Two optional non-blocking follow-ups: record those
   in the module headers, and widen `BusyEvent` with `busyStatus?: 'busy' | 'free'` (absent =
   busy) — a `'free'` event should neither conflict nor be busy, and widening later costs more.
3. `[P4 prep]` The school fixture's infeasibility under the P0 greedy placer is a ready-made
   CP-SAT regression case. **Not started** — P4 doesn't open until the P2 dogfood exit holds.
   **Now effectively the top of Dev C's queue**, which is P4 prep during P2: worth a team word on
   whether Dev C should take P2 work outside their stream instead.

---

## Open decisions needing all three

- **⚠️ Enforce the frozen-surface rule or drop it.** Two merges have bypassed it —
  `0002_rls_policies.sql` and #17's `openapi.yaml` — so it is a pattern, not an accident. Nothing
  is wrong with either change; the point is that nobody checked. **Assign A/B/C by name in
  `.github/CODEOWNERS`** (the placeholders assign nobody) and turn on branch protection requiring
  CODEOWNERS review for `packages/contracts` and `packages/db/migrations`. Minutes of work, and
  the only thing that will make the rule true.
- **⚠️ iOS still cannot be run — Apple Developer enrolment is confirmed active (2026-09-10), but
  nothing has used it yet.** The repo is on Expo SDK 57; Expo Go ships SDK 54, so Expo Go is out
  for everyone (confirmed end to end on an iPhone 17 — the network was ruled out first). Android is
  answered: an EAS dev build works and Kairos runs on a phone. **The enrolment blocker is gone**,
  but an iOS EAS build still needs Team ID + App Store Connect API key wired into `eas credentials`
  (Dev A's stream) before a device pass can happen — that's the next concrete step, not a second
  payment or wait. The alternatives to enrolment itself, now moot, were a monorepo-wide SDK 54
  downgrade (drags RN 0.86 → ~0.81, disturbs Reanimated 4 and the New Architecture) or staying on
  web, which can never exercise native touch, Dynamic Type or real gestures. **Also worth settling:
  was SDK 57 chosen, or is it just what the scaffold produced?** Either answer deserves an ADR.
- **⚠️ Ratify or reverse `.claude/settings.json` — Dev A decided it alone.** It declares the
  `pbakaus/impeccable` marketplace and enables the plugin, so B and C are prompted to trust a
  third-party plugin that brings 2 harness hooks and 4 agents into their sessions. That is a real
  change to someone else's tooling. Opt out per-person in `.claude/settings.local.json`
  (gitignored). No version pin is possible — the marketplace tracks `main` and publishes no tags.
- **⚠️ The typeface for _Tension_.** The build falls through to the platform sans, so it renders
  as SF / Roboto / browser default — three faces where `PRODUCT.md` commits to one design
  language. Self-hosting is a licensing commitment for the whole team. **The single largest thing
  between the client and its craft ceiling**, and the one item the Impeccable finish review left
  at `fix`. Decide face and licence together; it is then a one-file change plus an asset.
- **Which phase takes FR-6's other three clauses.** Quiet hours, location-based arrival alerts
  and the daily agenda push are in the SSD's FR-6 and are not in the build, each blocked on
  something real rather than on effort (see the debt register). They are not P8+ backlog fodder —
  they are named requirements — so they need a phase and an owner. Two of the three are arguably
  not Dev A's at all: a geocoder is a service, and the daily push is the notification service the
  SSD already gives Dev B at P5.
- **What `all_day` means on the wire.** The contract says `all_day: boolean` and nothing about
  what `start_utc`/`end_utc` mean when it is true — midnight in `tz`, date-only, inclusive end?
  `packages/core`'s `availability.ts` already drops all-day events from busy intervals, which is
  one answer nobody ratified, and Dev C's second P2 item is the same question from the other end.
  The answer belongs in `openapi.yaml`, or Dev A renders one reading and Dev C computes another.
- **Ratify ADR-001, ADR-002, ADR-004.** ADR-004 commits the team to one component tree for mobile
  and web.
- Find one real school / club / team as the P4 validation partner (week one).
- Record the part-time effort multiplier against the SSD's ~23 focused weeks.
- Keep the hand-rolled `Intl` time layer, or adopt Temporal / Luxon.

---

## Contract changes since last phase boundary

_Pre-P1 entries pruned: `solver.schema.json` v1.0.0, `openapi.yaml` v0.1.0 and `0001_init.sql`
were created at P0 and are unchanged._

- **`packages/db/migrations/0002_rls_policies.sql`** — RLS + ownership policies for all six
  tables, additive-only, **not applied to the live project**. **Dev C reviewed 2026-09-03 — not
  clean.** `participant_update_organiser_or_self_rsvp` restricts _which rows_ a non-organiser can
  touch, not _which columns_ (RLS can't express that) — despite the comment above it, a
  participant can `UPDATE` their own row's `role` or `event_id`, not just `rsvp_status`. Not
  reachable through the API yet (no participant write endpoint), but RLS is supposed to hold on
  its own (SSD §12.2). **Fix drafted:** `0003_participant_rsvp_trigger.sql`, additive, a
  `before update` trigger rejecting a non-organiser self-update touching anything but
  `rsvp_status` — [PR #39](https://github.com/tux1235/kairos/pull/39), CI green, **still needs
  Dev C's re-review to close the gap they flagged**, then a human to apply `0002`+`0003` live.
- **`packages/contracts/openapi.yaml`** gained `POST /v1/events`, `PATCH`/`DELETE /v1/events/{id}`
  and `EventInput`/`EventPatch` (#17); `GET /v1/calendars` and `GET /v1/events` gained a `401`
  path. **Both halves of the sign-off are now in, and they disagree — read both.**
  **Dev C, 2026-09-03 — clean.** Types line up with `packages/core`'s UTC+IANA-`tz` model;
  `busy_status` round-trips but nothing reads it yet (Dev C item 1 above).
  **Dev A, 2026-09-03 — approves the shape, asks for three changes** before the client generates
  types against it; 13 findings on the PR rather than repeated here
  ([#17](https://github.com/tux1235/kairos/pull/17#issuecomment-5530295803)).
  They disagree because they looked at different things and neither is wrong — Dev C at the
  schemas against `packages/core`, Dev A at the contract against the API and `0001_init.sql`,
  where a reproduced `PATCH` bug and three undeclared status codes live (see debt). **A frozen
  surface can be clean at the schema level and still not describe what ships.**
- **`packages/contracts/openapi.yaml`** gains `GET /v1/me` and a `User` schema (mirrors
  `app_user`, minus `working_hours`) — **proposed, not merged.**
  [PR #57](https://github.com/tux1235/kairos/pull/57), additive (breaking-change diff passes
  clean). **Dev A, 2026-09-10 — not approved, one blocking finding, addressed in the same PR:**
  `working_hours` as an unconstrained `object` generates as `Record<string, unknown>` client-side
  and, worse, the DB's per-weekday-array model (`0001_init.sql`) and `packages/ui`'s single-range
  `WorkingHours` (`working-hours.ts`, FR-15) are different shapes, not different encodings of
  one — freezing either into the contract now would be premature. **Dropped from `User`**; `home_tz`
  ships alone, `working_hours` returns when the two models are reconciled (needs an issue, Dev A's
  side). Also added `format: uuid`/`format: email` (Dev A, cheap, while the file was open). The
  open 404-vs-auto-create question is **closed, to `404`** — Dev A's review supplied the argument:
  the server would hand back the column default (`'UTC'`) as a confident wrong answer; only the
  client knows the device's zone at sign-up, so client-creates-the-row (`0002`'s own design) stays
  right. **Still needs Dev C's sign-off** — two of three in, not three of three.

---

# Reference

> Everything below this line is **reference**: standing rules, the debt register, what is verified,
> and the per-dev roadmaps mirroring SSD §7 and §10. It changes when the facts change, not every
> session. **The _state_ above the line is what gets pruned** and is what a returning developer
> reads first — keep it tight; this can be longer. Phase durations are focused-work estimates.

## How to run everything

```
pnpm install && pnpm solver:setup   # one-off; the solver needs a Python 3.11+ venv
pnpm dev                            # all four: expo :8081 (mobile + web), api :3001, solver :8000
pnpm verify                         # format + lint + typecheck + test (what CI runs)
pnpm --filter @kairos/mobile build:web   # bundle + statically render the web target (CI runs this)
pnpm --filter @kairos/core test          # time-zone golden files (NFR-3) + coverage gate
```

---

## Verified green

**1040 tests, all passing** (`pnpm verify` = format + lint + typecheck + test; 10/10 turbo tasks).

| Package              | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/core`      | 346   | Time-zone/DST goldens, the RRULE engine, the 200+-case RFC 5545 suite (NFR-3's gate), civil dates, conflict detection/free-busy, the NL parser. 100% stmt/branch (98% until 2026-09-03 — closed the 5th-ordinal-BYDAY-doesn't-exist skip and the WKST/UNTIL parse-error paths). NFR-8's gate is 90%.                                                                                                                                                                                                                                                                                                                                       |
| `packages/ui`        | 428   | **All six FR-4 views** — the agenda and year builders test-first, full-density month, the switcher plane — plus week-start, the ISO week-number gutter and the working-hours interval (FR-15), **the alert model, the alert list and the default-alert sheet (FR-6)**, a11y, **both benches**, theme, the editor and its docked picker plane, the wheels, the 44dp hit test, the FR-12 parse **and taking it back**, **the `Notice` in both configurations (NFR-9)**, **the alert list's `None` row**, **a column header that opens its day**, **what the editor forgets between events**, **an alert that is an alarm (#49)** and search. |
| `apps/mobile`        | 155   | The calendar screen: which view opens, the six-view switcher, paging by day/3 days/week/month/year, the edit loop, month → day, year → month, the search loop over the shell's one store, every FR-15 control, **what reaches the notification system and when (FR-6)**, **a write that failed and the retry that lands it (NFR-9)**, **which channel an alarm is posted to (#49)**, and **what survives a relaunch — the calendar, its alerts, the appearance choice and the settings**.                                                                                                                                                  |
| `services/solver`    | 39    | Contract parity with TS, `/validate` conflict codes, placement rules, job lifecycle, the `[P4 prep]` benchmark fixtures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packages/db`        | 38    | Migration hygiene (additive-only, `timestamptz`-only), RLS coverage, seed integrity.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `services/api`       | 24    | Routes, range validation, degraded health (solver and Supabase), 502 when the solver is down.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `packages/contracts` | 10    | Schema compiles, fixtures validate, OpenAPI parses, `operationId`s unique.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**The web bundle is a CI step.** `pnpm test` never bundles, so a Metro-level break would go green
without it. CI also runs the OpenAPI breaking-change diff on any `openapi.yaml` change.

**Two environment gotchas that read as a broken `main` and are not:**

- **Run `pnpm install` after pulling.** New dependencies (`@supabase/supabase-js`,
  `@react-native-async-storage/async-storage`) make the owning package's whole suite fail to load
  with `Failed to load url …`. This has bitten on three pulls; try it first, not last.
- **A stale `apps/mobile/.expo/types/router.d.ts` fails `typecheck` on any new route.** It is
  generated, gitignored and **not regenerated by `expo start` or `build:web` on this machine**,
  so after adding a screen under `app/` it still lists the old routes and `router.push('/new')`
  is a type error against a route that demonstrably exists (the web export renders it). Delete
  the file: with none present the typed-route helper falls back, which is also the state CI is
  in, since `.expo/` never reaches it. Cost of the fallback: typed routes stop being checked
  locally until something regenerates them.
- **`pnpm format:check` fails on any checkout made before `.gitattributes` landed** (~86 files).
  Git stores LF but `eol=lf` governs future checkouts only. Fix is `pnpm format`, which leaves
  `git diff` clean. It is **per-checkout**, not fixed once.

Clone **outside OneDrive** — the OneDrive pnpm store path breaks `apps/mobile`'s resolution of
`react-native-safe-area-context`.

---

## Known problems / debt

**Correctness and product gaps**

- **⚠️ Do Not Disturb silences the alarm on One UI 8, and there is no answer yet.** Run 2 read
  the channel back off a Galaxy S24 / Android 16: `usage: ALARM` and `MAX` importance are both
  present and DND suppressed the alert anyway — no sound, no vibration. The design note that said
  `AndroidAudioUsage.ALARM` carries an alarm through DND's default policy is **disproven on this
  phone** and has been corrected above. Two things stand between here and a fix, in order:
  (1) check whether **Alarms is an allowed DND exception** on that phone at all — free, and it may
  end the matter; (2) if it is allowed and still silent, the only lever `expo-notifications`
  leaves is `bypassDnd`, which needs the `ACCESS_NOTIFICATION_POLICY` special access granted on a
  system screen. That is a permission flow and a decision, not a fix — it is not in FR-6 and it is
  not built. **`expo-notifications` cannot set `Notification.CATEGORY_ALARM`**, which would be the
  other lever: its `categoryIdentifier` is the action-button category, a different thing, and the
  Android content builders never call `setCategory`.
- **`edgeToEdgeEnabled` in `app.json` is a dead option.** `expo prebuild` warns that Android 16
  makes edge-to-edge mandatory and the customisation is gone. Harmless today — it is ignored, not
  wrong — but it is noise in the one file that declares the app, and the owner's own device is on
  Android 16. One line to remove, left alone here because it is nothing to do with #49.

- **The view switcher costs a tap that the segmented control did not.** Six named views do not fit
  a control row at 390dp, so the row discloses a plane; Day↔Week, the flip people make most, is
  now two presses instead of one. It was chosen with that price named (the owner picked it over a
  wrapping control, a scrolling one, and a `More` bucket). **This is a dogfood question, not a
  bug** — if the week's use says otherwise, the cheapest answer is a swipe between adjacent views
  on the grid body, not a return to six cells.
- **Month density is on the view plane and not in Settings, and that is now a stated decision
  rather than an omission.** `settings.tsx` says so in its own header, and a test asserts the word
  does not appear on the screen. If it is ever wanted in both places it must be one stored value
  with two disclosures, never two independent controls — the appearance setting has already been
  through exactly that mistake once.
- **⚠️ No alert has ever been delivered by a phone, and the dev build on the shelf cannot deliver
  one.** `expo-notifications` is the first native module in `apps/mobile`, so the existing EAS
  `development` build predates it and **a rebuild is needed before any of this is observable**;
  iOS is unreachable until the Apple enrolment, as ever. Everything below the platform call is
  covered — the plan, the cancel-and-replace, the permission states — but the call itself is
  stubbed in every test, so **the whole delivery path is unwitnessed**: whether a scheduled
  notification actually arrives, what the Android channel looks like in the system settings, and
  what the icon is. On the icon specifically: no `expo-notifications` config plugin was added to
  `app.json`, so Android will use its own default rather than a drawn mark — correct for now (the
  product has no icon set, DESIGN.md), and a thing to look at rather than to be surprised by.
- **⚠️ Alerts depend on a permission that `app.json` alone does not obviously imply, and the
  failure mode is silent.** `expo-notifications` picks its Android alarm in
  `ExpoSchedulingDelegate.setupAlarm`: `setExactAndAllowWhileIdle` when
  `alarmManager.canScheduleExactAlarms()` holds, and **`setAndAllowWhileIdle` otherwise** — an
  inexact alarm Android batches and, in Doze, rate-limits to roughly one per app per ~9 minutes.
  Nothing throws and nothing logs; alerts simply arrive late or not at all, which is how this
  survived to the device pass. `USE_EXACT_ALARM` and `SCHEDULE_EXACT_ALARM` are now declared
  under `android.permissions`. **Two things follow.** The config plugin does _not_ control this —
  its props are icon, colour, defaultChannel and sounds only, so adding the plugin would not have
  helped. And **~~`SCHEDULE_EXACT_ALARM` should carry `android:maxSdkVersion="32"`~~ — done.**
  On 33+ `USE_EXACT_ALARM` supersedes it and Play reviews the older one. `app.json`'s array
  cannot express an attribute, so `apps/mobile/plugins/with-exact-alarm-max-sdk.js` edits the
  generated manifest. It only _constrains_ the permission and never adds it, so `app.json` stays
  the one place permissions are declared. Its pure half is unit-tested — putting the attribute on
  the wrong element is silent, since the manifest is still valid and the app still installs — and
  the whole plugin was verified through `expo config --type introspect`: `SCHEDULE_EXACT_ALARM`
  comes out capped at 32, `USE_EXACT_ALARM` unbounded.
- **~~NFR-1 is measured and failing~~ — cleared on device-pass run 3 (2026-09-10).** The ~5s
  cold start was the EAS _development_ build's, exactly as this entry predicted: unminified JS
  and dev-mode React, not the build the target is written against. The real number is **under
  2s**, and view switching holds **60fps on the 40-appointment day**. The three serialised
  storage reads stay as they are — they cost less than the budget, so there is nothing here to
  unpick. Measured on the `preview` build, so it is the fair number and it stands.
- **⚠️ An alarm (#49) is Android-only in practice, and nothing on screen says so.** iOS has no
  supported way to sound through Do Not Disturb without the **critical-alert entitlement Apple
  grants case by case**, so the flag is stored and simply does nothing there. That is a
  `PRODUCT.md` tension — one design language across targets — parked rather than resolved
  because **iOS cannot be run at all** until the Apple enrolment, so there is no honest way to
  see what the gap looks like. Decide the copy when iOS is reachable, not before.
- **Alerts never fire on the web target, by design.** A browser can only raise a notification
  while the page is open, or through a service worker and a push server the client does not have —
  which is Dev B's notification service at P5. `notifications.web.ts` is a no-op and the Settings
  screen says so in words. Verified absent from the export: `expo-notifications` does not appear
  in the web bundle at all.
- **The week-number gutter and the alert list have been measured, never seen.** 26dp fixed against
  seven flexed columns is 52dp a cell at 390dp instead of 55dp, and a test pins both numbers; jsdom
  lays nothing out, so how a 52dp cell reads with a collar, a date and a chip in it is a device-pass
  question. Same for the working-hours sheet — two 220dp wheel columns side by side on a 390dp
  phone — and for the alert list, whose eight 44dp rows are capped at a wheel's 220dp and scroll:
  arithmetic here, a finger there.
- **Three storage reads still gate a cold start, one behind another** — appearance, then
  settings, then the calendar — because each provider draws nothing until its own read lands.
  Each gate has a reason (the wrong bench, the wrong Monday, an overwritten calendar), and run 3
  measured the whole cold start under 2s with all three in place, so **the cost is real but
  affordable and none of them is being unpicked**. `RemindersProvider` and `HomeTimeZoneProvider`
  deliberately add no fourth and fifth: the first reads the OS permission after the shell is up,
  and the second resolves `Intl` synchronously.
- **The agenda's window is the anchored month.** A list view's natural shape is continuous, and
  this one stops at a month boundary so the pager, the Today button and the header reading keep
  the meaning they have for the month view. It is the honest trade of a bounded list; whether it
  is the right one is a dogfood question.
- **The year view is a navigation surface, not a complete rendering.** A cell says whether a day is
  spoken for and never how much, and its mini-months carry no weekday header — at 20dp a cell has
  no room for either. Both are deliberate; both are places a reader can be surprised.
- **`time-grid.ts` keeps a private `compareEvents` while `month-grid.ts` now exports
  `compareGridEvents` for the agenda to share.** They differ legitimately (the time grid files
  all-day into its own band, so it has no all-day-first clause), but the two will drift if the
  tie-break ever changes. Not touched here — it is working code outside this change.

- **~~`PATCH /v1/events/{id}` accepts a one-sided `end_utc`~~ — done, merged 2026-09-10 ([#38](https://github.com/tux1235/kairos/pull/38)).**
  `validateEventPatch` used to compare start against end only when both were in the body, so
  patching one was unchecked and the row silently dropped out of its own `overlapsRange` window;
  the Supabase store also threw an undeclared `502` on the DB's `23514` check-constraint instead
  of a `400`. Both stores now validate the _merged_ record and return the same `invalid_range` →
  `400` `POST` already used. No `openapi.yaml` change needed. From Dev A's `#17` review.
- **~~The FR-12 sentence parse has no undo~~ — done.** The editor sheet offers `Undo` on a
  `Notice` in its new docked slot, restoring all five rows the parse overwrote. The offer stands
  only while the parsed draft is still the one on screen, so it can never discard a later edit,
  and the sentence stays consumed afterwards — undo means the parse was not wanted, so the next
  blur must not simply do it again. **Not witnessed on a phone.**
- **Issue for Dev C: `nl-parser.ts`'s module header does not describe what it does on a partial
  parse.** It says an unrecognised input "is returned untouched as the title", but the trailing
  `at <place>` rule runs whether or not a date and time were found — so "lunch at Franck" comes
  back as title `lunch` + location `Franck` with no `startMs`. The client is unaffected (it
  applies nothing without a `startMs`, which is #31's rule), so this is a doc/contract fix in
  someone else's package, not a defect here.
- **~~A failed storage write is silent~~ — done.** All three writes return `false` rather than
  swallowing, and the shell states the failure above the tab bar with a `Retry` that writes the
  store's current state. Two things are worth knowing. **The strip is anchored at
  `TAB_BAR_HEIGHT + insets.bottom`**, so on the search screen — where the bar stands down — it
  floats ~58dp above the bottom edge rather than sitting on it; **item 2 on the device-pass
  checklist**, a judgement call rather than a defect. And **only device storage reports**: when the sync layer arrives it is the second
  caller NFR-9 names, and it reports through the same `NoticeProvider` rather than a new surface.
- **The stored calendar is a JSON blob, which is not what ADR-002 says the client's store is.**
  ADR-002 names local SQLite (WatermelonDB) with PowerSync reconciling. The blob is deliberate — a
  schema for a sync engine that is not here would be a guess — and the interface
  (`save`/`remove`/`find`) is what survives the swap. Re-read ADR-002 when sync actually starts.
- **~~The appearance choice does not survive a restart~~ — done.** `AppearanceProvider`
  (`apps/mobile/src/appearance.tsx`) reads it off the device and hands it to `ThemeProvider` as
  `initial`; the provider reports a new choice through `onPreferenceChange` and still holds no
  storage of its own. Verified through a real browser reload against an opposite phone setting.
  **Still not witnessed on a phone**: the line was never added to the device-pass list before that
  pass ran, so the native AsyncStorage backend remains unobserved. One force-quit next time
  anyone has the dev build open — **now item 4 on the device-pass checklist**, which is the list
  that did not exist when this was missed.
- **Only the first instance of the recurring seed event is shown.** The client will not hand-roll
  RRULE expansion; it renders one instance until Dev C's engine is wired in.
- **The solver stub enforces 3 of 5 hard constraints.** `resource_capacity` and `opening_hours`
  are refused at `/validate` with `unknown_constraint` rather than ignored — correct, but the stub
  will happily schedule an exam at midnight. P4 replaces the greedy placer with CP-SAT.
- **Hour rows step by one _real_ hour**, so in a zone whose DST shift is not a whole hour (Lord
  Howe, +30 min) the labels drift off the hour for part of the day. Correct for every zone Kairos
  targets today; tested for Europe/Zagreb only.
- **Client types are not generated from `openapi.yaml`** — hand-written in
  `packages/contracts/src/types.ts`, kept honest by a drift test.
- **The client fixture hand-copies the `@kairos/db` seed** (`apps/mobile/src/fixtures/calendar.ts`)
  because `@kairos/db` imports `node:fs` and Metro cannot bundle it. Nothing detects drift.
  **Issue for Dev B: expose a browser-safe `@kairos/db/seed` subpath.**
- **Credential hygiene:** the `kairos.kalendar.app@gmail.com` password was pasted into an AI chat
  during Google OAuth setup — **rotate it.** The Google OAuth secret and the Apple `.p8` key
  belong in Supabase's dashboard and local `.env`, never in the repo.

- **Search matches a substring, not a word.** `ana` finds `Banana`, and on a small local
  calendar that is the forgiving behaviour a phone search box is expected to have. It becomes
  wrong at a scale this client will not reach before ADR-002's SQLite arrives with its own FTS —
  which is the point to revisit it, not before.

**Verification gaps — what no test here can see**

- **Component tests render through `react-native-web`.** Behaviour, ARIA and computed box
  properties only; a native-only regression needs the device pass.
- **~~An open picker buries Ends / Location / Notes~~ — fixed (#30), not yet witnessed on a
  phone.** The wheel opens on the sheet's docked plane instead of inside its row, taking its space
  from the form rather than adding to it. Measured over CDP at 390x780 on both benches: **0dp
  stranded** (was ~290dp). The platform-split scroll lock is **gone rather than tuned**, which
  retires the untestable native branch this entry used to warn about. **Still unwitnessed is the
  same thing as ever — a finger:** the measurement is a browser at a phone's metrics, and the
  defect it closes was found on hardware. Next device pass wants a spin (the wheel's own
  `nestedScrollEnabled` half is the Android-specific part) and one press of system Back with a
  picker open, which should leave the picker and not the sheet. **There is a faster route than
  waiting for that pass:** the closed [#25](https://github.com/tux1235/kairos/pull/25) reached the
  same design independently and verified it further — real `mouseWheel` gestures driven through
  CDP, proving the wheel takes the gesture and nothing chains, plus a 320x568 pass. Worth porting;
  it is better than what #30 shipped with. **#25 also says something about this file: it was open
  for four days against the top item on this stream and was not recorded here, so the work was
  done twice. An open PR belongs in the stream table.**
- **The month view's press state has never been seen.** Covered behaviourally by 7 tests; the
  _rule_ wants one human look on the device pass.
- **jsdom cannot check the type scale** (RNW's base rule sets the `font` shorthand, which jsdom
  will not let a longhand override). Asserted against the token table instead.
- **`react-native-safe-area-context` is stubbed in the `apps/mobile` harness.** Vitest loads it
  through Node's CJS loader before any Vite alias can redirect it, landing on the native provider
  whose codegen specs import Flow-typed source. The stub substitutes only the source of the
  insets. Revisit if a second native module needs the same treatment.
- **The Android run found nothing wrong — and covers less than it sounds.** An EAS `development`
  build installed and ran, which is the first time the 44dp band, the safe-area insets and the tab
  bar were touched by a finger. It does **not** cover iOS at all, Dynamic Type at large sizes, a
  40-appointment day under a real finger, or NFR-1's numbers, which are _measured_ targets and
  were not measured. **NFR-2 is now exercisable** — persistence exists — and was not exercised.
  Day to day the dev client hot-reloads from Metro; **a rebuild is needed only for native
  changes** (a new native module, native `app.json` keys, an SDK bump).

**Known-and-accepted**

- **Two touch targets are under the 44dp floor `PRODUCT.md` commits to, knowingly.** A month-view
  chip is inert (its _cell_ is the target); an all-day chip is a 24dp button. A chip is one
  caption line, growing it pushes the grid a third of a screen down, and `hitSlop` to reach 44
  would overlap between stacked chips and resolve silently — exactly what the picker sheet exists
  to prevent. The honest fix is a band that discloses ("+2 more"), which is a product decision.
  **FR-15 and FR-6 have both been and gone without it** — it was never a settings question and
  never an alerts one — so it needs an owner and a phase rather than a hitchhike.
- **A fifth control does not fit the board header at 390dp.** New sits in the title row for that
  reason — worth remembering before FR-15 adds a density control.
- **The web target's static pre-render is now the document shell alone** — not even the tab bar
  (`index.html` 23KB -> 20KB). Two gates cause it and both are deliberate: `store.ready` for the
  board, and the appearance read for the whole shell, since `useEffect` does not run during
  static rendering. Everything appears on hydration. Arguably more honest — a server cannot know
  what is on someone's device — but it was chosen, not broken.
- **The dark-mode tab bar reportedly renders light on the _web export only_ — it did not
  reproduce.** A cold load at 390x780 with `prefers-color-scheme: dark` set _before_ navigation
  paints the night bench whole, tab bar included, with no interaction — on this branch **and on a
  build of `main`**. Either the note is stale or it describes the pre-hydration frame, which a
  screenshot taken after hydration cannot see. Left standing, unconfirmed, rather than claimed as
  fixed. **Set the emulated scheme before navigating**: applied afterwards it is read too late,
  and a "dark" run comes back rendering the day bench.
- **`props.pointerEvents is deprecated`** on every `TimeGridView` render — pre-existing, from
  inside `react-native-web`, noise in every run, and a deprecation, so it has an expiry.
- **`.impeccable/design.json` is gitignored, so only `DESIGN.md` is shared.** The sidecar
  (tonal ramps, motion tokens, component snippets) is regenerated locally by whoever next runs
  `/impeccable document`. Unpicking it means splitting the ignore rule — a decision, not a cleanup.

**Traps worth knowing before the next feature**

- **⚠️ No release-profile EAS build had ever succeeded, and the dev-client profile was hiding
  it.** The first `preview` build (2026-09-09) failed in **Bundle JavaScript** with
  `@kairos/core` → `dist/index.js` not found. `packages/core` publishes built output — `main`,
  `types` and `exports` all point at `dist/` — `dist/` is gitignored, and **nothing on the EAS
  worker ever built it**. The `development` profile carries `developmentClient: true`, which
  skips the JS bundle phase entirely and loads from Metro at runtime, so the two builds that
  worked never needed `dist` at all. **This would have blocked the first production build in
  exactly the same way.**
  Fixed with an `eas-build-post-install` hook that runs
  `turbo run build --filter=@kairos/mobile^...` — every workspace dependency of the app and
  nothing else, so `services/api` cannot break a client build, and it stays correct if the app's
  dependencies change. It is declared in **both** `package.json`s: EAS's documentation is not
  clear about which one it reads in a monorepo, running it twice is a turbo cache hit, and a
  wrong guess costs an hour of build queue. The app's copy delegates to the root's so the command
  itself is written once.
  **Note for whoever owns this next:** the tidier fix is a `react-native` condition on
  `packages/core`'s `exports` pointing at `src/index.ts`, the way `packages/ui` already resolves
  to source for Metro — then no build step is needed for the client at all. **`packages/core` is
  Dev C's** (CLAUDE.md §1), so it is proposed here rather than done.
- **⚠️ A package used only by `babel.config.js` was never declared, and pnpm's hoisting hid
  it.** The second `preview` attempt got past `@kairos/core` and died in
  `:app:createBundleReleaseJsAndAssets` with `Cannot find module 'babel-preset-expo'`.
  `apps/mobile/babel.config.js` names that preset and nothing declared it: locally it resolved
  only through pnpm's hoisted virtual store at `node_modules/.pnpm/node_modules/`, which is a
  convenience and not a contract. It is now a declared devDependency of `apps/mobile`, pinned
  `~` like every other Expo package here, so `apps/mobile/node_modules/babel-preset-expo` is a
  real link. **A config file is not an import**, which is why nothing — not typecheck, not lint,
  not the bundler on this machine — had ever noticed. Every actual `import` in the app was
  audited against the manifest at the same time and is declared.

- **A local Metro bundle proves nothing about EAS if `dist/` is lying around.** The failure above
  reproduced locally only after `rm -rf packages/*/dist` — before that, `expo export` and
  `expo export:embed` both came back clean on stale build output from an earlier `pnpm verify`.
  `turbo`'s `typecheck` and `test` tasks both `dependsOn: ["^build"]`, so any full verify leaves
  the packages built and the trap re-armed.

- **⚠️ `locationX` / `locationY` do not exist on the web target, and the types say they do.** RN
  declares both as non-optional `number`s, so TypeScript never warns. `react-native-web` calls
  `onPress` from the DOM **`click`** handler — the `nativeEvent` is a `MouseEvent`, which has
  neither field — so both read `undefined` and any arithmetic yields `NaN`. **And `NaN` defeats a
  range check:** `NaN < 0 || NaN > max` is `false`, so a guard written to reject out-of-range
  values passes an unusable one, which then survives every `Math.min`/`Math.max` downstream and
  surfaces four functions later as a date error. **Guard with `Number.isFinite` before comparing.**
- **⚠️ `--window-size` is not a viewport.** Chrome will not open a headless window narrower than
  ~500px on Windows and silently crops the capture instead — which is what produced the phantom
  "503dp layout floor" this file carried for two sittings. Use CDP
  `Emulation.setDeviceMetricsOverride` for any narrow-width claim in this repo. Measured that way,
  `document.scrollWidth` equals the viewport at 320 / 360 / 390 / 430 / 503 / 520 / 1280.
- **CDP drives `react-native-web`'s pointer responder; `fireEvent`-style synthetic DOM events do
  not.** `Input.dispatchMouseEvent` (and `type: 'mouseWheel'` for a real gesture) reaches the
  responder, so the whole class of pointer bug is automatable. The recipe:
  `pnpm --filter @kairos/mobile build:web`, serve `dist` statically, drive headless Chrome over
  CDP. Assigning `scrollTop` instead passes on a scroller no gesture can reach.

---

## The device pass — Dev A's P2 checklist

> **Run 1: 2026-09-09, EAS development build, Android.** Sections **3, 4 and 6 came back clean**
> and are struck through below. Section 1 produced the exact-alarm defect, section 5 produced a
> failing NFR-1 number, and section 2 was never reached.
>
> **Run 2: 2026-09-09, second EAS development build, Galaxy S24 / Android 16 (One UI).**
> **Section 2 is through in full and most of section 1 with it** — alerts now fire on time and
> all of them, so the exact-alarm fix is **verified**. **The alarm itself failed**: it rang with
> the notification chime, its channel screen offered notification tones, and Do Not Disturb
> silenced it.
>
> **Run 3: 2026-09-10, owner-reported. NFR-1 passes and sections 3, 4 and 6 are ticked.**
> Cold start is **under the 2s target** and view switching holds **60fps on the 40-appointment
> day** — so the ~5s figure was the development build's, exactly as suspected, and NFR-1 is no
> longer a defect. The numbers came off the **`preview`** build, which is the fair
> measurement — and which means **`#54` and `#55` are confirmed too**, since no non-dev-client
> build had ever completed in this repo before. **Section 2 is parked** (a storage failure cannot be
> provoked without a throwaway build). **The alarm is still the one open defect**, and the
> owner changed what it should do rather than asking for the current design to be re-verified,
> and **the redirection is now built** — see _The alarm, redirected and rebuilt_ below.
>
> **Run 4 is what is owed now**, and it needs a build: the alarm is native and the channel
> id changed again. Section 1 carries its lines.

**This list exists because its absence has already cost a pass.** The appearance-persistence line
was never written down before the 2026-09-03 run, so the one thing it needed — a force-quit —
was not done, and the native storage backend is still unobserved. **Anything below that is not
checked off with a sentence saying what was seen does not count as passed.** Add a line here the
moment something becomes device-only, not when the pass is being planned.

Everything here is Android. **iOS cannot be run at all** until the Apple enrolment (Open
decisions), so an iOS pass is not deferred — it is unavailable, and the pass is not "clean on
both" whatever the result.

### 0. Before the pass can start

- [ ] **A rebuild — and note the profile.** A `preview` or release build needs the
      `eas-build-post-install` hook that builds `@kairos/core`; without it the JS bundle phase
      fails outright (debt register). A `development` build skips that phase altogether, which is
      why the first two passes never met it.
- [ ] **EAS `development` rebuild.** Non-negotiable: `expo-notifications` is a new native module,
      so the build on the shelf **cannot deliver an alert at all** and FR-6 is unexercisable on
      it. Day to day Metro hot-reloads; a rebuild is needed only for native changes, and this is
      one.
- [ ] Seed a realistic calendar first — SSD §7.3 mandates awkward cases, and the interesting
      defects are all in them: **a 40-appointment day**, events crossing DST, an all-day event in
      another zone, back-to-back short blocks.

### 1. FR-6 reminders — **the alerts are through; the alarm is rebuilt and unverified**

- [x] **A notification actually arrives** — run 1, but not on time. Fixed by declaring the
      exact-alarm permissions, and **run 2 confirmed it**.
- [x] **Every alert on an event fires, and on the minute.** Run 2: all of them, on time. This is
      the line run 2 existed for and it is closed.
- [x] The permission prompt appears, and refusing it degrades rather than breaks.
- [x] **The Android channel** as it reads in the system settings app.
- [x] Editing an event **re-lays** its alerts; deleting it cancels them.
- [ ] **The notification icon.** Android still draws its own default — no `expo-notifications`
      config plugin is declared, correct for now (the product has no icon set). A thing to look
      at rather than be surprised by.
- [ ] **⚠️ An alarm vibrates and makes no sound (#49).** The design changed on run 3 and the
      build is unverified. Set one event's Alarm switch, leave another's off, put the phone on
      **silent**, let both fire: the alarm should **buzz and play nothing**, the notification
      should not sound either. Then take the phone **off** silent and fire again — **the alarm
      must still be silent**, which is the whole of what changed and the thing an ordinary ring
      would hide.
- [ ] **⚠️ The vibration is now carrying the alarm alone**, so the count matters more than it did.
      Six half-second pulses is the intent and run 2 read four. With no tone behind it this is
      the only thing separating an alarm from an alert, so decide on hardware whether six pulses
      reads as _an alarm_ or as a long buzz.
- [ ] **⚠️ Do Not Disturb — still unanswered, and silence does not fix it.** Run 2 saw One UI
      silence sound _and_ vibration with `usage: ALARM` verified on the channel, so a
      vibrate-only alarm is silenced just the same. **Take the free check first:** Samsung →
      Notifications → Do not disturb — is _Alarms_ an allowed exception on that phone at all? If
      it is and the alarm is still silenced, the only lever left is `bypassDnd` and its
      special-access grant, which is a decision rather than a fix.
- [ ] **Exactly one `Event alarms` row**, beside `Event alerts`, and silencing one leaves the
      other alone. The id is now **`event-alarms-v3`** and **two** dead ids are deleted on the way
      (`event-alarms`, `event-alarms-v2`) — a phone that has been through runs 2 and 3 is the one
      that can prove it, and it must not end up with two or three rows of the same name, all but
      one inert. Absent entirely on a calendar that has never held an alarm.
- [ ] **Settings → `Alarm` reads `Vibration, no sound`**, and `Open` lands on **`-v3`'s** own
      screen rather than a stale one. Run 2 proved the lazy creation works from a phone that had
      never set an alarm; what is new is the reading and the id behind the deep link.

### 2. NFR-9 and the FR-12 undo — **run 2 saw it; one line is still unwitnessed**

- [x] **The undo strip** on the editor sheet after a sentence is read — run 2: appears, restores
      the rows, goes away when the draft moves on.
- [ ] **⚠️ The failure strip — parked on the owner's instruction (run 3), still not witnessed.**
      A storage failure cannot be provoked by using the app: it needs a temporary throw in
      `writeEvents` on a throwaway build, and that build is not being made for now. **Recorded
      as unseen on purpose** rather than counted as passed on a line nobody could have
      exercised. This is the surface NFR-9 is judged on, so it stays an open box — the pass is
      not clean while it is unticked, and that is the honest state rather than a failure.
- [x] **The search-screen offset** — run 2 looked and judged it fine. The strip floats ~58dp above
      the bottom edge on the search screen, where the tab bar stands down; it does not read as
      broken, so the host-asks-the-bar fix stays unbuilt.
- [x] Both strips on the **night bench** as well as the day one — run 2.

### ~~3. Measured but never seen~~ — clear on run 1 (2026-09-09)

- [x] **The week-number gutter.** 26dp fixed against seven flexed columns leaves a **52dp cell at
      390dp** instead of 55dp, and a test pins both numbers. jsdom lays nothing out, so how a 52dp
      cell reads with a collar, a date and a chip in it is a device question.
- [x] **The working-hours sheet** — two 220dp wheel columns side by side on a 390dp phone.
- [x] **The alert list** — eight 44dp rows capped at a wheel's 220dp, scrolling.
- [x] **The month view's press state.** The 2dp `borderStrong` rule inset over the cell is covered
      by 7 behavioural tests and has never been looked at once.

### ~~4. Fixed on evidence, not yet re-witnessed~~ — clear on run 1 (2026-09-09)

- [x] **The docked picker plane (#30).** Measured at 0dp stranded over CDP, but the defect it
      closes was found on hardware. Two things need a finger: **spin the wheel** (its
      `nestedScrollEnabled` half is the Android-specific part), and **press system Back with a
      picker open** — it must leave the picker, not the sheet.
- [x] **Force-quit, then relaunch, and check the appearance choice survived.** The browser reload
      proved the logic; the native AsyncStorage backend is what is unobserved. This is the line
      that was missed last time.
- [x] **NFR-2 persistence generally.** It is now exercisable and has never been exercised: the
      calendar, its alerts, the appearance choice and the settings across a real relaunch.

### 5. Measured targets that have never been measured (NFR-1)

- [x] **Cold start** — run 1 measured **~5s against a 2s target**, and view switching was
      visibly slow. **On a development build**, which is not what NFR-1 is written for, so the
      number that counts has still not been taken.
- [x] **The same two numbers on a build that counts** — run 3: **cold start under 2s**, against
      the ~5s the development build reported. The three storage reads that gate the cold start
      one behind another (appearance, then settings, then the calendar) cost less than the
      budget after all, so none of them needs unpicking. Measured on the **`preview`** build, which is the fair
      one — and the first non-dev-client build this repo has ever completed, so it confirms
      `#54` and `#55` into the bargain.
- [x] **60fps** view switching and scrolling — run 3, on the 40-appointment day rather than the
      seed.

### ~~6. Never covered by anything, here or in CI~~ — clear on run 1 (2026-09-09)

- [x] **Dynamic Type at large sizes.** Rows have no fixed height by design; this is where that
      promise is tested. The month grid and the time grid are where it will break first.
- [x] A **40-appointment day under a real finger**, including the 44dp touch band on short blocks
      and the picker sheet that asks which of two stacked blocks was meant.
- [x] The two **knowingly sub-44dp targets** (an inert month chip, a 24dp all-day chip) as they
      actually feel, which is the evidence the deferred "+2 more" band needs.

### Exit

**The pass is clean when every box above carries a sentence saying what was seen.** If it is,
Dev A's P2 is done — and P2 itself still turns on the dogfood criterion (SSD §10: Kairos as a
daily calendar for a week, NFR-1/NFR-2 met on a mid-range Android), not on this list.

---

## Design work goes through Impeccable

**Every design decision — visual design, layout, spacing, type, colour, tokens, component
appearance, dark mode — goes through the Impeccable skill (CLAUDE.md §5).** `impeccable@impeccable`
v4.1.2, declared in `.claude/settings.json` so a fresh clone offers it to everyone. **It loads at
session start, so the session that installs it cannot use it — restart first.**

Kairos is an **Operate** surface: the visitor completes a task, so scanability, consistency and
native expectations outrank expression.

- **`DESIGN.md` is the design record** and describes **Tension**, derived from the build. When it
  and `packages/ui/src/tokens.ts` disagree, the tokens are the build — fix both in one PR.
  **`DESIGN.md` now holds the design-system change log that used to live here.**
- **`PRODUCT.md` is durable product truth** (personas, positioning, what is deliberately absent —
  no logo, no voice, no real users — so nothing downstream fabricates them). ⚠️ It is **not** this
  file; one letter apart.
- **`tokens.ts` is binding.** P2 extends it, never re-picks it. Station Time is gone, not paused —
  do not restore its yellow, its red or its squared-off corners.
- Builds run **code-led** (`.impeccable/config.local.json`, per-machine: no image generation here).
  The direction contract at `.impeccable/build/contract.md` is **local only** — copy it into a PR
  description if the team needs it reviewable.

---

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
