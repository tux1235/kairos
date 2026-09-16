# Kairos — Project State

> **This file is the state; `docs/SSD.md` is the plan.** Read it top to bottom at the start of
> every session — it exists so somebody returning after a week, or an assistant with no memory,
> can reconstruct where things stand in two minutes. The session ritual itself lives in
> CLAUDE.md §0 and is not repeated here.
>
> **It records _state_, not history.** Git holds the history. **Do not add a session block on
> top — edit the sections below to say what is true now**, and delete a section the moment it
> stops being true. Everything above `# Reference` stays under ~150 lines (CLAUDE.md §0).
> Last pruned: 2026-09-10.

---

## Current phase

**P2 — The calendar works.** P1 (started 2026-09-01) had its exit met on device run 5
(2026-09-12): all three sign-in routes end on the board on hardware, in the account's zone, with
recurrence green in CI. The P1 notes below are kept until the next prune for how it got there.
**What P2 still needs is under "P2 exit" below.**

**The build to test on: Android `development` build `49d11fd3-91d9-4758-ac70-0aedc7bf531f`**
(at `7fd3bc7`). A dev client loads its JS from Metro on this PC (`apps/mobile/.env`): run
`pnpm --filter ./apps/mobile dev` with the phone on the same network, and reload to pick up
anything merged since — everything after it (#137, #138) is JS-only.

**Android device pass, 2026-09-16 — all green:** the 8-slot code (#132, doubled digits fixed in
#137), the email domain check (#132), email + password sign-in, sign-up and reset (#133), the
back-up button (#134), the looping wheels (#127). The owner found the sign-in sheet crowded, so
#138 made it `Sign in | Create account` with one loaded action per side and `plain` buttons for
the ways round (DESIGN.md SignInSheet); the owner confirmed it on device. `eas.json`'s
`production` profile reads the EAS `production` environment (#135). **The year wheel no longer
recentres as it is spun** (owner, from the device pass): it offered 2 years back and 5 forward
around the year set and rebuilt that window on every pick, so the rows moved under the finger.
The window is now 10 back / 50 forward, fixed from when the picker opens. JS-only; reload and
spin the Day picker's year column.

**A second iOS build is on TestFlight (Dev B, 2026-09-16):** build `0848f658-0033-4326-9904-9240b2292b21`
(production, build number 13, `main` at `82d7f66`, `app.kairos.client`), uploaded to App Store
Connect and awaiting Apple's processing
(https://appstoreconnect.apple.com/apps/6811053790/testflight/ios). This is the first iOS build
carrying everything above — the eight-slot code, email+password auth, the back-up header control
and the looping wheels — none of which the first TestFlight build (`b774fb3e`, 2026-09-14) had.
**Device pass run 6, 2026-09-16 — iOS and Android, owner: everything that needs one phone is
green**, on both platforms (checklist below), and **so are the rest (owner, later the same day):**
the two-phone checks (a concurrent edit, a repeating event and its cancelled week on a second
phone, a password account on a second phone) and the refused-connection notice. **The device pass
is clean.** **It found one defect: an account had every demo event twice.** A fresh signed-out
device opened on the 46-event demo calendar, its first edit wrote all of it to storage, and the
sign-in handover then copied it into the account as though it had been typed — once per phone
signed in. **The demo calendar is gone from the app** (it lives in `apps/mobile/test/fixtures/`
for the suites); a fresh device opens empty. **Settings now has a last group, `EVENTS`,
with a `Clear calendar` that asks first** (`ClearCalendarSheet`, through Impeccable, DESIGN.md):
it names the count and says whether the deletion reaches only this device or the account and
every device on it. **Owner:** use it to empty the doubled account, then re-add real events.
Seen on the web target. **Device pass:** clear a signed-in phone and watch the second phone empty. **A design
change came out of the pass too, now built (through Impeccable, owner chose the outlined box):** every
`TextField` — sign-in, password, the editor's Title/Location/Notes, search — is a 1dp `textMuted`
box that turns 2dp cord while typed into (DESIGN.md Fields and text entry). Seen on the web target
on both benches. **Device pass:** reload, and check the sign-in sheet and the editor on both phones.

**P1 exit (met):** sign up on device and see an empty, correctly-labelled calendar in your own zone;
recurrence green in CI. → Recurrence is **done**. The calendar labels correctly but renders the
_seeded_ user's zone on _fixture_ data. **The auth session landed 2026-09-10**
([#73](https://github.com/tux1235/kairos/issues/73)) — sign-up on device is now built rather than
missing, so the exit no longer waits on another stream. It was then **run against the live project
the same day, and the client code is not what is failing**. **That run is now finished
(2026-09-11) and every server-side step passes** — custom SMTP to a non-team Gmail address, the
emailed code redeeming into a real session, `app_user` and `calendar` written and read back under
live RLS, `GET /v1/me` `200` with a bearer and `401` without, and `/health` reporting
`database: ok`. **#80, #81 and #82 are all closed.** See the debt register for exactly what was
and was not covered — everything above was `curl`, so **the client itself is still unwitnessed on
a phone**. What is left of the exit: that device pass — **`home_tz` is now wired**
([#88](https://github.com/tux1235/kairos/issues/88), 2026-09-11), the board reading the account's
zone and falling back to the phone's, so the exit no longer waits on that either.

**#80 closed once its redirect allowlist and `{{ .Token }}` template step landed** (2026-09-11) —
together those are what made the live run above possible — and the **sheet now has a row to type
the emailed code into**, which is what makes that half of the route reachable from the interface
rather than only from `verifyEmailCode`. **Google was turned on in Supabase on 2026-09-11**, so it
is a configured provider for the first time; nothing in the app has been through it yet. The Cloud
project behind it can still move to a company account later — a project's OAuth credentials belong
to the project rather than to whoever created it — so that is a migration, not a blocker.

**2026-09-14: iOS compiled for the first time** (build `b774fb3e`, see item 3 below), which
resolves the "iOS has never compiled" half of why Apple was deferred. **Magic link/code and
Google needed no iOS-specific code at all** — `apps/mobile/src/auth/` and `SignInSheet` only ever
branch on `Platform.OS === 'web'` (never `'ios'`/`'android'`), the deep-link scheme
(`kairos://auth/callback`) is registered from the single app-level `scheme` in `app.json` for
both native platforms, and the redirect is already in Supabase's allow-list from #80 — so the
same code that works on Android now runs on iOS unchanged (Dev B confirmed this by reading, not
by writing new code; a device/TestFlight pass is still needed to see it, per the checklist item
below). **Apple Sign-In is deferred by choice now, not by a build blocker** — the capability is
declared (`ios.usesAppleSignIn`, prior session) but no `onApple` handler or native button exists
yet; `SignInSheet`'s own comment already anticipated it joining the row later without the
composition changing. Dogfood is still magic-link on Android; a store submission needs Apple
Sign-In before Apple will accept it.

**Confirmed this session (2026-09-11, Dev B, via `gh issue view`): #80 carries no reopen and no
open dashboard step.** Three of Dev A's PRs were open against this, conflicts resolved by Dev B
against `main` each time: **[#87](https://github.com/tux1235/kairos/pull/87)** (`connect()` wired
to the session) **merged**; **[#86](https://github.com/tux1235/kairos/pull/86)** (OTP-code
sign-in) **merged**; **[#89](https://github.com/tux1235/kairos/pull/89)** (this `home_tz` work)
**merged 2026-09-12** — all three are on `main`.

**⚠️ #94 is fixed and the critical path is now
[#98](https://github.com/tux1235/kairos/issues/98), which is Dev A's.** The instance's client
auth was the first gate and it took two settings, not one: the JWKS URI (`PSYNC_S2101` — no key
matched the token KID) and then the audience (`PSYNC_S2105` — custom-JWKS mode lists audiences
explicitly where the Supabase-secret mode had `authenticated` built in). With both in, **the
device syncs: three buckets, the account's rows, and a row inserted with SQL among them, with the
board rendering all 55 and dropping none.** What is left is that the connection does not
_persist_ — one sync at `connect()` and then `connected: false`, no errors, no flow — so nothing
arrives live, offline writes wait for a restart, and a second sign-in looks empty. One defect,
three symptoms. **2026-09-13: #98 is fixed and merged** (#110) — on Android the
SDK's default HTTP stream never answers (`expo/fetch` sends `POST /sync/stream` and never
resolves it), while the same session over a WebSocket connected and applied a checkpoint in half a
second. What it left open is [#117](https://github.com/tux1235/kairos/issues/117). The original reading of #94 below is kept because the two-gate shape is the part
worth remembering.

**Superseded — what #94 looked like before it was fixed:** Run 5 (2026-09-12) put all three sign-in routes through on hardware and found replication
only goes one way: PowerSync will not accept the session token, so a phone uploads through
PostgREST and never receives anything. NFR-2 cannot be demonstrated — and NFR-2 is half the exit —
until that instance setting is changed. Everything else run 5 found is smaller and Dev A's
(#95, #96, #97).

**P2 exit** (SSD §10, and it gates everything downstream) is **dogfooding** — the whole team on
Kairos as their only calendar for a week, NFR-1/NFR-2 met on a mid-range Android — **not** issue
closure. NFR-1 passed on run 3. **What stands between here and the dogfood (2026-09-13):**
the dogfood build itself — a `preview` APK, not a dev client (which needs Metro on this machine);
`eas.json`'s `preview` profile reads the EAS `preview` environment, which **holds
`EXPO_PUBLIC_SUPABASE_URL`, `_ANON_KEY` (sensitive) and `_POWERSYNC_URL` as of 2026-09-13**, and
deliberately no `EXPO_PUBLIC_API_URL` since `services/api` is not deployed and nothing the dogfood
needs reads it. **The Android dogfood build exists** (owner, 2026-09-15; confirmed against
`eas build:list`): **`a8dcaf1e-f2b8-4e40-aa32-e545603bb603`**, `preview`, finished 2026-09-13 at
commit `7e21956`. The earlier note here said the build had not been run; it had. **What it
carries is nearly everything**: the only code on `main` after `7e21956` is `fc3b660` (the iOS
Sign In with Apple capability, which changes nothing on Android) and `b27c2b5` (the looping clock
wheels, 2026-09-15) — every other commit since is documentation. So the week of daily use can
start on this APK, and what it does **not** have is the wheel loop and the two fixes opened
2026-09-15 (#95's strip, #97's permission), which are the reason to cut one more `preview` build
before the week rather than during it. An iOS `preview`
build needs no `.env` — Dev B needs `kairos_dev` Expo membership, Apple team access, and every
iPhone registered (`eas device:create`) before the build; [#117](https://github.com/tux1235/kairos/issues/117)'s remaining device
witnesses (NFR-2 on a `main` build, a concurrent edit, the shared-phone sign-out), which the
**owner decided 2026-09-13 to run on the iOS or dogfood build** rather than a separate pass — at
least one of them on a mid-range Android, since that is what the exit measures; iOS, which has
never compiled, for anyone dogfooding on an iPhone. FR-5's repeating events (#115) and
single-occurrence edits ([#116](https://github.com/tux1235/kairos/issues/116)) and #117's
refused-connection notice are **merged 2026-09-13**. **FR-10 import/export
([#72](https://github.com/tux1235/kairos/issues/72)) moved to P3** (owner 2026-09-13,
[ADR-005](docs/adr/ADR-005-fr10-moves-to-p3.md), accepted). **FR-11, FR-13 and FR-14 are not P2's** (team
2026-09-13, [ADR-006](docs/adr/ADR-006-fr11-13-14-phases.md)): FR-13 colour and tags in P3,
FR-14 tasks first in P5 (else `phase:P8+`), FR-11 widgets and platform surfaces in P6. FR-2 and
FR-8 were already P3's in SSD §10.

**✅ Decided 2026-09-10 by the owner: the dogfood waits until sync exists.** The gates are _not_
being split. NFR-2 cannot be measured on a single-device AsyncStorage blob — a week of daily use
would prove usability while leaving the half of the criterion that gates P3 untested. **The
critical path to P2 is therefore the sync line, not the checklist.**

**Its server half was done 2026-09-10** (schema applied, PowerSync live and replicating, by the
owner at the dashboards). **Its client half — [#69](https://github.com/tux1235/kairos/issues/69) —
is now code-complete and green 2026-09-11**: the device store, the store/AsyncStorage split, the
sign-in handover, the default calendar, and — as of the second pass that day — the connection
itself, which the first pass had left out. 35 new tests. **What it has never done is run against
the live instance.** **The build to do it on is `f26e6d2d-6362-46a5-b6cf-9c217f679ef8`** (Android,
`development` profile, `main` at `2d951c3`), building 2026-09-12 — it supersedes `44e6412b`, which
was cut at `331cbff` and so carries neither the account's own zone (#89) nor the callback route
(#92). **Not yet installed on a device**, so the live replication test itself has not run.

**The `.env` question is answered, and it was never the blocker it reads as here.** A
_development_ build is a shell: the JS comes from Metro on the dev machine at run time, and
`EXPO_PUBLIC_*` are inlined by Metro as it bundles — so the values in `apps/mobile/.env`, which
are real as of 2026-09-11, reach the phone without ever being uploaded to EAS. **A `preview` or
release build is the opposite** — EAS bundles it, and this project has no environment variables
set there (the build log says so in as many words), so the NFR-1 numbers were taken on a build
that had no project configured and the next `preview` build needs `eas env:create` first.
**The critical path is therefore the device pass itself, not the build.** All three config
items (#80/#81/#82) are closed now; Google and Apple's providers are deferred, not blocking (see
above).

**Still open from P0:** GitHub labels/milestones and branch protection unapplied; competitor
research (3 apps each, human task); ADR-001/002/004 written but **not ratified**.

---

## Where each stream stands

| Stream     | Owner | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Blocked by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client     | Dev A | **P2 — the sync client is built (2026-09-11).** #69's code half is done and green: `src/sync/event-store.ts` over real SQLite, `calendar-events.ts` / `.web.ts` splitting native from web, the sign-in handover, and the default `calendar` row nothing else created. **The device pass is clean.** Run 4 closed the alarm; NFR-1 passed on run 3; the notification icon and the failure strip both closed 2026-09-10. **[#73](https://github.com/tux1235/kairos/issues/73) auth session is built and green** (2026-09-10) — magic link, Google, secure session storage, first-sign-in `app_user` row, bearer on `/v1/me`, and the Settings account group through Impeccable. **FR-10's client half** ([#72](https://github.com/tux1235/kairos/issues/72)) **moved to P3** (ADR-005, accepted 2026-09-13). **2026-09-11: three more PRs landed on this line** — [#87](https://github.com/tux1235/kairos/pull/87) (`connect()` wired to the session) **merged**; [#86](https://github.com/tux1235/kairos/pull/86) (OTP-code sign-in) **merged**; [#89](https://github.com/tux1235/kairos/pull/89) (`home_tz` on the board) **merged 2026-09-12** — conflicts resolved against `main` each time. **2026-09-12: sign-in was tried on the web target for the first time and both routes were broken** ([#92](https://github.com/tux1235/kairos/issues/92)) — nothing was mounted at `auth/callback`, which the magic link and Google both redirect to, so the redirect met expo-router's Unmatched Route with the exchange running invisibly behind it, and on web the OAuth popup had nothing to hand its redirect back with. **The route landed the same day**; what it still needs is the web origin in the redirect allowlist, which is a dashboard step. | **A device pass, not a build.** The build to run it on is `f26e6d2d` (Android, `development`, `main` at `2d951c3`), building 2026-09-12 and superseding `44e6412b`, which predates #89 and #92. What's left is installing it and the pass itself — `apps/mobile/.env` holds real values and a dev client reads them through Metro, so that half is done. **iOS compiled for the first time 2026-09-14** (build `b774fb3e`, on TestFlight) — the device pass on it, including magic link/code and Google, is still outstanding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Platform   | Dev B | **P1 — `/v1/me` merged (#57); #39 re-reviewed by Dev C and merged.** **P2**: ICS export/import + endpoints **merged** ([#70](https://github.com/tux1235/kairos/pull/70)). **2026-09-10: the live infrastructure exists at last** — migrations `0001`–`0003` applied and verified, PowerSync deployed and confirmed replicating. Both had been recorded as done while neither was true; see below. **2026-09-11: #81 and #75 merged** ([#83](https://github.com/tux1235/kairos/pull/83), [#84](https://github.com/tux1235/kairos/pull/84)) — `/health`'s database probe fixed, and a migration tracking runner exists (`packages/db` `migrate:status`/`migrate:apply`/`migrate:backfill`; see debt register). **`0001`–`0003` are not yet backfilled into it live** — needs the live project's `DATABASE_URL`, which this session did not have. **2026-09-11 (second session): `@kairos/db/seed` shipped** ([#90](https://github.com/tux1235/kairos/issues/90)) — a second package entry point re-exporting only the fs-free `seed.ts`, closing the "hand-copied fixture" debt item. **The seed stays as development data** (owner, 2026-09-16): the app no longer ships its copy (#143), which now lives only in `apps/mobile/test/fixtures/`. Build/typecheck/lint/test re-run green (`packages/db` 57, `services/api` 40, `services/integrations` 28 — all unchanged, confirming no regression). Also confirmed via `gh issue view` that #80/#81/#82 are genuinely closed, not just recorded as such.                                                                                                                                                                                                                                                   | **Down to the two items that need a person with access this checkout doesn't have.** Migration backfill (#75's remaining half) needs the live project's `DATABASE_URL` — still absent this session too. Branch protection needs `admin: true` on the repo; `gh api repos/.../branches/main/protection` still 404s. **#94 is fixed (2026-09-12): PowerSync client auth took two settings, not one** — the JWKS URI (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, which cleared `PSYNC_S2101`) and then the audience `authenticated` (which cleared `PSYNC_S2105`, a check that only appears once the first is fixed, because the Supabase-secret mode it replaced had that audience built in). **`infra/powersync/README.md` now carries the step** (2026-09-14) — a "Client authentication" section with the exact JWKS URI/audience settings, so standing up staging won't repeat the two-error hunt. The remaining sync defect (#98) is Dev A's. Also: the redirect allowlist holds `kairos://auth/callback` and no web origin, so no browser sign-in can come back (#92) — `http://localhost:8081/auth/callback` and `:8082` for the two ways this repo starts the web target. #80/#82, previously listed here, are done — see Status. |
| Scheduling | Dev C | **P1 done; P2 has a first pass on `main`**, test-first and fully covered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Nothing — the queue is thin, which is a staffing question                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

**Dev A = `matija-tusek`, Dev B = `marko-majstorovic`. Dev C has no GitHub account** — the owner
signs frozen-surface changes in person (as on #57 and #39). `.github/CODEOWNERS` carries real
handles (#63) but branch protection is off, so review is requested, not required — see Open
decisions on the frozen-surface rule getting skipped four times regardless.

**2026-09-10 — auth was misfiled, not missing.** "No auth middleware" read as a Dev B gap; it
isn't one. `storeFor`/`userStoreFor` (`services/api/src/app.ts`) already pass the caller's bearer
token straight to Supabase and let RLS be the authorisation boundary, same as every store in
`packages/db` — nothing here re-implements a check Postgres already makes. The actual gap is that
nothing _creates_ a token (`signInWithOtp`/`signInWithOAuth`), which is `apps/mobile` — opened
[#73](https://github.com/tux1235/kairos/issues/73) for Dev A rather than cross the seam, same
split as #69. **Also found and reopened [#69](https://github.com/tux1235/kairos/issues/69):**
closed as `COMPLETED` with no matching code anywhere in `apps/mobile` — a mistaken closure,
commented rather than re-edited (Dev A's call).

**⚠️ 2026-09-10 — the live infrastructure did not match what this file said about it, twice.**
The owner ran the two dashboard steps and both were built on false premises. `0002`+`0003` could
not be applied because **`0001` had never been applied either — the database was empty.** All
three were recorded here as done on the strength of their PRs merging. Then the drafted PowerSync
rules turned out to be **unusable in two independent ways** (wrong format for the instance's
edition; joins the old format cannot express) — drafted, reviewed, merged, never once loaded.
Both are fixed and verified now. **The pattern is the thing to keep:** this file cannot tell
"merged" from "deployed", and said "RLS written but not enforcing" when there was no schema for
it to enforce on. New debt entry on migration tracking; the same gap covers sync config.

---

## Next 3 issues per stream (ordered — start at the top)

_Not created on GitHub yet. These are the agreed next units of work._

**Client (Dev A) — everything Dev A's SSD §10 P2 line names is built** (the shell, tokens, six
FR-4 views, editor and picker plane, the **Tension** world, persistence, the FR-12 parse and its
undo, FR-7, all of FR-15, FR-6's first clause, NFR-9, the alarm). `DESIGN.md` holds the reasoning
for every surface. **The device pass is now clean** — the last two boxes, the notification icon
and the failure strip, both closed on 2026-09-10.

**The code half of the phase's critical path closed 2026-09-11.** What P2 now turns on is a
build on a phone, not another file: everything below has been written and none of it has run
outside a test harness.

1. `[P2][NFR-2]` ~~**[#69](https://github.com/tux1235/kairos/issues/69) — device sync schema,
   PowerSync client SDK, and `event-storage.ts`'s AsyncStorage blob swapped for local CRUD through
   the synced store.**~~ **Code-complete and green 2026-09-11; never run live.**

   **The harness question that blocked it had a third answer nobody had costed.** The note here
   said jsdom runs neither `op-sqlite` (native) nor `@powersync/web` (WASM), so the swap would
   trade 180 green tests for none. **`@powersync/node` resolves it**: it is a thin driver over the
   _same_ `@powersync/common@2.2.1` and `@powersync/shared-internals@1.2.0` the RN SDK uses, with
   the same constructor — so one more alias in `vitest.config.ts` runs the suite's SQL against a
   **real SQLite** rather than a hand-written fake. `better-sqlite3` had to be added to the root
   `pnpm.onlyBuiltDependencies` (pnpm 10 blocks postinstall scripts); without it the native
   binding is never built and CI fails the same way.

   On `main`: `src/sync/event-store.ts` (CRUD, left-joining `calendar` so an event whose calendar
   has not replicated yet is still drawn, and updating rather than upserting so a replicated
   `rrule`/`etag` survives an edit made on the phone); `calendar-events.ts` + `calendar-events.web.ts`
   splitting the native store from the web one; `local-calendar-events.ts` holding the original
   AsyncStorage hook unchanged. **24 new tests, `apps/mobile` 245 green.**

   **Two decisions were taken that the acceptance criteria left open, both by the owner:**
   the web target **does not sync** (its store stays AsyncStorage, and the Settings account note
   says so on screen), and a signed-out device **keeps** `event-storage.ts` — so criterion 5,
   "retire `event-storage.ts`", is deliberately **not met**. Signing in **hands the local
   calendar over** to the account once and then empties it, so nothing typed before making an
   account is stranded. That handover reads storage directly rather than the store's list,
   because the list is the 46-event **fixture calendar** on a device that has never been written
   to — handing _those_ over would fill a real account with demo data on its first sign-in. A
   test pins it.

   **It also found a gap nothing else covered: nothing created a `calendar` row.** Not `0001`,
   which has no default and no trigger, and not the first-sign-in code — while `event.calendar_id`
   is `NOT NULL` referencing it, so a new account had nowhere to put its first event.
   `ensureDefaultCalendar` (`src/auth/session.tsx`) now makes one beside the `app_user` row, keyed
   by the owner's own id so signing in again cannot mint a second.

   **ADR-002's amendment is still proposed, not signed** — it needs Dev B and Dev C, and it is
   what makes this shape legitimate.

   **The connection was missing, and landed on 2026-09-11.** The first pass shipped the store and
   never called `connect()` — reads and writes were local and nothing replicated in either
   direction, which is half of NFR-2 unimplemented while looking finished. It is now tied to the
   session in `calendar-events.ts`: connect while signed in, and `disconnect()` on unmount and on
   sign-out. **Sign-out no longer clears the rows** ([#106](https://github.com/tux1235/kairos/issues/106),
   owner's call 2026-09-13, merged and device-confirmed): the board stays as Settings promises, a device that has
   held an account keeps reading SQLite signed out, and the same account's next sign-in picks it up.
   **A different account's sign-in never replaced it** ([#111](https://github.com/tux1235/kairos/issues/111),
   merged and device-confirmed 2026-09-13): PowerSync refused the new account's checkpoint ("due to local data")
   because the device's write target was in the previous account's sequence. Such a sign-in now
   `disconnectAndClear()`s before connecting; queued writes it drops raise the `sync` notice.
   A build with no
   `EXPO_PUBLIC_POWERSYNC_URL` stays local rather than failing, the same supported state
   `supabaseClient()` answering null is. A write the server refuses outright is now **stated**:
   `NoticeSource` gained a fourth member, `sync`, which is the one with no Retry — the row would
   be refused again — and is dismissed by being read. 11 new tests.

   **What is left is not code.** None of it has run against the live instance. **The build that
   carries `op-sqlite`/`expo-crypto` and everything merged since is
   `f26e6d2d-6362-46a5-b6cf-9c217f679ef8`** (Android, `development`, `main` at `2d951c3`, building
   2026-09-12), which replaces `44e6412b` — that one was cut at `331cbff`, before #89 and #92.
   Not yet installed on a device, so the live replication test is still outstanding. The dev
   client takes its `EXPO_PUBLIC_*` from Metro on this machine, so `apps/mobile/.env` is what
   configures it — see the phase note.

2. `[P1][FR-1]` ~~**[#73](https://github.com/tux1235/kairos/issues/73) — the auth session itself.**~~
   **Built 2026-09-10 and green in CI; not yet exercised against the live project.** On `main`:
   `apps/mobile/src/auth/` — the Supabase client (PKCE), magic link and Google, the deep-link
   callback, a **chunked SecureStore** session, foreground-tied token refresh, the first-sign-in
   `app_user` row, and one `apiFetch` that is the single place `Authorization` is set. The surface
   is a Settings **Account** group disclosing a `SignInSheet`, shaped through Impeccable and
   recorded in `DESIGN.md`. 34 new tests; mobile 221 green, `packages/ui` 440 green.

   **Two things are open and both need a person, not code.** The build machine has no
   `apps/mobile/.env` — see the new `.env.example` — so **nothing here has ever talked to Supabase**:
   the acceptance criterion that `/v1/me` be exercised for real, and the 404 a brand-new account
   gets, are handled in code and unproven in life. And the dashboard needs `kairos://auth/callback`
   in its allowed redirect URLs before either route can come back to the app. **Browser tooling was
   unavailable this session, so the new group and sheet have never been looked at** — they are
   proven in jsdom and unseen on a screen. That belongs to the next device pass.

3. `[P2]` ~~**The first iOS build this repo has ever produced**~~ **Built and submitted to
   TestFlight 2026-09-14** — build `b774fb3e-60bc-4fe6-b444-a82124cd0fe2` (production, build
   number 11, commit `fc3b660`), submission `15c00ff5-c0ef-4faa-97ac-a511b8b34ca6`, uploaded to
   App Store Connect and awaiting Apple's processing
   (https://appstoreconnect.apple.com/apps/6811053790/testflight/ios). **What got it there:** the
   build had been failing Apple's Sign In with Apple capability check even with a distribution
   cert and provisioning profile in place — managed EAS builds derive entitlements from
   `app.json`, not from what's enabled on the portal — fixed by adding
   `expo-apple-authentication` and `ios.usesAppleSignIn: true` + the plugin entry. EAS's _remote_
   credentials (Apple Team `4Y5YF3W9WM`) were already current and are what the build actually
   used; the local `credentials.json`/cert/profile files the owner had placed in
   `apps/mobile/` went unused (`eas.json` never set `credentialsSource: local`) — now gitignored
   regardless, since they weren't before. `eas.json`'s `submit.production.ios.ascAppId` is now
   set (`6811053790`) so submit runs non-interactively.
   **Still open: the actual native Sign In with Apple button/flow does not exist in the app yet —
   the config change only satisfies the build-time capability check, not the feature** — and
   device UDIDs/broader TestFlight testers before anyone can dogfood on a phone.

   **2026-09-14, Dev B, in-stream by request: read `apps/mobile/src/auth/` and
   `packages/ui`'s `SignInSheet` end to end to see what iOS still needed for magic link/code
   and Google.** Nothing — no code was written. Every branch in that code is `Platform.OS ===
'web'` vs. native; none is `'ios'` vs. `'android'`. The deep-link scheme comes from
   `app.json`'s single top-level `scheme`, not a per-platform one, so `kairos://auth/callback`
   is the same redirect on both and is already in Supabase's allow-list (#80). `SignInSheet`
   renders the email/code fields and the Google button unconditionally on every platform; Apple
   is the one deliberately left out, per its own comment, until there is a handler to give it.
   So the code that has run on Android since #73/#86/#87 is the code iOS's first build just
   shipped, untouched. **What is still missing is not code, it's a witness**: nobody has run
   the sheet on an iOS device — that is the same device/TestFlight pass named above, not a
   second piece of work.

4. `[P1][FR-4]` ~~**Wire `home_tz` to the account**
   ([#88](https://github.com/tux1235/kairos/issues/88)).~~ **Merged 2026-09-12, and no consumer
   moved** — exactly as the comment in `home-time-zone.tsx` had predicted since P1.
   `HomeTimeZoneProvider` reads `useAuth().profile?.home_tz` and falls back to the phone's zone
   when there is no account, no API configured, or a `home_tz` `Intl` cannot read — the last of
   those because every grid the board builds hands the zone to `Intl`, so one bad string would
   stop the calendar rendering rather than misdraw it. It gates nothing: the board draws in the
   phone's zone and corrects itself a moment later on the rare device where the two differ.
   **The Settings screen's two zone rows can finally say different things.** 3 new tests.
   Still wants the generated contract types rather than `api.ts`'s by-hand `UserProfile` copy.

**`[P2][FR-1]` The web target's sign-in — [#92](https://github.com/tux1235/kairos/issues/92), route landed 2026-09-12.**
Testing sign-in in a browser found that nothing was mounted at `auth/callback`, which is where
**both** routes redirect — so the magic link met expo-router's Unmatched Route with the exchange
running behind it, and Google's popup had no page to hand its redirect back through, which is the
only way `openAuthSessionAsync` resolves anything but `dismiss` on the web. **The same hole is in
front of the device pass**: a magic link tapped on a phone lands on that same missing route.
`app/auth/callback.tsx` now holds it. **What is left is not code**: the redirect allowlist carries
`kairos://auth/callback` and no web origin, so a browser sign-in still cannot come back — a
dashboard step, like #80's was.

**`[P2][NFR-2]` [#98](https://github.com/tux1235/kairos/issues/98) — cause found, transport fix
merged (#110, 2026-09-13); the rest moved to [#117](https://github.com/tux1235/kairos/issues/117).** Traced on the device: credentials answer in ~50 ms with a valid session,
then `POST /sync/stream` goes out and `expo/fetch` never resolves it — no headers, no error,
`connecting` until cancelled. **Not** the credentials hypothesis, and **not** compression
(`Accept-Encoding: identity` changed nothing); the instance answers the same request from a PC in
0.4 s. Over `SyncStreamConnectionMethod.WEB_SOCKET` the same session was `connected` and had
applied a checkpoint in half a second, and reconnected cleanly across a sign-out and sign-in.
`calendar-events.ts` now connects that way. **On the integration build** a server-side row
arrived live, offline writes drained on reconnect, and a session outlived the hourly token
refresh. **#117's notice is merged (2026-09-13), through Impeccable:** a fifth
`NoticeSource`, `connection`, in failure ink with `Dismiss` — raised by `sync/refusal.ts` when a
`PSYNC_S21…` refusal survives PowerSync's retry with fresh credentials (an expired token recovers on
that retry; a wrong key or audience does not), never for ordinary offline, once per run of
refusals, cleared by a successful connection. **Still open on #117:** the witnesses on a `main`
build, a concurrent edit, the shared-phone sequence (device pass §7).
**[#99](https://github.com/tux1235/kairos/issues/99)'s fix is merged (2026-09-13)**: the require cycle #89 left between
`session.tsx` and `home-time-zone.tsx` is broken by moving `deviceTimeZone` into
`src/device-time-zone.ts`, which imports nothing; all three callers use it. No behaviour change,
mobile 271 green. The warning's absence on launch is for the next device pass to confirm.

**`[P2][FR-1]` What run 5 found in front of the account, all Dev A's:**
[#95](https://github.com/tux1235/kairos/issues/95) — the sign-in sheet stays open and nothing says
the sign-in worked, on every route. **Both halves are now done (2026-09-15, through Impeccable).**
The mechanical half — the session closing the sheet — landed earlier; the confirming half landed
now, on the owner's word that the Account row alone was not enough: the shell's strip says
`Signed in as you@example.com.` in the **quiet** configuration, dismissed by being read and taken
away by a sign-out. `notices.tsx` gained a `said`/`say`/`hush` field beside `pending` rather than
a sixth `NoticeSource` — the sources are an ordered list of things that cost the user something,
drawn in one red tone — and **a failure always wins the slot**, so the sentence waits rather than
stacking. The test harness now mounts `NoticeHost` below every screen, the way the shell does.
The fake project's `signOut` now reports `SIGNED_OUT` to its listeners, which it never did: the
old fake could not have shown the strip outliving the account. Mobile 357 green. [#96](https://github.com/tux1235/kairos/issues/96) — the keyboard covered the sign-in sheet.
**Fixed and merged (2026-09-13), through Impeccable, device-confirmed:** `Sheet` rides the keyboard, only the form
yields, the notice and footer stay pinned, and the 85% cap gives way above the keys (`topInset`
now wired to the editor and sign-in). jsdom-tested; the device pass must still witness it. [#97](https://github.com/tux1235/kairos/issues/97) — **both criteria are now met
(2026-09-15, through Impeccable).** Criterion 2 closed 2026-09-13 (the alarm stays; on vibrates,
off leaves the alerts' sound). Criterion 1 closed now, on the owner's instruction that the control
be present and that ticking it be what asks: **the permission never hides a control** — denying
degrades the delivery, not the preference, and the flag is stored either way. The first alert on
an empty set or the alarm going on fires `onAskedToBeTold`, which the screens wire to
`reminders.request`; it fires on the **crossing**, not on every change, because a second alert is
not a second question. Where the OS will not ask again (`denied`), the editor's notice slot
carries `This phone won't deliver alerts for Kairos. The ones you set here are kept.` with
`Open settings` — **quiet ink, not `danger`**, because nothing failed and nothing is lost. The
undo keeps the slot ahead of it while it lives, being the one with a deadline. **The permission is
now re-read on every resume** (`AppState`), which the feature needs: read once on mount, a reader
who granted it on that settings screen and came back would find the app still refusing, with
nothing short of a restart to correct it. New: `notifications.openNotificationSettings`
(`Linking.openSettings`, a no-op on web). 10 new tests; `packages/ui` 498, mobile 355.

**`[P2][FR-1]` [#113](https://github.com/tux1235/kairos/issues/113) — Settings' Data source row
always said "nothing is synced yet". Fixed and merged (#114, 2026-09-13), through Impeccable:** the row now
reads the store's live `source`: `This device only`, `Synced with your account`, `Waiting to sync`
(muted, with a caption saying changes are kept), or `This device` with a caption for a signed-out
phone still holding an account's calendar. The owner approved the states. PowerSync's own status
drives it. Device pass: watch it flip with airplane mode.

**`[P2][FR-1]` [#104](https://github.com/tux1235/kairos/issues/104) — Google never offered a
different account after the first sign-in. Fixed and merged (2026-09-13), device-confirmed:** `signInWithOAuth` now
passes `prompt: select_account`. Device pass: the chooser appears after a sign-out.

**`[P2][FR-4]` The clock wheels' ends now join (2026-09-15, owner's request on the first iOS
build).** `00` is the row after `59` and after `23`, so setting 23:50 from 00:10 is a nudge rather
than a reversal and a spin the whole column back. `Wheel` gained a `loop` prop: the options are
laid end to end an odd number of times, the middle copy is the one it rests in, and every settle
puts it back there un-animated — the rows are the same rows, so the jump cannot be seen. Only the
resting copy is named, or a screen reader would have five ways to say `09`. **Set on the hour and
minute columns only** — the date's three and `WorkingHoursPicker`'s two have real ends (a bounded
year window; a working day that must start before it finishes). `wheel-geometry.ts` holds the
arithmetic and `wheel-options.test.ts` asserts it; `packages/ui` 489 green, mobile 354. **Device
pass: section 5 gained a line** — a looping minute column renders 180 rows where it rendered 60,
and NFR-1 is the thing that would notice.

**`[P2][FR-1]` First two changes from the dogfood build (2026-09-15, owner, through Impeccable).**
**The sign-in code is now eight drawn slots** (`packages/ui` `CodeField`): underscores over one
real field, digits only, and `Continue with this code` waits for all eight. This reverses the
"one field, never boxes" design. Its cost: `CODE_LENGTH` in `SignInSheet.tsx` must follow
Supabase's OTP length if that setting changes. **A link is no longer sent to an address that
cannot take mail** (`apps/mobile/src/auth/email-address.ts`): the shape is checked, then the
domain's MX (falling back to A/AAAA) through Cloudflare DNS-over-HTTPS, which receives the
domain only. A lookup that cannot run lets the link go. It does not ask whether the mailbox
exists (owner's call: not reliably knowable). 19 new tests; `packages/ui` 502, mobile 373.
**Device pass:** the slots on both benches, the one-time-code autofill filling them, and a
`gmial.con` address refused. Neither is in APK `a8dcaf1e`, which is one more reason for the next
`preview` build.

**`[P2][FR-4]` Back up a level (2026-09-15, owner, from dogfooding, through Impeccable).** A quiet
`‹ WEEK OF 14 SEP` / `‹ SEPTEMBER` / `‹ 2026` member on its own line above the board title climbs
day/3-day → week → month → year; agenda → year; nothing on the year. It is a fixed ladder, not a
history, and a week climbs to the month holding its fourth day. `Button` gained `leading` (a
chevron before a visible label). 6 new tests; `packages/ui` 513, mobile 397. Seen on the web
target. **Device pass:** the extra header line costs about one control's height of grid on Day,
Week and Month, so check NFR-1's first screen still shows the working morning.

**`[P2][FR-1]` Email + password sign-in (2026-09-15, owner, [ADR-007](docs/adr/ADR-007-email-password-sign-in.md),
through Impeccable).** The email is the username (Supabase has no username login; a real one needed
a migration and a probe-able lookup endpoint, and was declined). The sheet switches
`Password | Email link`, with Password as the default. Password gives sign-in, create account
(a confirmation code goes in the slots), and `Forgot or never set a password?` (a recovery code
plus a new password; this is also how a link/Google account gets its first password). Settings
has a new **Password** row (`PasswordSheet`). `session.tsx` gained `signInWithPassword`,
`createAccount`, `sendPasswordReset`, `resetPassword` and `setPassword`; the client refuses
passwords under 8 characters. 29 new tests; `packages/ui` 513, mobile 391. Seen once on the web
target (sheet layout). **Needs, before it works live (dashboard, not code):** minimum password
length 8, `{{ .Token }}` in the **Confirm signup** and **Reset password** templates, and
"Secure password change" left off. **Device pass:** create an account, confirm with the code,
sign in on a second phone, reset, and set a password from Settings on a link account.

**The app icon landed 2026-09-10** — a K drawn as a tensegrity joint, rendered from
`apps/mobile/scripts/build-icons.mjs` (`pnpm icons`) rather than stored as an uneditable asset,
and wired into `app.json` for all three targets. **The notification icon is closed — the owner
accepted Android's default on 2026-09-10.** A flat white silhouette on transparent is what Android
wants and this geometry could produce one, but the default reads fine and is not worth a build;
revisit only if a dogfooder mistakes an alert for another app's.

**`[P2][FR-1]` [#105](https://github.com/tux1235/kairos/issues/105) — PKCE fell back to `plain` on
Android (Hermes has no WebCrypto), and the verifier to `Math.random`. Fixed and merged (2026-09-13), device-confirmed:**
`src/auth/web-crypto.ts` supplies `getRandomValues` and a SHA-256 `subtle.digest` from
`expo-crypto` before the client is made. Device pass: no WebCrypto warning during sign-in.

**`[P2][FR-5]` [#116](https://github.com/tux1235/kairos/issues/116) — one occurrence, or this and
following. Merged 2026-09-13, through Impeccable; the owner tried it on the integration
build.** Save or Delete on an occurrence
asks `This event` / `This and following` / `All events` on the editor's docked plane (DESIGN.md
`ScopeList`). **Owner's calls:** a moved occurrence is a cancelled `event_exception` row plus a
detached one-off event, so **`override_payload` still has no shape** and nothing frozen changed —
the cost is that deleting the series leaves a moved week behind; signed-out and web stores get the
same behaviour through `StoredEvent.exdates`. "This and following" ends the series with `UNTIL`
and starts a new one (a `COUNT` is shared between them). A server row with `cancelled = true` (an
imported EXDATE) hides its occurrence; a row with a payload and `cancelled = false` is ignored.
Device pass: the issue's weekly-event script, and the cancelled week gone on a second phone.

**`[P2][FR-5]` [#115](https://github.com/tux1235/kairos/issues/115) — the Repeat option. Merged
2026-09-13, through Impeccable.** The editor has a Repeat row (Never / Daily / `Weekly on
Thursday` / `Monthly on day 10`) after Ends; a rule it cannot say reads `Custom` and is kept
verbatim. `rrule` now travels through `StoredEvent`, `mapping.ts`, both stores and AsyncStorage
(an older blob reads as no rule). Every view, search (next occurrence) and the reminder plan
expand series through `packages/core`'s `expandRecurrence` in `src/occurrences.ts`; the seed's
weekly standup now repeats. **Owner's calls:** every edit is to the whole series and moves it by
what the tapped occurrence moved by; the phone writes the three preset strings itself (`core`
has no formatter — Dev C may object on #115). Device pass: make a weekly event, see it next
month and on a second phone; `select rrule from event` reads `FREQ=WEEKLY`.

**`[P3][FR-10]` FR-10's client half moved to P3 — [#72](https://github.com/tux1235/kairos/issues/72),
[ADR-005](docs/adr/ADR-005-fr10-moves-to-p3.md) (accepted 2026-09-13).** The dogfood does not need
it; the blockers below are still what it waits on when P3 starts.
The codecs and both endpoints are merged (#61, #70) and nothing in `apps/mobile` calls them, so
there is still nothing a dogfooder can touch — but it cannot be built as it stands. **Import would
silently destroy recurrence** (`ics-import.ts` returns an `rrule`; the client store has no
recurrence field at all, and every real `.ics` carries `RRULE`s) — that half clears when
[#115](https://github.com/tux1235/kairos/issues/115) merges, which gives the store one. **Export would silently drop
every reminder** (`alerts[]`/`alarm` have no server-model equivalent; `VALARM` is a
`services/integrations` change, so Dev B's). **`all_day`'s wire meaning is still unratified** — see
Open decisions — and export has to pick one. The API route is dead until sync exists besides: the
endpoints serve Postgres, the client's events are in AsyncStorage. **Blocked on #69**, same as
everything else this phase.

**Smaller, open:** whether `modules/alarm-channel` still earns being native now DND is accepted
as-is (checklist §1). **`app.json`'s `owner: kairos_dev` is done** — it landed in #65 (`1273f1c`),
not sitting in a working tree; the note that said otherwise was stale.

**Three clauses of FR-6 are deferred for reasons, not for time**, each with an issue and each
still needing a phase: [#42](https://github.com/tux1235/kairos/issues/42) quiet hours (needs a
product answer), [#43](https://github.com/tux1235/kairos/issues/43) arrival alerts (needs a
geocoder and background location), [#44](https://github.com/tux1235/kairos/issues/44) daily
agenda push (needs text at fire time — Dev B's P5 notification service).

**The alarm's hard-won facts are in `AlarmChannelModule.kt`'s doc comment and the checklist's
section 1** — channel immutability and the id cost, the one field that makes the module native,
and the two closed routes. **Android is the only platform with an alarm at all**: the owner
removed the option from iOS on 2026-09-10 rather than offer one the platform ignores, and
`EventEditor`'s `canAlarm` hides the control without clearing the flag, so an event keeps its
alarm through an edit on a phone that has none. **`#49` is `[P2]` by the owner's instruction and
is not in FR-6** (SSD §5.1).

**Platform (Dev B)**

1. `[P1][FR-1]` ~~**Auth.**~~ **Re-scoped 2026-09-10, then corrected the same day.** Supabase is
   live and **magic link works — mail was delivered in a live test**. **Google and Apple do not:
   `GET /auth/v1/settings` reports every external provider `false` except `email`.** The line below
   said both were configured; that was never checked and is wrong. Nor is `kairos://auth/callback`
   in the redirect allowlist — a live magic link came back pointing at the Site URL, so on a phone
   it would open a browser rather than the app. Both are dashboard steps, filed as
   [#80](https://github.com/tux1235/kairos/issues/80). What reads as "no auth middleware" isn't one:
   `storeFor`/`userStoreFor` already pass the caller's bearer token straight to Supabase and let RLS
   (`0002`+`0003`) be the authorisation boundary, same as every other store in `packages/db`. The
   actual gap — nothing calls `signInWithOtp`/`signInWithOAuth` to _create_ a token — is
   `apps/mobile`, opened as [#73](https://github.com/tux1235/kairos/issues/73) rather than crossed
   into. **Apple Sign-In is _not_ "the same story, provider already configured"** — it is off too, and it
   is mandatory for the App Store once any social login ships (#80). **2026-09-11: Google and Apple
   are both deferred by the owner** — Google until a company Google account exists to own the Cloud
   project, Apple until iOS compiles at all. The redirect allowlist is the only part of #80 the
   dogfood needs. **#80 itself closed 2026-09-11** once that dashboard step was done — confirmed
   via `gh issue view` this session, not just carried forward from the last write-up.
2. ~~`[P1][NFR-10]` **Apply `0002` + `0003` to the live project.**~~ **Done 2026-09-10**, `0001`
   applied too since the database was empty. Verified by query: 6 tables, 4 indexes, RLS on all
   six, 11 policies, the `0003` trigger. RLS enforcing. (Backfilling this into #75's tracking
   table is item 9's open half.)
3. `[P1]` **Generate API types from `openapi.yaml`** into `packages/contracts/src/types.ts` — a
   frozen surface, so it needs sign-off rather than being built unprompted. The breaking-change
   diff half is done and in CI.
4. ~~`[P2][FR-10]` **ICS export (#61); ICS import + the `services/api` endpoints (#70).**~~
   **Both merged.** Remaining half (surfacing import/export in the app) is Dev A's, and **moved to
   P3 by ADR-005** (accepted 2026-09-13) — Dev B's part is `VALARM` in
   export when it is picked up.
5. ~~`[P2][NFR-2]` **PowerSync sync-rules drafted, not live.**~~ **Live 2026-09-10** as Sync
   Streams (`infra/powersync/sync-streams.yaml`) after the drafted `bucket_definitions:` format
   proved unusable twice over. Replication confirmed flowing; client secret handed to Dev A.
6. ~~`[P1]` **`#17` findings 2 and 3.**~~ **Merged (#63).** `502` declared on all six operations
   that return it; `Problem` gained an optional `code`.
7. `[P0]` **Turn branch protection on.** `.github/CODEOWNERS` real handles are **merged** (#63) —
   Dev A is `@tux1235`, Dev C's paths point at `@tux1235` + `@marko-majstorovic` as a stopgap. The
   handles alone changed nothing: #63 and #70 both merged unreviewed after them. Protection on
   `packages/contracts` + `packages/db/migrations` is the only step that makes the rule real.
   **Still open — this session could not do it: `gh api repos/.../branches/main/protection`
   returns 404 and this token has `admin: false` on the repo.** Needs whoever has admin (the
   owner). **Re-checked 2026-09-11 (second session), same result.**
8. ~~`[P2][NFR-9]` **`/health` reports the database unreachable on a healthy project.**~~
   **Fixed and merged 2026-09-11** ([#81](https://github.com/tux1235/kairos/pull/83)).
   `checkDatabase` probed the bare `/rest/v1/` root, which a live PostgREST project answers `401`
   on with no table selected — reporting a healthy database as `unreachable`. Now probes
   `/rest/v1/app_user?select=id&limit=1`, the same path the stores use. One regression test added
   (a fake PostgREST double that 401s at the root and 200s on the table); `services/api` 40/40
   green.
9. ~~`[P2]` **Nothing records which migrations are applied to the live database.**~~ **The tooling
   is built and merged 2026-09-11** ([#75](https://github.com/tux1235/kairos/pull/84)) — **not yet
   run against the live project**, and that distinction is the whole point of this issue, so it's
   stated plainly rather than glossed. `schema_migrations` is created by the runner on first use,
   deliberately outside the numbered migration sequence, so tracking it needed no three-way
   sign-off (CLAUDE.md §2). `packages/db`: `migrate:status` (read-only drift report, `--check`
   exits 1), `migrate:apply` (one transaction per migration, SQL and its tracking row together —
   a partial failure records nothing), `migrate:backfill` (records a migration already known live
   without running its SQL). A `migration-drift` CI job runs on pushes to `main`, gated on a
   `STAGING_DATABASE_URL` secret that does not exist yet — until it does, the job posts a visible
   `::warning::` instead of silently checking nothing. **Next actions, both needing the live
   project's `DATABASE_URL` this session did not have:** run
   `migrate:backfill 0001_init.sql 0002_rls_policies.sql 0003_participant_rsvp_trigger.sql` once
   against it, then confirm `migrate:status` reports no drift. See `packages/db/README.md`.
   **Checked again 2026-09-11 (second session): still no `DATABASE_URL` in this environment —
   this needs whoever holds the live project's connection string, not another repo checkout.**
10. `[P2][FR-1]` **`0004_has_password.sql` — merged, not applied live (2026-09-16).** A
    `security definer` function answering whether the signed-in account has a password, so
    Settings can say `Change password` rather than `Set password` (owner's request; signed off by
    the owner as all three). **Until it is applied, the app falls back to `Set password`.** Apply it
    in the Supabase SQL editor (paste the file), then include it in the item 9 backfill:
    `migrate:backfill … 0004_has_password.sql`.
    **The client half is merged too** (Dev A): `useAuth().hasPassword` asks it once per account, is
    raised to `true` locally when a password is saved or reset, and the Settings row reads
    `Change password` only when it is `true`. **Device pass, after applying 0004:** a password
    account reads `Change password`; a Google-only one reads `Set password`, then
    `Change password` once one is saved.

**2026-09-14 (Dev B): swept this whole list plus the debt register for anything left that does not
need a person this checkout lacks.** Re-checked `gh api repos/.../branches/main/protection` (still
404, still `admin: false`), `supabase projects list` (no `SUPABASE_ACCESS_TOKEN`, `supabase login`
never run here) and every `.env` under `services/`, `packages/db/` and repo root (none exist, so no
`DATABASE_URL`) — items 3, 7 and 9 above are still genuinely blocked, not just unattempted. Item
3 (`openapi.yaml` → `packages/contracts/src/types.ts`) is additionally blocked by its own text:
a frozen surface needing three-way sign-off, not built unprompted (CLAUDE.md §2). The credential
rotation named in the debt register (`kairos.kalendar.app@gmail.com`'s password, pasted into an AI
chat during Google OAuth setup) is the same shape — needs whoever holds that account, not code.
**The one thing that was genuinely just undone, not blocked, was `infra/powersync/README.md`
missing the Client Auth step** — fixed this session (see Status). `pnpm lint`/`typecheck`/`test`
re-run clean for `packages/db` (57), `services/api` (40), `services/integrations` (28) and
`packages/contracts` (10) — no regressions. **Nothing else in this stream's P2 backlog is both
undone and unblocked.**

**Scheduling (Dev C)** — all three P2 items have a first pass on `main`, test-first and fully
covered. [#31](https://github.com/tux1235/kairos/issues/31) settled the wiring question:
`detectConflicts` surfaces at **P3** and `computeBusyIntervals` feeds the solver at **P4**, so
both are waiting for their phase rather than for a caller.

**#39's re-review is done (2026-09-10)** — the one item of Dev C's that anybody else was waiting
on. **Nothing is now blocked on Dev C.**

1. `[P2]` Two optional follow-ups: record the resolved product questions in the module headers,
   and widen `BusyEvent` with `busyStatus?: 'busy' | 'free'` (absent = busy) — widening later
   costs more.
2. `[P4 prep]` The school fixture's infeasibility under the P0 greedy placer is a ready-made
   CP-SAT regression case. Not started; P4 waits on the P2 dogfood exit.
3. **The queue is genuinely thin** — a staffing question, not a blocked one. Worth a team word on
   whether Dev C takes P2 work outside their stream.

---

## Open decisions needing all three

- **SSD §7's Dev B P2 line names client-only work (the client sync schema, local event CRUD through
  sync) that CLAUDE.md §1 reserves to `apps/mobile` — Dev A's directory alone.** Resolved
  practically for 2026-09-10: Dev B built only what's legitimately Dev B's (ICS import,
  PowerSync's server-side sync streams) and opened
  [#69](https://github.com/tux1235/kairos/issues/69) for the client half rather than crossing the
  seam. Worth a team word on whether SSD §7 itself should be reworded so this doesn't have to be
  re-decided next time a roadmap line spans two streams.
- **⚠️ Enforce the frozen-surface rule or drop it — 1 for 5, and the one that passed left no
  record.** Four merges skipped the check outright: `0002`, #17's `openapi.yaml`, and **#63 and
  #70, both merged 2026-09-10 with zero reviews on the PR**. Nothing was wrong with any of them;
  nobody looked. **#39 is the exception and the encouraging one** — Dev C genuinely re-reviewed a
  migration before it merged. **But GitHub shows no review on it either**, because Dev C has no
  account and signs in person, so a reader auditing this repo cannot tell #39 apart from the four
  that skipped. That is two different problems: **branch protection** fixes the four (turning it
  on for `packages/contracts` and `packages/db/migrations` is the only thing that makes the rule
  true rather than aspirational), and **recording Dev C's sign-off on the PR itself** — as #57
  did, and #39 did not — fixes the fifth. Neither is expensive; both are still undone.
- **⚠️ The typeface for _Tension_.** The build falls through to the platform sans — SF / Roboto /
  browser default, three faces where `PRODUCT.md` commits to one design language. Self-hosting is
  a licensing commitment for the whole team. **The largest single thing between the client and its
  craft ceiling**, and the one item the Impeccable finish review left at `fix`.
- **⚠️ Ratify or reverse `.claude/settings.json` — Dev A decided it alone.** It declares the
  `pbakaus/impeccable` marketplace and enables the plugin, so B and C are prompted to trust a
  third-party plugin bringing 2 hooks and 4 agents into their sessions. Opt out per-person in
  `.claude/settings.local.json`. No version pin is possible — the marketplace tracks `main`.
- **Which phase takes FR-6's other three clauses**, and who owns them. They are named
  requirements, not backlog fodder, and two are arguably not Dev A's: a geocoder is a service, and
  the daily push is the notification service the SSD already gives Dev B at P5.
- **What `all_day` means on the wire.** The contract says `all_day: boolean` and nothing about
  what `start_utc`/`end_utc` mean when it is true. `availability.ts` already drops all-day events
  from busy intervals — one answer nobody ratified. The answer belongs in `openapi.yaml`, or Dev A
  renders one reading while Dev C computes another.
- **Whether iOS applies for Apple's critical-alert entitlement**, which is the only supported way
  an alarm sounds there. Until somebody decides, **iOS has no alarm at all** — the owner's call on
  2026-09-10 was to remove the option rather than offer one the platform ignores (alerts are
  enough for now). The flag survives on events that carry it; only the control is gone.
- **Reconcile the two working-hours models** — the DB's per-weekday arrays against `packages/ui`'s
  single range — before `working_hours` returns to the `User` schema. Needs an issue.
- **Ratify ADR-001, ADR-002, ADR-004.** ADR-004 commits the team to one component tree.
- **Was SDK 57 chosen, or is it what the scaffold produced?** Either answer deserves an ADR.
- Find one real school / club / team as the P4 validation partner (week one).
- Record the part-time effort multiplier against the SSD's ~23 focused weeks.
- Keep the hand-rolled `Intl` time layer, or adopt Temporal / Luxon.

---

## Contract changes since last phase boundary

_Pre-P1 entries pruned: `solver.schema.json` v1.0.0, `openapi.yaml` v0.1.0 and `0001_init.sql`
were created at P0 and are unchanged._

- **`0002_rls_policies.sql` + `0003_participant_rsvp_trigger.sql`** — RLS + ownership for all six
  tables, additive, **on `main` and still not applied live**. Dev C found a real gap: RLS cannot
  restrict _columns_, so a participant could `UPDATE` their own `role` or `event_id`, not just
  `rsvp_status`. Not reachable through the API yet, but RLS is meant to hold alone (SSD §12.2).
  **`0003` closes it with a before-update trigger** — the organiser branch passes through
  unrestricted, a self-update touching anything but `rsvp_status` is rejected, and it runs as
  invoker rather than security definer so the ownership check resolves under RLS without
  duplicating any authorization logic. **Re-reviewed by Dev C and merged 2026-09-10**
  ([#39](https://github.com/tux1235/kairos/pull/39)). **Applied to the live database 2026-09-10
  and verified by query — RLS is enforcing.** `0001` had to be applied in the same pass: the
  database was empty, so nothing this describes had ever existed live.
- **`openapi.yaml` gained the event write endpoints** (#17) and `401` paths on the two `GET`s.
  Signed off 2026-09-03 by Dev C (clean) and Dev A (shape approved, 13 findings). **The lesson is
  the part worth keeping: a frozen surface can be clean at the schema level and still not describe
  what ships.** Finding 1 fixed (#38); **findings 2 and 3 fixed and merged (#63)** — `502`
  declared on all six operations that return it, and `Problem` gained an optional `code`.
- **`openapi.yaml` gained `GET /v1/me` and a `User` schema** — **merged 2026-09-10**
  ([#57](https://github.com/tux1235/kairos/pull/57)), additive, all three signatures in (Dev C's
  recorded on the PR, having no account here). Dev A's blocking finding was fixed in place:
  `working_hours` left the schema, because an unconstrained `object` generates as
  `Record<string, unknown>` **and** encoded a model the client does not share. `home_tz` ships
  alone. The 404-vs-auto-create question closed to **`404`** — only the client knows the device's
  zone at sign-up, so the server would return the column default as a confident wrong answer.
- **`openapi.yaml` gained `GET /v1/calendars/{id}/ics`, `POST /v1/calendars/{id}/import`, and
  three schemas** (`IcsImportRequest`, `SkippedIcsEvent`, `IcsImportResult`) —
  [#70](https://github.com/tux1235/kairos/pull/70), **merged 2026-09-10 with no review recorded**
  — purely additive (breaking-diff: none), but it is the fourth frozen-surface merge to skip the
  three-signature rule; see Open decisions. Import takes
  the `.ics` text as a JSON string field rather than a file upload, to avoid adding multipart
  parsing for a first slice.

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

**1234 tests, this table's own sum** (`pnpm verify` = format + lint + typecheck + test) —
**merged from three branches, not re-run**: Dev B resolved #86 (OTP sign-in), #87 (connection,
already on `main`) and #89 (`home_tz`) against `main` 2026-09-11 and could not re-run
`apps/mobile`'s suite to confirm the arithmetic (the OneDrive checkout breaks its module
resolution — see the environment-gotcha note below). `apps/mobile` is **271**: the 264 already on
`main` after #86/#87, plus **3 from #89** (the account's own zone) and **4 from #92** (the callback route). **Re-run in full on 2026-09-12** — the arithmetic above is now measured rather than added up. `packages/ui` is **447**,
unchanged by #89. **`packages/db` (57) and `services/api` (40) were re-measured 2026-09-11** after
#75/#81 — `packages/db` gained 9 (the migration-runner tests), `services/api` gained 1 (the
`/health` regression test). The other packages' counts are carried forward from the last run that
covered them, not re-verified in that session.

| Package                 | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/core`         | 346   | Time-zone/DST goldens, the RRULE engine, the 200+-case RFC 5545 suite (NFR-3's gate), civil dates, conflict detection/free-busy, the NL parser. 100% stmt/branch (98% until 2026-09-03 — closed the 5th-ordinal-BYDAY-doesn't-exist skip and the WKST/UNTIL parse-error paths). NFR-8's gate is 90%.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packages/ui`           | 447   | **All six FR-4 views** — the agenda and year builders test-first, full-density month, the switcher plane — plus week-start, the ISO week-number gutter and the working-hours interval (FR-15), **the alert model, the alert list and the default-alert sheet (FR-6)**, a11y, **both benches**, theme, the editor and its docked picker plane, the wheels, the 44dp hit test, the FR-12 parse **and taking it back**, **the `Notice` in both configurations (NFR-9)**, **the alert list's `None` row**, **a column header that opens its day**, **what the editor forgets between events**, **an alert that is an alarm (#49)**, **the sign-in sheet's two peer routes and its three strip states (FR-1)** and search.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/mobile`           | 271   | The calendar screen: which view opens, the six-view switcher, paging by day/3 days/week/month/year, the edit loop, month → day, year → month, the search loop over the shell's one store, every FR-15 control, **what reaches the notification system and when (FR-6)**, **a write that failed and the retry that lands it (NFR-9)**, **which channel an alarm is posted to (#49)**, and **what survives a relaunch — the calendar, its alerts, the appearance choice and the settings**. **Plus the sync mapping (19)**: the row↔event crossing, including a zoneless timestamp read as UTC rather than device-local — the SSD §6.4 bug that is invisible from a machine in UTC. **Plus the account's own zone (3, #88)**: the board reading in `home_tz` rather than the phone's, the phone's kept where there is no profile to read one from, and a zone `Intl` cannot parse falling back instead of taking the calendar down. **Plus the synced store and its connection (35, #69)**: the device's SQL run against a real SQLite rather than a fake — a left join that keeps an event whose calendar has not replicated, an update that leaves a replicated `rrule` and `etag` alone, a sidecar deleted with its event, the sign-in handover, including that it moves what is in storage and **never the fixture calendar**, and the replication lifecycle — connecting with the session's own token and no other, staying local when no instance is configured, closing on unmount but clearing on sign-out, and a server-refused write stated rather than lost. **Plus the emailed code (8, #80)**: `verifyOtp` signing in where a scanned link cannot, the server's own words on an expired code, the spaces a grouped code field invites being stripped — from a real **8**-digit code, because this project's OTP length is not the documented six — and the screen's own wiring: the code redeemed against the address it was sent to and as `type: 'email'`, the sheet closing once there is a session, staying open with the refusal when there is not, and a spent code cleared when another link goes out. **Plus where a sign-in lands (4, #92)**: the callback route putting the reader back on the board once the code is spent and after a refusal too, and the web target's sign-in popup leaving the one-time code to the window that opened it rather than spending it where nobody is watching. **Plus the auth session (41)**: a session too large for one SecureStore value round-tripping through the chunked store and reading back as _signed out_ rather than as a broken session when a write is interrupted, both callback shapes a dev client and a store build produce, the magic-link and Google routes end to end against a fake project, the one-time code spent once, the first-sign-in `app_user` row carrying the device's zone, the bearer token on `/v1/me`, and the account row in all three of its readings. |
| `services/solver`       | 39    | Contract parity with TS, `/validate` conflict codes, placement rules, job lifecycle, the `[P4 prep]` benchmark fixtures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `packages/db`           | 57    | Migration hygiene (additive-only, `timestamptz`-only), RLS coverage, seed integrity. **The migration-tracking runner (#75)**: drift computation, transactional apply (rollback and stop on the first failure, nothing recorded for it or anything after), idempotent re-apply, backfill never sends a migration's SQL — against an in-memory `MigrationClient` double, not a live Postgres.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `services/api`          | 40    | Routes, range validation, degraded health (solver and Supabase), 502 when the solver is down, **`GET`/`POST` calendar ICS export and import — including the round-trip through both against a live app instance**. **`/health` probes a real table, not the PostgREST root (#81)** — a fake-PostgREST regression test pins the fix.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `services/integrations` | 28    | ICS export (FR-10): one `StoredEvent` → one `VEVENT`, `TZID`-local time, RFC 5545 line folding/escaping. **ICS import**: the reverse — zoned/bare-UTC/floating/all-day `DTSTART`/`DTEND`, `RRULE` passthrough validated via `packages/core`, one bad `VEVENT` skipped with a reason rather than failing the file. Round-trips against the encoder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `packages/contracts`    | 10    | Schema compiles, fixtures validate, OpenAPI parses, `operationId`s unique.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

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
`react-native-safe-area-context`. **2026-09-11: the same break now also hits `expo-linking`,
`expo-router` and `expo-web-browser`** — the auth session's new dependencies (#73) — after a
clean `pnpm install` on an OneDrive checkout: 13 of 19 `apps/mobile` test files fail with
`Cannot find module`/`Failed to resolve import`, even though the packages are physically present
under `apps/mobile/node_modules`. Not investigated further this session (Dev B's stream is
`services/api`/`packages/db`/`infra`, not `apps/mobile`) — worth the same fix as the earlier
entry, or confirmation it's the identical root cause.

---

## Known problems / debt

**Correctness and product gaps**

- **What the run-5 diagnostic settled, so nobody pays for it twice.** A temporary `__DEV__` probe
  (written, read, reverted — never committed) read the client's own state after connect:
  `hasSynced: true`, three buckets with checksums, **55 events on the device**, `board shows: 55`,
  `dropped: 0`. That exonerates four things at once — the sync streams and their `auth.user_id()`
  scoping, the Postgres publication, `readSyncedEvents`, and the mapping seam, which parses
  Postgres's `2026-09-12 12:00:00+00` spelling correctly. **Two incidentals worth keeping:**
  PowerSync's tables are SQLite _views_, so `ORDER BY rowid` fails with `no such column: rowid`
  (use `created_at`); and the SDK takes a `logger` —
  `createConsoleLogger({ minLevel: LogLevels.debug })`, `minLevel` not `minimumLevel`. **On RN
  0.86 its debug/info lines go through `console.log`, which never reaches Metro** — route them
  through `console.warn` to see them (how #98 was traced).
- **A refused sign-in link said nothing to the person holding it (#92). Fixed with #95, merged
  (2026-09-13), through Impeccable:** a link now lands on Settings, a session closes the sign-in
  sheet by any route with the Account row as the confirmation, and a refused link or failed
  exchange reopens the sheet with the reason (`/settings?signIn=refused`). The owner chose the
  sheet over a shell strip. **Nobody has been through either path on a device yet.**
- **⚠️ #69's sync client has never talked to a PowerSync instance.** `connect()` is now called
  (`calendar-events.ts`), but every test in it runs against a local SQLite through
  `@powersync/node` with the socket stubbed — which proves the schema, the queries, the handover
  and that the connector is built from the session's own token, and proves **nothing at all**
  about replication: not that a write reaches Postgres, not that a second device sees it, not that
  the CRUD queue drains, and not that a rejected row really carries a `23`/`42` code. What stands
  in the way is a build that contains `op-sqlite` at all. **Criteria 3 and 4 of #69 — airplane
  mode, and a conflicting concurrent edit — are unproven and belong to the device pass.**
- **Sign-out no longer discards the CRUD queue (#106), and the cost moved rather than vanished.**
  Pending writes, including edits made signed out, now wait for the next session. If that session
  is somebody else's, RLS refuses them, and the connector discards them with the `sync` notice,
  so they are stated, not silent. `event_local` reminders for the previous account's events stay
  behind as orphans until a sign-in replaces the events they belong to.
- **`event-storage.ts` is not retired, on purpose (#69 criterion 5).** It is still the store for a
  signed-out device and for the whole web target. Retiring it means deciding that the web syncs
  too, which needs `@powersync/web` and the worker/COOP-COEP headers `apps/web` does not serve.
- **The web target does not sync, and only a sentence in Settings says so.** A dogfooder who uses
  the browser build alongside their phone gets two different calendars under one account. The
  words are there (`accountNote`, `calendar-events.web.ts`); whether they are enough is a dogfood
  question.
- **A row the device cannot place in time is dropped silently on screen.** `readSyncedEvents`
  counts them and the caller still ignores the count. The `sync` source added on 2026-09-11 is
  **not** it: that one says a write was thrown away, and this is a read that arrived damaged —
  different words, and it should not be dismissible, because the row is still there being wrong.
  Not widened here (CLAUDE.md §4); it wants its own issue.
- **A reminder still does not sync, by design, and now it costs more.** `event_local` is
  local-only because `alerts`/`alarm` have no column in `0001_init.sql` — so a reminder set on the
  phone does not reach a second device. That was acceptable when there was one device; the moment
  sync works it is a visible asymmetry. Closing it is a migration, so Dev B's and a frozen surface.

- **~~#73's live exercise is half done~~ — finished 2026-09-11, and it all passes.** Run end to
  end against the live project with a real session, in this order: custom SMTP delivers
  (Google Workspace relay, `smtp-relay.gmail.com`, sender `noreply@` on the company domain) to a
  **non-team Gmail address**, which the built-in service refuses outright; the mail carries a code
  because `{{ .Token }}` is now in the Magic Link template; that code redeems through
  `/auth/v1/verify` into a real session (`amr: [{method: "otp"}]`); `ensureAccountRow` and
  `ensureDefaultCalendar` both write and read back **under live RLS**; `GET /v1/me` answers `200`
  with the profile on that bearer and `401` without one. **`/health` also reported
  `database: ok` against the live project for the first time** — #81's fix, previously only
  pinned by a test double.

  **The three things this had been blocked on are all closed.** #81 and #82 are fixed; #80's
  redirect allowlist is done and its template step with it. What it did **not** cover is anything
  needing a device: the deep-link round trip (`kairos://auth/callback`), Google, and the client
  code actually doing any of it — every call above was `curl`. **The client is still unwitnessed
  on a phone.**

  **The calendar row's defaults are now confirmed rather than assumed**: `colour` came back
  `#3B82F6`, which is exactly `event-store.ts`'s `UNREPLICATED_COLOUR` — that constant is the
  migration's own default, not a guess.

- **⚠️ The emailed code is 8 digits here, not the 6 Supabase documents.** OTP length is a project
  setting and this project is not on the default — found by a live sign-in 2026-09-11, where the
  code was `08497996`. Nothing in `verifyEmailCode` assumes a length (it strips whitespace and
  passes through). **The field was built to match on 2026-09-11** and is one `TextField` of a new
  `code` kind, not a row of boxes: no placeholder promising a shape, and a test asserting there is
  none. The setting itself is still only written down here — nothing reads it, so a device and a
  project that disagree would be found by a person failing to sign in.

- **Who authenticates the auth mail is a person, and that will break quietly one day.** The SMTP
  relay sends _as_ `noreply@`, but authenticates _as_ a licensed Workspace user with an app
  password. If that account is deleted or its app password revoked, auth mail stops with no
  obvious cause. Fine for three people; worth a shared account before launch.

- **⚠️ #73's surface has never been looked at.** Browser tooling was unavailable in the session that
  built it, so the Settings account group and the sign-in sheet are proven in jsdom and unseen on a
  screen. Belongs to the next device pass.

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
- **~~An alarm is Android-only in practice and nothing on screen says so.~~ Closed 2026-09-10 —
  by removing the option, not by explaining it.** For part of that day the iOS Settings row read
  `Not on iPhone yet` while the editor still drew the switch; the owner reversed it the same day.
  **iOS now has no alarm control and no row about one.** `EventEditor`'s `canAlarm` hides the
  switch and **never touches the flag**, so an event carrying an alarm set on Android keeps it
  through an edit on an iPhone, and the alerts reading stops naming an alarm the reader cannot
  see. What is left is a product decision, not copy: whether to apply for Apple's
  **critical-alert entitlement** (Open decisions).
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
- **The stored calendar is still a JSON blob, and now the SQLite schema it should be sits beside
  it unused.** `apps/mobile/src/sync/` landed 2026-09-10 — schema, mapping, connector — but
  `calendar-store.tsx` still reads and writes `event-storage.ts`. **Two things block the swap and
  neither is sync code:** the connector has no session to authenticate with (#73), and the whole
  180-test suite runs in jsdom on the web target, where the native `op-sqlite` cannot load and
  `@powersync/web`'s wa-sqlite WASM has never been tried. The interface (`save`/`remove`/`find`)
  is still what survives the swap; the harness decision has to come first.
- **⚠️ Reminders cannot sync, under any local database, and this is a schema gap not a client
  one.** `alerts[]` and `alarm` (FR-6) have no column in `0001_init.sql` — the same gap that would
  make FR-10's export drop every reminder. They live in a PowerSync **local-only** table
  (`schema.ts`), which keeps them on the device that set them rather than dropping them silently.
  **The cost lands in the dogfood:** a reminder set on the phone will not appear on a second
  device. Closing it means `alerts`/`alarm` columns on `event` — a migration, so `packages/db`,
  so Dev B's and all three signatures (CLAUDE.md §2). Not done unprompted.
- **~~The appearance choice does not survive a restart~~ — done.** `AppearanceProvider`
  (`apps/mobile/src/appearance.tsx`) reads it off the device and hands it to `ThemeProvider` as
  `initial`; the provider reports a new choice through `onPreferenceChange` and still holds no
  storage of its own. Verified through a real browser reload against an opposite phone setting.
  **Still not witnessed on a phone**: the line was never added to the device-pass list before that
  pass ran, so the native AsyncStorage backend remains unobserved. One force-quit next time
  anyone has the dev build open — **now item 4 on the device-pass checklist**, which is the list
  that did not exist when this was missed.
- **Repeating events expand in the home zone, not the event's own `tz`** (#115). `StoredEvent`
  has no zone and this client writes the home zone into `event.tz`, so everything the phone
  authors is right; an event from another zone (P3's providers) keeps its wall-clock time in the
  wrong zone across a DST change only one of the two zones has. Widen `StoredEvent` when P3 lands.
- **A repeating event's alerts are laid down five weeks ahead** (`reminders.ts`), re-planned
  whenever the app opens or the calendar changes. A phone not opened for over a month misses
  monthly alerts past the horizon.
- **A single moved occurrence is not linked to its series** (#116): it is a cancelled
  `event_exception` plus a one-off event, so deleting the series leaves it, and FR-10 export cannot
  write it as a `RECURRENCE-ID`. Closing it means agreeing `override_payload`'s shape — a frozen
  surface, all three developers. Detached overrides arriving from the server are drawn as the
  generated occurrence until then.
- **The solver stub enforces 3 of 5 hard constraints.** `resource_capacity` and `opening_hours`
  are refused at `/validate` with `unknown_constraint` rather than ignored — correct, but the stub
  will happily schedule an exam at midnight. P4 replaces the greedy placer with CP-SAT.
- **Hour rows step by one _real_ hour**, so in a zone whose DST shift is not a whole hour (Lord
  Howe, +30 min) the labels drift off the hour for part of the day. Correct for every zone Kairos
  targets today; tested for Europe/Zagreb only.
- **Client types are not generated from `openapi.yaml`** — hand-written in
  `packages/contracts/src/types.ts`, kept honest by a drift test.
- **The app's test fixture hand-copies the `@kairos/db` seed** (`apps/mobile/test/fixtures/calendar.ts`).
  It was the app's demo calendar until #143 removed it from the app (2026-09-16); it is test data
  now, so drift can only mislead a test, not a user. `@kairos/db/seed` ([#90](https://github.com/tux1235/kairos/issues/90))
  is there if Dev A wants the tests to import it instead. The seed itself stays: it is
  `services/api`'s offline dev data and never reaches a real database (owner, 2026-09-16).
- **Credential hygiene:** the `kairos.kalendar.app@gmail.com` password was pasted into an AI chat
  during Google OAuth setup — **rotate it.** The Google OAuth secret and the Apple `.p8` key
  belong in Supabase's dashboard and local `.env`, never in the repo.
- **`infra/powersync/sync-streams.yaml` re-states `0002_rls_policies.sql`'s ownership boundary by
  hand.** PowerSync's replication connection bypasses PostgREST and RLS entirely, so the two are
  not derived from one source — an RLS policy change needs the matching stream query updated in
  the same PR or a device could end up seeing another user's calendar. **Both are now live against
  the same database (2026-09-10), so this is a live divergence risk rather than a theoretical
  one.** No test asserts the two agree; nothing would catch the drift.
  `infra/powersync/README.md` carries the detail.
- **⚠️ `main`'s CI was red for three consecutive commits and nothing said so.** `pnpm format:check`
  is part of the gate; three merges went in without anyone looking at it, two of them on
  2026-09-10. **Green as of `63283bc`.** This is the same shape as the migration gap above — a
  check exists, nothing enforces it, and the record said "merged" where it meant nothing more
  than that. **Branch protection is the fix and it is already on the P0 list** (Dev B item 7);
  until it is on, "CI passes" is a thing someone has to remember to look at. Check
  `gh pr checks <n>` before merging, every time.
- **~~Nothing records which migrations are applied to the live database, and nothing can
  check.~~ The tooling exists as of 2026-09-11 ([#75](https://github.com/tux1235/kairos/pull/84)),
  and has not yet been pointed at the live project.** `packages/db`'s `migrate:status` (read-only
  drift report) / `migrate:apply` (transactional, one migration at a time) / `migrate:backfill`
  (records a migration already known live, without running its SQL) replace the SQL-Editor
  hand-paste — see `packages/db/README.md`. `schema_migrations` is created by the runner on first
  use rather than by a numbered migration, so this needed no three-way sign-off. **Still true
  until someone runs it:** `0001`–`0003` are live (verified 2026-09-10) but **not yet backfilled
  into `schema_migrations`** — this session had no `DATABASE_URL` for the live project. Run
  `migrate:backfill 0001_init.sql 0002_rls_policies.sql 0003_participant_rsvp_trigger.sql` once,
  then `migrate:status` should report no drift. A `migration-drift` CI job exists on `main` but is
  inert — it needs a `STAGING_DATABASE_URL` secret, and no staging environment exists yet.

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
>
> **Run 5: 2026-09-12, build `f26e6d2d` (development/Android, `main` at `2d951c3`).** The first
> run that reached the account and the calendar it syncs. **All three sign-in routes work** — the
> magic link, the 8-digit code and Google all end signed in with the right address — and section
> 0 is through. **What it found is that replication only goes one way, and why**: PowerSync
> rejects every session token with `PSYNC_S2101` on a loop
> ([#94](https://github.com/tux1235/kairos/issues/94)), so writes reach Postgres through
> PostgREST while nothing ever comes down. Three of section 7's boxes are blocked behind that one
> defect rather than failing on their own. Two client defects came with it —
> [#95](https://github.com/tux1235/kairos/issues/95) (the sheet stays open and says nothing) and
> [#96](https://github.com/tux1235/kairos/issues/96) (the keyboard covers the sheet) — plus
> [#97](https://github.com/tux1235/kairos/issues/97) on the alarm.
>
> **Run 6: 2026-09-16, owner, Android dev client at `main` and iOS TestFlight.** Everything that
> needs one phone passed on **both platforms**: section 5's looping wheels and the year wheel,
> the sign-in strip, the notification-permission flow, the alarm on/off vibration and the single
> `Event alerts` row (Android), a password set from Settings on a link account, the back-up line
> still leaving the working morning on screen, code autofill into the slots, the Google chooser
> after sign-out, no WebCrypto or require-cycle warning, a weekly repeat; and on a `main` build,
> live sync down, airplane mode, the second sign-in handover and the whole shared-phone sequence.
> **The rest passed later that day (owner): two phones at once, a password account and a repeating
> event on a second phone, and the refused-connection notice.** The pass is clean.

**This list exists because its absence has already cost a pass.** The appearance-persistence line
was never written down before the 2026-09-03 run, so the one thing it needed — a force-quit —
was not done, and the native storage backend is still unobserved. **Anything below that is not
checked off with a sentence saying what was seen does not count as passed.** Add a line here the
moment something becomes device-only, not when the pass is being planned.

Everything here is Android, and **the pass is not "clean on both" whatever the result** — nothing
in this repo has ever been compiled for iOS. The enrolment blocker is gone (confirmed active
2026-09-10); what stands between here and an iOS pass is `eas credentials` and then a first build,
which is Dev A's work rather than a wait. **An iOS pass will need its own lines**, and section 1's
are not reusable: there are no channels there, and by design **no alarm control at all**.

### 0. Before the pass can start

- [x] **A rebuild — and note the profile.** A `preview` or release build needs the
      `eas-build-post-install` hook that builds `@kairos/core`; without it the JS bundle phase
      fails outright (debt register). A `development` build skips that phase altogether, which is
      why the first two passes never met it. **A `preview` build has since been made and run
      (owner, before run 5)** — the hook holds. Sign-in did not work on it, but that build
      predates #92, so it says nothing about the callback route.
- [x] **EAS `development` rebuild** — `f26e6d2d-6362-46a5-b6cf-9c217f679ef8`, building 2026-09-12
      off `main` at `2d951c3`. Non-negotiable because `expo-notifications`, `op-sqlite` and
      `expo-crypto` are native modules: a shelf build cannot deliver an alert or open the synced
      store at all. Day to day Metro hot-reloads; only native changes need a rebuild. **The JS it
      runs is this machine's**, so what the pass exercises is whatever `main` is checked out
      here — and `apps/mobile/.env` is what configures it.
- [x] **Seeded and read on run 5** — the 40-appointment day, back-to-back blocks and all-day
      events, all of which drew and behaved correctly. SSD §7.3's awkward cases are where the
      interesting defects have always been; none of them is in the board.

### ~~1. FR-6 reminders~~ — **closed on run 4 (2026-09-10), by the owner**

- [x] **A notification actually arrives**, on time — run 2, after the exact-alarm permissions.
- [x] **Every alert on an event fires, and on the minute.** Run 2: all of them.
- [x] The permission prompt appears, and refusing it degrades rather than breaks.
- [x] **The Android channel** as it reads in the system settings app.
- [x] Editing an event **re-lays** its alerts; deleting it cancels them.
- [x] **The alarm.** Run 4: _"alarms are working fine now… Vibration and sound work well."_
- [x] **Do Not Disturb.** Run 4: DND silences both sound and vibration, and **the owner accepts
      that as correct behaviour.** So `bypassDnd` and its special-access grant are **not** being
      pursued — this is now a decision taken, not an open question, and the run-2 finding that
      One UI ignores `USAGE_ALARM` under DND stands as recorded rather than as something to fix.
- [x] **The notification icon.** Android draws its own default. **Accepted by the owner on
      2026-09-10** — it reads fine on the alert, and this box is closed rather than carried into
      the dogfood.

> ⚠️ **One thing does not reconcile, and it is recorded rather than resolved.** The build on
> `main` since #60 sets the alarm channel's sound to `null` on `event-alarms-v3`, so a correctly
> built binary **cannot play a tone**. Run 4 reports one. The likeliest explanation by far is that
> the phone was carrying the pre-#60 `preview`, in which case **the silent alarm has still never
> been observed** — but the owner has closed the section and that is their call, so it is closed.
> **What this costs:** if a tone is playing on a current build, `AlarmChannelModule.kt` is not
> doing what its own tests and doc comment say, and the first person to notice will be a
> dogfooder. Cheap to settle — one look at Settings → Notifications → `Event alarms` on the
> dogfood build, which will be made anyway.
>
> **Run 5 (2026-09-12): the alarm works — "vibration and sound work well" — and the owner ticks
> it.** What run 5 adds is that in practice the alarm's only distinct behaviour is the vibration,
> which turns this from a discrepancy to chase into a question about whether the feature earns
> its place at all: [#97](https://github.com/tux1235/kairos/issues/97). Settle the tone only if
> the alarm stays.

> **The `USAGE_ALARM` question is now live.** DND ignoring it was the last thing the attribute
> might have bought, and the owner has accepted DND silence. `audioAttributes` is the **only**
> reason `apps/mobile/modules/alarm-channel` is a native module — `expo-notifications` can set a
> null sound from JavaScript but omits `audioAttributes` from `NotificationChannelInput`. If the
> attribute now buys nothing observable, **the whole directory can go and
> `setNotificationChannelAsync` can do the rest.** Not urgent, and not to be done on a hunch: it
> still routes the channel to the alarm volume stream rather than the notification one, which is
> worth one check on the dogfood build before deleting anything.
>
> **Run 5 folded this into [#97](https://github.com/tux1235/kairos/issues/97), and the owner
> decided it on 2026-09-13: the alarm stays, as the editor's switch alone.** On means the phone
> vibrates; off means an alert makes only its sound, because the alert channel is now
> `event-alerts-v2` with vibration off (`event-alerts` is deleted). The Settings `Alarm` row is
> gone, which also removes the part a denied permission made unreachable. **UI only, by the owner's
> instruction:** `modules/alarm-channel`, `openAlarmSettings` and the `alarm` flag all stay.
> **Device pass:** an alert with Alarm off sounds and does not vibrate, with Alarm on it vibrates,
> and Settings → Notifications shows one `Event alerts` row.

### 2. NFR-9 and the FR-12 undo — **run 2 saw it; one line is still unwitnessed**

- [x] **The undo strip** on the editor sheet after a sentence is read — run 2: appears, restores
      the rows, goes away when the draft moves on.
- [x] **The failure strip — closed as a test, not as a sighting (2026-09-10).** The device pass
      was retired: the failure it provokes needs ~20,000 events or a filled 256 GB volume, and the
      behaviour was already covered in jsdom. The one real gap — which sentence wins when two
      stores fail at once — is now a test in `write-failure.test.tsx`. See the note below for what
      stays unwitnessed and why that is accepted.
- [x] **The search-screen offset** — run 2 looked and judged it fine. The strip floats ~58dp above
      the bottom edge on the search screen, where the tab bar stands down; it does not read as
      broken, so the host-asks-the-bar fix stays unbuilt.
- [x] Both strips on the **night bench** as well as the day one — run 2.

**Why this box is closed rather than run, 2026-09-10.** The recipe that stood here filled the
phone's storage over `adb` to make `AsyncStorage.setItem` raise for real. Three things retired it.

**The failure is vanishingly rare.** A `StoredEvent` encodes to roughly 200–400 bytes and
recurring events are stored as series masters, so AsyncStorage's 6 MB ceiling is about **20,000
events** — six or seven years at eight events a day. Filling a 256 GB S24 to provoke the other
route means writing a quarter-terabyte of zeroes. Neither happens in a dogfood week.

**NFR-9 is not what this box was closing.** The requirement reads _"99.5% API availability target.
**Sync** failures must be visible and retryable, never silent"_ — sync, not storage. There is no
API call and no sync engine in `apps/mobile`, so NFR-9 cannot be judged in either direction yet.
The strip is an early stand-in, and the debt register already says so: sync is "the second caller
NFR-9 names, and it reports through the same `NoticeProvider`." **NFR-9's real exam arrives with
[#69](https://github.com/tux1235/kairos/issues/69)**, alongside NFR-2's, where a failed write is
routine rather than freakish — airplane mode, a tunnel, an expired token.

**The logic was already covered.** `apps/mobile/test/write-failure.test.tsx` had seven tests
through the real `catch` path, including the one that matters most — _"writes what the store holds
now, not the payload that failed"_, the retry-resurrects-deleted-data bug. The genuine gap was the
**priority order with two failures outstanding at once**, which no screen can provoke (the board
reads the settings, the Settings screen writes them) and which no test covered. **That gap is now
closed by a test rather than by a finger:** _"states the costliest of two outstanding failures, not
the first to arrive"_, verified to fail when `ORDER` is inverted. Eight tests green.

**What remains unwitnessed, and is accepted:** that `AsyncStorage.setItem` genuinely raises when
SQLite hits `setMaximumSize`. Everything downstream of the `catch` is proven; the trigger is
inferred from the AsyncStorage source (`ReactDatabaseSupplier`, `BuildConfig.AsyncStorage_db_size`
defaulting to 6 MB, no override in this repo). Not worth a device pass to settle.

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
- [x] **The clock wheels still spin at 60fps now their ends join** — run 6, both platforms (2026-09-15): a looping column
      is its options over and over, so the minute wheel mounts 180 rows where it mounted 60 and
      the hour wheel 120 where it mounted 24. Open the editor's start and end pickers, flick each
      column hard, and watch that `59` runs into `00` with no seam and no stutter. Run 3's numbers
      predate this.

### ~~6. Never covered by anything, here or in CI~~ — clear on run 1 (2026-09-09)

- [x] **Dynamic Type at large sizes.** Rows have no fixed height by design; this is where that
      promise is tested. The month grid and the time grid are where it will break first.
- [x] A **40-appointment day under a real finger**, including the 44dp touch band on short blocks
      and the picker sheet that asks which of two stacked blocks was meant.
- [x] The two **knowingly sub-44dp targets** (an inert month chip, a 24dp all-day chip) as they
      actually feel, which is the evidence the deferred "+2 more" band needs.

### 7. The account, and the calendar it syncs — run 5 reached it, and it is half through

**Signing in is done, and sync is live since #98's WebSocket fix.** All three routes end in a
session with the right address; #94 was fixed in two gates (JWKS URI, then audience). What is left
is [#117](https://github.com/tux1235/kairos/issues/117): the same witnesses on a `main` build, a
concurrent edit, the shared-phone sequence, and the refused-connection notice on a device.

- [x] **A magic link tapped on the phone ends on the board, signed in** — run 5, and the first
      time this has worked on any target: before #92 there was no route to land on. Settings shows
      the account with the right address. **Two things came with it**: the sheet stays open and
      nothing says it worked ([#95](https://github.com/tux1235/kairos/issues/95)), and the
      PowerSync 401 begins and repeats from that moment (#94). **A refused link is still
      unwitnessed** and still says nothing (debt register).
- [x] **The emailed code** (#86) — run 5: signs in, and the code is **8 digits**, confirming on
      hardware what the live `curl` run found. Same two companions as the link: the sheet stays
      open (#95) and the 401s begin (#94). The keyboard covering the sheet while the address is
      typed is [#96](https://github.com/tux1235/kairos/issues/96).
- [x] **Google** — run 5: works, the first thing to go through the provider since it was turned
      on 2026-09-11. It comes back through `kairos://auth/callback`, which #80 allowlisted. The
      401s follow it too (#94).
- [x] **A sign-in that worked says so** — run 6, both platforms (#95, 2026-09-15): the strip above the tab bar reads
      `Signed in as <address>` after each of the three routes, `Dismiss` takes it away, and a
      sign-out takes it away if it is still showing. jsdom-tested; never seen on a phone. Needs a
      build newer than `a8dcaf1e`.
- [x] **Turning an alert or the alarm on is what asks for notifications** — run 6, both
      platforms (#97, 2026-09-15). On a
      phone that has **never been asked**: the first alert raises the OS prompt and a second one
      does not. With notifications **denied**: the alert rows and the Alarm switch are all still
      there, the editor's strip reads `This phone won't deliver alerts for Kairos…` with
      `Open settings`, and — the part only a device can show — granting it on that screen and
      coming back clears the strip **without a restart** (the permission is re-read on resume).
- [x] **Replication, both ways, live** (#69, NFR-2). **Up**: an event made on the phone is in
      Postgres with the right columns — `start_utc` `2026-09-12 12:00:00+00` for a 14:00 Europe/Zagreb
      event, `tz` beside it, SSD §6.4 holding on hardware. **Down**: a row inserted server-side arrived
      on the board **without a restart** once #98's WebSocket transport was in — witnessed by the owner
      2026-09-13 on the integration build (`integration/p2-device-pass`), and **on `main` builds,
      Android and iOS, run 6** (#117 item 2).
- [x] **Airplane mode** (criterion 3). Reading and writing offline is fine, and the queued writes
      **drained when the network came back**, and Settings' Data source row flipped between `Synced with
your account` and `Waiting to sync` — the owner, 2026-09-13, integration build; `main` builds,
      Android and iOS, run 6.
- [x] **Token refresh** (#117 item 3): a session left open past the hourly JWT expiry kept syncing
      — the owner, 2026-09-13, integration build.
- [x] **A refused connection is stated** — run 6, owner (#117 item 1, NFR-9): the `connection` notice after a
      `PSYNC_S21…` refusal survives a retry with fresh credentials. jsdom-tested; not yet seen on a
      device — it needs the instance to refuse the token (e.g. a wrong audience on a staging instance).
- [x] **A conflicting concurrent edit** — run 6, owner, two phones (criterion 4, #117 item 4): the same event edited on two
      phones; last write wins and both boards agree.
- [x] **The sign-in handover** — **run 6: a second sign-in refills the board**, both platforms, so
      the empty board below was #98. Run 5: **passes on the way in.** Events typed before signing in
      moved into the account and the 46-event fixture did not. **Signing in a second time left the
      board empty** — sign-out clears the replicated tables by design, and the re-download that
      refills them needs a live connection, so this is most likely #98. **Re-test once #98 is fixed;
      if it survives that, it is a defect in its own right.**
- [x] **Sign-out on a shared phone** — run 6, the whole sequence on `main` builds, both platforms
      (#117 item 5, rewritten for #106/#111): signing out **keeps**
      the board and Settings reads `This device` with the last account's caption; signing back in
      as the same account picks it up unchanged; **a different account's sign-in replaces it** (and
      states any queued writes it drops). #106 and #111 were device-confirmed individually; this
      box wants the whole sequence on a `main` build.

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
- **P3** Multi-account UI, per-calendar and per-event colour, tags & visibility (FR-13, ADR-006), sync status / error surfaces, conflict banners.
- **P4** Schedule Job creation wizard, constraint editor, solution comparison view, publishing flow.
- **P5** Tasks on the calendar surface first (FR-14, ADR-006); account-free availability grid (D-2, mobile-web-first, sub-60s, no login); schedule overlay UI (D-3).
- **P6** Paywall & upgrade flows, onboarding, widgets + iOS Live Activity + assistant intents + share-sheet capture (FR-11, ADR-006), full accessibility pass (NFR-6).
- **P7** Beta fixes only; store listings, screenshots, privacy manifests.

**Build against mocks (MSW):** exercise the awkward cases from day one — 40-event days, events crossing DST, all-day events in the wrong time zone, a failed sync.

---

### Dev B — Platform & Data → roadmap

- **P0** With A & C: scaffold, GitHub config, ADRs; own CI/CD, branch protection, CODEOWNERS.
- **P1** Supabase project, full schema migration, RLS policies, auth (magic link, Apple, Google), API skeleton generated from OpenAPI.
- **P2 (critical)** Local event CRUD through sync, PowerSync configured, client sync schema.
- **P3 (lead)** Google Calendar two-way sync, Microsoft Graph, CalDAV; incremental sync tokens; invitation send/receive via iTIP (FR-8); ICS import/export (FR-10, from P2 — ADR-005).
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
