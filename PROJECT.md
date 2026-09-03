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

Last updated: 2026-09-03 (thirteenth sitting, Dev A) — **`DESIGN.md` describes the world that is
actually built.**

`a/p2-design-md-tension`. The record opened "# Design — Station Time" and documented a palette,
a radius scale and a stepper that have not been the build since the ninth sitting; it now
documents **Tension**, derived from `tokens.ts` and the components rather than from intentions,
through `/impeccable document` as CLAUDE.md §5 requires. The two entries this file flagged as
wrong _because of_ the twelfth sitting are corrected rather than carried over: the pager's drawn
chevrons are recorded as the one exception to "no icon set", and the hour gutter is sized against
`ALL-DAY`, not against a `12:00 AM` reading the product no longer has.

Two changes of substance beyond the world swap, both chosen deliberately:

- **It follows the official DESIGN.md spec now** — YAML token frontmatter plus the eight canonical
  sections in order. Headings take the spec's US spelling (`Colors`, `Typography`) because
  spec-aware tooling parses on the exact string; **prose and every token name stay British**, as
  `PRODUCT.md` requires. That is the one place in the repo where the language rule yields, and it
  yields to a parser, not to taste.
- **The signature is corrected.** The old record named the Hilfiker sweep as the product's one
  continuous motion. `TimeGridView` says the opposite in as many words — the rail steps on the
  minute boundary and nothing else on the board moves — and the actual signature is the press
  spring on the controls. The file now says what the code does.

Merged forward rather than rewritten: the 44dp touch-band reasoning, the ask-don't-guess doctrine
and its picker sheet, the month-cell-is-the-target rule, and both knowing exceptions to the 44dp
floor. Those describe behaviour the world change never touched.

Docs only — no code, no contract, no schema, no migration. `pnpm format:check` clean.
Last updated: 2026-09-03 (session end, thirteenth sitting, Dev B) — **the OpenAPI
breaking-change diff SSD §8.4 asks for, and that `openapi.yaml`'s own header comment has
promised since P0, now exists and runs in CI.**

Session started by pulling 12 commits this checkout was behind (`e6197e2` → `d941b0a`) — a
prior sitting had left uncommitted, stale WIP in the working tree that duplicated what had since
merged as #17 (byte-identical, diffed to confirm) and conflicted with Dev A's later `packages/ui`
rewrite (#19). Stashed rather than discarded (`git stash`, not dropped — still recoverable),
then the tree was reset to a clean pull. Nothing here was lost; see git stash if it ever needs a
second look, though the diff confirms there is nothing left to recover.

New `scripts/openapi-breaking-diff.mjs` (root-level, not inside any stream's package — it is
tooling, not product code) parses two versions of `packages/contracts/openapi.yaml` with the
`yaml` package (added as a root devDependency) and flags: a removed path or operation, a renamed
`operationId` (generated client method names change), a parameter or request body that went from
optional to required, a removed response status, and — for named `components.schemas` — a
removed or retyped property or one newly added to `required`. Exit 1 on any finding. **This adds
no new endpoint, field or type — it only reads the existing contract, so it does not touch a
frozen surface** (CLAUDE.md §2); `packages/contracts/` itself is untouched.

Wired into `.github/workflows/ci.yml`'s existing `contracts-changed` job (`.github/workflows/`
is Dev B's own territory per CODEOWNERS): a new step diffs the PR base branch's copy of
`openapi.yaml` (via `git show`) against the working copy and fails the job on a breaking finding.
**Verified two ways, not just asserted:** run against the actual base/head pair from #17
(`2608be1^` → `main`, which added the event-write endpoints) — correctly reports zero breaking
changes, confirming a real additive contract change passes clean; and against a synthetic mutation
(a renamed `operationId` plus a removed `Event.title` property) — correctly caught both and
exited non-zero. `pnpm format`/`lint`/`typecheck` all clean with the new files in the tree.

**Deliberately not done, and why:** the same backlog line also asked to "generate API types from
`openapi.yaml`." That output belongs in `packages/contracts/src/types.ts`, which — unlike this
diff script — **is** the frozen surface (CLAUDE.md §2), and PROJECT.md already flags two prior
unprompted changes to a frozen surface as a pattern to stop repeating, not extend. Client types
stay hand-written, kept honest by the existing drift test, until codegen goes through the same
sign-off the contract itself requires. Split into its own line below so it doesn't read as done.

**Also not done, and needs a human:** applying `0002_rls_policies.sql` to the live Supabase
project (`izeepfiekmtttktvrqvp.supabase.co`) is still outstanding and still needs Dev C's
sign-off first (frozen surface, unchanged from prior sittings) — this session had no live
project credentials in the environment and a migration against a shared production project is
not something to run without both the sign-off and an explicit go-ahead. Left as open work below,
not attempted.

Last updated: 2026-09-03 (session end, twelfth sitting, Dev A) — **the editor remembers. An
event created on the board is still there after the app is closed and opened again.**

`a/p2-editor-persistence`, `[P2][FR-3]` — the item this file has carried as "held deliberately"
since the eighth sitting. `apps/mobile` only; **no frozen surface touched, so nothing here needs
sign-off.**

**The architecture question that item carried is answered: this writes to the device, not to the
API.** ADR-002 (Accepted) makes the on-device copy the source of truth for the UI, with sync
reconciling behind it, and NFR-2 requires a write that works with the network off. Wiring `save`
straight to `POST /v1/events` was the shorter road to an event that survives a reload and it is
the opposite architecture — it would have had to be unwound. #17's write endpoints therefore
exist and are still not called from the client, on purpose; calling them is the sync layer's
job. **The `openapi.yaml` review Dev A and Dev C still owe Dev B is unchanged and now
independent of this item** — it was never the thing blocking persistence.

- New `apps/mobile/src/event-storage.ts`: the key, a whole-array JSON blob, and a parse that
  validates every field rather than trusting the blob. `useCalendarEvents` keeps the exact
  interface it had (`save`/`remove`/`find`) and only its body changed, which is what that
  interface was written for in the seventh sitting.
- **`AsyncStorage`, not SQLite.** ADR-002 names SQLite via WatermelonDB, but that arrives with
  PowerSync and a schema; a three-method store over a few dozen events does not need one yet
  (CLAUDE.md §7). What survives the swap is the interface, not the storage.
- **`store.ready` gates the screen, and it is a correctness gate rather than a spinner.** The
  read is a promise on every target, so anything saved between first paint and the read landing
  would be silently overwritten by it. The board draws nothing until the read is in, which makes
  that window unreachable instead of merely unlikely.
- **The local id counter is now derived from the stored events.** It used to live in memory,
  which was right while the events did too; after a relaunch a counter restarting at 1 mints
  `local-1` on top of the `local-1` already on the board — a save that silently replaces an
  unrelated event, and only ever after a relaunch. Pinned by a test that fails without it.
- **A first run seeds the fixtures but does not write them back.** That write was in the first
  draft with a plausible-sounding reason (a deleted fixture event coming back), and a mutation
  test showed the reason was false: every edit writes the whole list, so the delete itself is
  what puts a calendar on the device. Removed.
- Settings' `Data source` row said "Fixtures — the API is wired up in P2", which is no longer
  true; it reads `This device — nothing is synced yet`.

⚠️ **New native dependency: `@react-native-async-storage/async-storage@2.2.0`** (the version
Expo SDK 57 pins). **Run `pnpm install` after pulling**, and note that this is a native module —
**the existing Android dev build does not contain it and must be rebuilt** before the device
pass below can run. The web target needs nothing; `build:web` bundles it and was re-run green.

**This one was seen, not only asserted.** 11 new tests in `calendar-persistence.test.tsx` drive
the real screen and unmount it between assertions, but a remount is not a relaunch — so the
whole loop was also driven through the **exported web build in headless Chrome over CDP**, at
390×780, across genuine `Page.navigate` reloads: a device with nothing stored opens on the
fixtures; New → type → Save puts the event on the board and writes storage; **it is still there
after a real page reload**; deleting a fixture event takes it off the board and it is **still
gone after another reload**, with the created event still beside it. Nine checks, all green.
The recipe is the same one the eleventh sitting wrote down and it is worth keeping.

`pnpm verify` clean, 10/10 turbo tasks, **704 tests** (`apps/mobile` 33 → 44).

Last updated: 2026-09-03 (session end, eleventh sitting, Dev A) — **the design overhaul is on
`main`, and the sheet scrolls on the web again.**

**#19 is merged** (`053333c`, squash). That is the whole of the last two sittings in one commit:
the **Tension** world, the week view, the wheels replacing the steppers, the appearance switch,
and both rounds of owner feedback from the phone. `packages/ui` + `apps/mobile` only — no frozen
surface touched. `Stepper` went with it.

**Then one owner report, reproduced and fixed: scrolling in the New event sheet did not work on
the web target.** It was ours, and it was the previous sitting's fix for the wheel:
`EventEditor` closed `Sheet`'s `scrollEnabled` while a picker was open so a drag would reach the
wheel on Android, and that lock was unconditional. On a browser it bought nothing — a wheel event
already belongs to whatever is under the pointer — and it cost the rest of the form. Measured in
headless Chrome at 390×780 with a picker open: **291dp of content below a bottom edge nothing
could scroll past**, with Ends, Location and Notes on the far side of it. The lock is now a
touch-platform measure (`Platform.OS === 'web' || showing === null`), and the same measurement
after the change reads 291 → 0 stranded, while a pointer over the picker still moves the picker
and not the sheet, so nothing chains. The test that asserted the old behaviour now asserts the
new one; `packages/ui` tests run through `react-native-web`, so **the web branch is covered and
the native branch is not** — that one is a device-pass check, below.

**How it was reproduced, for whoever needs to do it again.** No browser tooling in this session
either, so: `pnpm --filter @kairos/mobile build:web`, serve `dist` statically, and drive headless
Chrome over CDP on port 9333 — `Emulation.setDeviceMetricsOverride` for the viewport (**not
`--window-size`**, per the note further down), `Input.dispatchMouseEvent` with
`type: 'mouseWheel'` for a real gesture through the input pipeline rather than a
`scrollTop` assignment, which passes on a scroller no gesture can reach. The scripts were
scratch, not checked in; the recipe is the part worth keeping.

`pnpm verify` clean, 10/10 turbo tasks, **693 tests**, no count change (one test rewritten).

Last updated: 2026-09-02 (session end, tenth sitting, Dev A) — **six more pieces of owner
feedback from the phone, all closed on `a/p2-ui-feedback-round`.** Two were real bugs, three were
geometry, one was a gesture.

1. **The line down a day broke twice.** The bench drew a neutral hairline on every date cell
   including today's, the all-day band drew nothing at all except on today, and only the grid drew
   today's 2dp cord — so the rule under a date did not meet the rule between the columns. One
   `leadingEdge()` in `TimeGridView` now answers "what rule does this column's edge carry" and all
   three bands ask it. The body's scroll indicator is off with it: on the web target a classic
   scrollbar is laid _inside_ the scroller, so the grid was a column-width narrower than the
   header naming it.
2. **An all-day event could not be opened.** The chip in the band was a plain `View`, so turning
   the All-day switch on moved the event to the one place on the board nothing could reach it
   from — a one-way door out of its own editor. It is an `AllDayChip` button now, reporting
   through the same `onSelectEvents` a timed block does, at 24dp with no `hitSlop` (slop on
   stacked chips would silently resolve between them, which is the ambiguity `time-grid-hit.ts`
   exists to _ask_ about, in a band with no room to ask). **That 24dp is under the 44dp floor
   `PRODUCT.md` commits to, knowingly** — see the debt entry below.
3. **`PREV` / `NEXT` are drawn arrows.** `Button` takes an `icon` of `previous` | `next` and draws
   a chevron: two borders of a square turned a quarter, 2dp — the rod weight the board header and
   the sheet's top edge already close with — never `‹`/`›`, which are whatever the platform
   sans makes of them on three targets. The accessible name is now the _unit_ (`Next week`,
   `Previous month`), since a drawn arrow's only name is the one a reader hears.
4. **The `WEEK` segment bled into `MONTH`.** `onLayout` reports the border box and the indicator
   is placed inside the border, so `width / options.length` was one border too wide and started one
   border late per segment. `segmentWidth()` is exported and asserted; the indicator itself is a
   `ResizeObserver` jsdom does not have.
5. **AM/PM is gone from the whole product.** New `packages/ui/src/calendar/clock.ts` is the one
   clock reading — `hourCycle: 'h23'`, `00:00` to `23:59` — and the grid, the editor and the
   picker all take it from there. The hour wheel is plain two-digit numbers rather than an `Intl`
   hour, which is what removed `09 AM` sitting above a bare `00`. The gutter stays 60dp: the clock
   stopped being the widest thing in it, but `ALL-DAY` in tracked caps did not, and sizing to the
   clock truncates the label naming a whole row.
6. **The wheel could only be tapped, never spun.** A wheel is a `ScrollView` and it opens inside
   the sheet's own `ScrollView`; on Android the parent claims a nested vertical drag outright, so
   the wheel never moved. Both halves are closed: `nestedScrollEnabled` on the wheel, and
   `Sheet`'s new `scrollEnabled` turned off by `EventEditor` while a picker is open, so nothing
   competes for the gesture. `decelerationRate` goes `fast` → `normal`, which is what makes a
   longer flick carry further. The hour and minute columns close up around a fixed `WheelSeparator`
   colon, so they read as one time rather than two lists.

`pnpm verify` clean, 10/10 turbo tasks, **693 tests** (`packages/ui` 208, `apps/mobile` 33).
Design decisions taken through the Impeccable skill per CLAUDE.md §5.

**Not verified on a device, and this is the one thing to pick up first.** Every change above is
asserted in jsdom, and jsdom lays nothing out and scrolls nothing: the alignment, the chevron's
optical centring, the segment fill, and above all **whether a finger can now spin the wheel** are
all things only a phone can answer. There is no simulator or emulator on this machine and no
browser tooling in this session, so nothing was seen. The Android nested-scroll diagnosis for (6)
is the best reading of "taps work, drags do not" but it is a diagnosis, not an observation —
if a spin still does not reach the wheel on the device, the next thing to try is a `PanResponder`
with `Animated.decay` in place of the `ScrollView`, which owes nothing to gesture arbitration.

Last updated: 2026-09-02 (session end, ninth sitting, Dev A) — **the visual world changed, and
the editor stopped stepping.** Seven pieces of owner feedback from the first real sitting with the
app on a phone, taken in one branch (`a/p2-ui-feedback-round`): the week shows seven days at every
width; the midnight hour reading no longer straddles the top of the board; times and dates are set
with **wheels** rather than +/- steppers, to the minute; appearance in Settings is one Dark mode
switch; and _Station Time_ — the Swiss-signage world, one day old — is **replaced** by **Tension**,
chosen by the owner through a second Impeccable direction round. `Stepper` is deleted with the
steppers, and `shiftStart`/`shiftEnd`/`canShiftEnd` with it.

Last updated: 2026-09-02 (session end, fifth sitting, Dev C) — **first pass at P2's third item,
the deterministic natural-language parser (FR-12)**, in a new `packages/core/src/nl-parser.ts`,
test-first (CLAUDE.md §3): 24 new tests, 100% coverage. `parseEventText(text, { now, timeZone })`
recognises a duration ("for 45m"/"for 1h"), a clock time ("3pm"/"15:30"), a date ("today"/
"tomorrow"/a weekday, optionally "next"), and a trailing "at <place>" once those are stripped;
whatever's left, whitespace-collapsed, is the title. Reuses `civil-date.ts` and `timezone.ts`
rather than reinventing date arithmetic. **Never throws** — an unparsed input just comes back as
the title untouched, which matters because FR-12 explicitly frames this as "deterministic parser
first," hardened later (P6), not a finished parser.

Two deliberate scope calls, both documented in the module: **a start instant is produced only
when both a date and a time are recognised** — a bare "lunch thursday" or "standup 9am" alone
produces no start, because there's no sound default and guessing one would silently misfile an
event, so nothing is stripped from the title either in that case, meaning no information is ever
silently dropped. **No participant extraction** — "coffee with Ana" keeps "with Ana" in the
title verbatim, since resolving "Ana" to a real contact needs a data source this zero-I/O package
doesn't have (NFR-8); that's a later, higher layer's job. The location rule has a known, tested
v0 gap: "at" is only read as a place when it trails the stripped input (matching the FR-12
example's own word order), so "look at the calendar" misreads "the calendar" as a location —
pinned by a test, not hidden. Whole-repo `pnpm verify` clean, 10/10 turbo tasks, **640 tests**.

Last updated: 2026-09-02 (session end, fourth sitting, Dev C) — **first pass at P2's conflict
detection and free/busy computation**, in a new `packages/core/src/availability.ts`, test-first
(CLAUDE.md §3): 22 new tests, 100% coverage. Three pure functions over a deliberately narrow
`BusyEvent` (id + interval + `allDay` — not a full domain `Event`; Kairos has no single canonical
event type shared across `packages/core`/`packages/db`/`packages/ui` yet, and defining one is a
bigger decision than this module needed to make, so it wasn't made here):
`detectConflicts` (every pair of timed events whose intervals genuinely overlap — touching
edges don't count, matching the rule `packages/ui`'s time grid already established for lane
assignment), `computeBusyIntervals` (merge timed events into non-overlapping busy blocks, clipped
to a query range — touching blocks _do_ merge here, since there's no free seam between them), and
`computeFreeIntervals` (the complement of a busy list within a range). **All-day events are
excluded from both conflict detection and free/busy on purpose** — whether two all-day events, or
an all-day and a timed event, "conflict" has no clear default, and this module doesn't guess one.
That's an open product question for whoever designs the surface that needs an answer, not solved
here. No contract, schema or API surface touched — pure addition to `packages/core`, Dev C's own
territory. Whole-repo `pnpm verify` clean, 10/10 turbo tasks, **616 tests**.

Last updated: 2026-09-02 (session end, third sitting, Dev C) — **the civil-date helper
duplication debt is closed.** `civilKey`/`civilAt`/`civilDayNumber`/`localDayNumber` — byte-
identical copies in `packages/ui/src/calendar/month-grid.ts` and `time-grid.ts` — moved into a
new `packages/core/src/civil-date.ts`, test-first (CLAUDE.md §3): 11 new tests, 100% coverage,
written before the move. Both grid files now import the four functions from `@kairos/core`
instead of each keeping its own copy; `month-grid.ts`'s own comment had already named this as the
natural next step. Pure move, no behaviour change — confirmed by the untouched `month-grid`/
`time-grid` test suites (12 + 37 + 11 tests) staying green with zero edits. Whole-repo
`pnpm verify` clean, 10/10 turbo tasks, **594 tests**.

Last updated: 2026-09-02 (session end, second sitting, Dev C) — **all three branches from the
first sitting are now merged to `main`** (`6c4745f`, `0a8d892`, `5c05c6e`): the RRULE engine, the
200+-case golden-file suite, and the P4 benchmark fixtures. `gh` is **not** on this machine's
`PATH` — the earlier note below claiming it "installed and authenticated as `tux1235`" does not
hold here, so the three stacked branches were squash-merged locally instead of through a GitHub
PR (one commit per issue, matching the squash-merge convention SSD §8 asks of a real PR). Full
`pnpm verify` re-run clean on `main` after merging: 10/10 turbo tasks, **583 tests**. The three
local/remote `c/p1-rrule-engine`, `c/p1-recurrence-golden-suite` and `c/p4-benchmark-fixtures`
branches are now fully superseded by `main` and safe to delete whenever someone gets to it — left
alone here since deleting branches wasn't asked for. **The P1 exit criterion's recurrence clause
is now genuinely met on `main`, not just on a branch** — see Current phase below.

Last updated: 2026-09-02 (session end, first sitting, Dev C) — **the RRULE expansion engine
(FR-5) has landed in `packages/core`**, closing the stream's P0→P1 gap noted below: nothing had
been delivered since scaffolding. `packages/core/src/recurrence.ts` adds `parseRRule` and
`expandRecurrence` on top of the existing time-zone layer: FREQ=DAILY/WEEKLY/MONTHLY/YEARLY with
INTERVAL, COUNT, UNTIL, BYDAY (bare and ordinal, e.g. `2FR`/`-1SU`), BYMONTHDAY (incl. negative),
BYMONTH and WKST; EXDATE/RDATE; expansion is civil-calendar arithmetic first, resolved to a UTC
instant last, which is what keeps a recurring event's wall-clock time stable across a DST
transition (tested against `Europe/Zagreb`'s spring-forward). SECONDLY/MINUTELY/HOURLY and
BYSETPOS/BYWEEKNO/BYYEARDAY/BYHOUR/BYMINUTE/BYSECOND are deliberately unsupported — parsing one
throws `UnsupportedRRuleError` rather than silently mis-expanding, matching the solver's own
"fail loudly" rule. "This and all future" edits and detached instance overrides (`event_exception`)
are **not** part of this module — they're a layer on top, for a later issue. 42 new tests
(test-first, CLAUDE.md §3), `packages/core` coverage 100% statements/100% lines/97% branches
(NFR-8 gate is 90%). Whole-repo `pnpm verify` re-run clean (10/10 turbo tasks, 366 tests).

**Same sitting, second branch (`c/p1-recurrence-golden-suite`): the 200+-case golden-file suite
now exists** — `packages/core/test/golden/recurrence-cases.json`, 201 cases, plus
`recurrence.golden.test.ts` (NFR-3's gate). 183 cases (every FREQ, INTERVAL, COUNT/UNTIL, BYDAY
bare/ordinal/negative-ordinal, BYMONTHDAY incl. negative, BYMONTH, EXDATE/RDATE, and ~20 RFC
5545 §3.8.5.3 worked examples transcribed directly) were cross-checked against the independent
`rrule` npm package (v2.8.1) as an oracle — not derived from this engine, which would prove
nothing. 18 more cover DST transitions in `Europe/Zagreb` and `America/New_York` (weekly/daily/
monthly spanning both the spring-forward and fall-back boundaries, plus the spring-gap and
fall-ambiguous-hour edge cases), built from hand-computed civil-date sequences resolved through
the already-verified `zonedToInstant` — a legitimate, non-circular check, since it validates
candidate-date generation staying in civil-calendar space, not the offset conversion itself
(that's `timezone-cases.json`'s job). **Building this suite caught one real bug**, fixed in a
small commit on the first branch before the golden file was generated: `FREQ=YEARLY` with
`BYDAY`/`BYMONTHDAY` and no `BYMONTH` was silently searching only DTSTART's own month instead of
the whole year per RFC 5545 — now throws `UnsupportedRRuleError` instead. All 204 golden cases
passed on the first run after that fix — the oracle found nothing further wrong.
`packages/core` is now 284 tests; whole-repo total 577, `pnpm verify` clean (10/10 turbo tasks).
The oracle/generator scripts live in this session's scratchpad, not the repo — they're a one-off
generation tool, not something the suite re-runs.

**Same sitting, third branch (`c/p4-benchmark-fixtures`): the two `[P4 prep]` synthetic
fixtures SSD §5.2 (D-1) names exist now** —
`services/solver/benchmarks/fixtures/school-200-students.json` (25 subjects, 200 students,
6 exam halls, 2-week horizon, `max_per_day: 1` per student — the contract's actual expression
of "no two exams for one student on the same day", since that hard-constraint type doesn't
exist in the closed enum) and `club-6-coaches.json` (6 coaches, 4 mats, 20 classes, each coach
carrying a busy block so the fixture isn't trivially easy). Both generated deterministically by
`services/solver/benchmarks/generate_fixtures.py` (seeded, reproducible) — **not** placed in
`packages/contracts/fixtures/`, which is the frozen, three-way-signed-off contract-conformance
directory (CLAUDE.md §2); these are Dev C's own solver-benchmark inputs and belong in
`services/solver`. 6 new pytest cases in `test_benchmark_fixtures.py`: schema conformance,
SSD-scenario shape, referential integrity, and (usefully) which fixtures the _current_ P0
enforcement subset can actually run. **Smoke-tested against the real service, not just
asserted:** `/validate` reports both feasible (0 conflicts); `/solve` places the club fixture
in one attempt (~0.01s) but reports the school fixture infeasible — the P0 greedy placer
(longest-first, no backtracking) genuinely cannot pack 25 two-hour exams against 200 students
each capped at one exam/day. **That's not a fixture bug** — it's the fixture doing its job: a
real case the P4 CP-SAT model needs to beat, not one to water down until the stub happens to
solve it. `services/solver` now 39 tests; whole-repo `pnpm verify` clean again.

En route, reviewed (not signed off — that needs the actual humans, CLAUDE.md §2) the two
outstanding frozen-surface merges flagged below: #17's `openapi.yaml` additions and
`0002_rls_policies.sql`. Both read correctly from a Dev C perspective; neither touches
`packages/core`/`packages/contracts`. **This does not close the sign-off debt** — it's a diff
read, not the three-way review the rule requires — but it's one data point toward it.

Last updated: 2026-09-02 (session end, seventh sitting, Dev B) — the event write API, on a
branch, **not merged**. Dev A's blocked editor-persistence decision ("local store now, or wait for
the API") is answered: **the API is real now, in both modes.** `services/api` gained
`POST /v1/events`, `PATCH /v1/events/:id` and `DELETE /v1/events/:id`, backed by a new `EventStore`
data layer in `@kairos/db` (`event-store.ts`) with two implementations — an in-memory one, seeded
and unauthenticated, used whenever Supabase isn't configured (so it works today under `pnpm dev`
with no live project), and a Supabase-backed one, built fresh per request from the caller's own
bearer token, used once it is. Row Level Security (`0002_rls_policies.sql`) is the actual
authorisation boundary (SSD §12.2) — the store never queries with the anon key alone — and a write
to a calendar the caller doesn't own comes back `404`, never `403`: RLS makes the row invisible, so
a 403 would leak more than the 404 does. `GET /v1/calendars`/`GET /v1/events` now go through the
same store and require the bearer token once Supabase is configured; unconfigured, both still serve
the seed unauthenticated as before. 62 new tests, including an in-process fake-PostgREST double
(`packages/db/test/helpers/fake-postgrest.ts`) that exercises the RLS ownership boundary — one
user's write to another's calendar/event — without a live project.

**⚠️ That branch has since merged, as #17, and the sign-off it asked for did not happen.** The
note above was written before the merge and is left standing because it states the requirement
correctly: three operations were added to `packages/contracts/openapi.yaml`, a frozen surface
(CLAUDE.md §2), and it is on `main` with neither Dev A nor Dev C review. **This is the second
frozen-surface merge without sign-off**, after `0002_rls_policies.sql`; two is a pattern rather
than an accident, and the rule is now either enforced by branch protection or dropped honestly.
Nothing is wrong with the code — the point is that nobody checked, and client types are generated
from this file. **Dev A: this is what unblocks `apps/mobile/src/calendar-store.ts` — point
`save`/`remove` at these endpoints instead of `useState`.** The in-memory dev-store fallback means
integration doesn't wait on a live Supabase project or on Dev B's auth wiring.

**Eighth sitting (Dev A) closed the session here.** Two more merged Client PRs: **#15** commits the
EAS `projectId` `build:configure` wrote, and **#16** moves appearance to Settings alone, named
**System · Light · Dark** — Settings already had the full three-way control, so the board's
"Day board"/"Night board" cell was a second route to one setting under a second vocabulary;
`ThemeSwitch` is deleted. **And the Android device pass ran, on hardware, with no defects found**
(see below) — the first time any of this has been touched by a finger.

Sixth sitting (Dev A, prior) shipped three merged Client PRs: **#9** the month view is tappable,
**#12** the Android device pass is unblocked (`userInterfaceStyle` no longer pins native to the day
board, `eas.json` committed), **#11** the narrow-width debt was a mis-measurement (there is no
503dp floor; see debt for the two real defects it found instead), and **#14** fixed the first bug a
real browser click found (`locationX`/`locationY` don't exist on web; see debt, the trap is
repo-wide). ⚠️ **Do not stack PRs on a branch you intend to delete on merge** — squash-merging a
parent with `--delete-branch` auto-closes a child PR whose base just vanished, un-reopenable;
retarget the child to `main` first, or don't delete. **`main` is the only source of truth — branch
from it, not from a peer.**

---

## Current phase

**P1 — Skeleton & design system.** Started: 2026-09-01. P0 closed the same day.

**P0 is closed** — `pnpm dev` brings up mobile + web + API + solver on seeded data, one command,
all four surfaces ([ADR-003](docs/adr/ADR-003-p0-defers-client-scaffolding.md) closed;
[ADR-004](docs/adr/ADR-004-web-is-the-expo-router-target.md) records that `apps/web` is the Expo
Router web target, not a second app).

**Exit criterion (P1):** a user can sign up on device and see an empty, correctly-labelled
calendar in their own time zone; recurrence tests are green in CI.
→ The calendar renders correctly-labelled in a time zone, but it is the _seeded_ user's zone on
_fixture_ data. **Dev C's recurrence suite is on `main` and green in CI** — that clause of the
exit criterion is now literally satisfied. Closing P1 still needs Dev B's auth (to supply the
signed-in user's `home_tz`). **Dev A's P1 build work is done;
the exit is cross-stream.**

### Still open from P0

- [ ] GitHub _applied_: labels + milestones P0–P7, branch protection. `gh` is installed **and now
      authenticated** as `tux1235` (scopes `repo`, `workflow`, `read:org`, `gist`) — the earlier
      "not authenticated" note is stale. Nothing stops `gh label create` from `.github/labels.yml`,
      the milestones, or branch protection now; they are simply not applied yet.
- [ ] Competitor research: 3 apps each, one "worth stealing" issue each. **Human task.**
- [ ] ADR-001, ADR-002 and ADR-004 written but **not ratified**.

### What is actually verified green

⚠️ **After pulling, run `pnpm install` before `pnpm verify`.** #17 added `@supabase/supabase-js`
and this sitting added `@react-native-async-storage/async-storage`; until each is installed the
owning package's whole suite fails to load with `Failed to load url …`. That reads exactly like a
broken `main` and is not one. It has now bitten on three new-dependency pulls; it is the first
thing to try, not the last. The AsyncStorage one is also a **native** module, so an existing
Android dev build must be rebuilt before it will run on a phone.

`pnpm verify` = format + lint + typecheck + test. Re-run clean after editor persistence
(format:check, lint, typecheck, test all green, 10/10 turbo tasks): **704 tests, all passing, in
every package** — `packages/core` 341, `packages/contracts` 10, `packages/db` 38, `services/api`
24, `services/solver` 39, `packages/ui` 208, `apps/mobile` 44 (+11 for persistence). Counted from
this run, not from the arithmetic in older sittings' notes, which had drifted. `build:web` was
re-run green, and the exported build was driven in headless Chrome (see the top of this file).

**The board is measured, not eyeballed.** `document.scrollWidth` equals the viewport at 320 / 360
/ 390 / 430 / 503 / 520 / 1280, with no element overflowing, verified through CDP device-metrics
emulation. Anyone repeating this: **`--window-size` is not a viewport** — Chrome will not open a
headless window under ~500px on Windows and silently crops the capture instead, which is what
produced the phantom "503dp floor" this file carried for two sittings.

⚠️ **`pnpm format:check` fails on any checkout made before `.gitattributes` landed**, on ~86
files, and the fifth sitting's note that it "now passes" holds only on the machine that did the
renormalizing. Git stores LF, but `eol=lf` governs _future_ checkouts only — files already in a
working tree keep their CRLF, and Prettier wants LF. It is a one-command local fix with **no git
diff at all** (git normalizes CRLF working-tree content against an LF index, so nothing shows as
modified):

```
pnpm format        # rewrites the working tree to LF; `git diff --stat` stays clean
```

Worth Dev B knowing it is per-checkout rather than fixed, so the next person to clone does not
read a red `verify` as a regression.

✅ **Confirmed as environment-specific, not a code regression.** The fifth sitting flagged
`apps/mobile`'s tests failing to resolve `react-native-safe-area-context` and asked Dev A to check
a non-OneDrive checkout. On `C:\dev\kairos` all 23 `apps/mobile` tests pass. The failure is the
OneDrive pnpm store path, so it is a workstation fix (clone outside OneDrive), not a code one.

| Package              | Tests | Covers                                                                                                                                                                                                                                                                                  |
| -------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`      | 341   | Time-zone/DST golden files (35) + the RRULE engine's own tests (45) + the 200+-case RFC 5545 golden-file suite (204, NFR-3's gate) + the civil-date module (11) + conflict detection/free-busy (22) + the NL parser (24). 100%/98% stmt/branch — the 90% NFR-8 gate is a build failure. |
| `packages/contracts` | 10    | Schema compiles, fixtures validate, OpenAPI parses, operationIds unique.                                                                                                                                                                                                                |
| `packages/db`        | 38    | Migration hygiene (additive-only, `timestamptz`-only), RLS coverage, seed integrity.                                                                                                                                                                                                    |
| `services/api`       | 24    | Routes, range validation, degraded health (solver **and now Supabase**), 502 when the solver is down.                                                                                                                                                                                   |
| `services/solver`    | 39    | Contract parity with TS, `/validate` conflict codes, placement rules, job lifecycle, **the two `[P4 prep]` benchmark fixtures**.                                                                                                                                                        |
| `packages/ui`        | 152   | The views, the week-start rule, a11y, **both palettes**, theme, the editor, the 44dp hit test, **the tapped month cell**.                                                                                                                                                               |
| `apps/mobile`        | 23    | The calendar screen: which view opens, the week-start snap, paging, the edit loop, **month → day**.                                                                                                                                                                                     |

**The web bundle is now a CI step.** `pnpm --filter @kairos/mobile build:web` bundles every
route and statically renders it; CI runs it after `pnpm test`, because `pnpm test` never bundles
and a Metro-level break would otherwise go green.

---

## Where each stream stands

| Stream     | Owner | Status                                                      | Now working on                                                                                                                                                                                     | Blocked by                                                                                                                                                             |
| ---------- | ----- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client     | Dev A | **P2 in progress**                                          | Editor persistence landed — the calendar survives a relaunch, on the device rather than through the API. Still unverified on a phone, and the dev build needs rebuilding for the new native module | Signed-in `home_tz` (Dev B's auth). Nothing else                                                                                                                       |
| Platform   | Dev B | **in progress**                                             | OpenAPI breaking-change diff landed in CI. Event write API (#17) merged, still awaiting review                                                                                                     | Dev A + Dev C sign-off on the openapi.yaml change; Apple enrolment (human); Dev C review on the RLS migration; live Supabase access (human) to apply the RLS migration |
| Scheduling | Dev C | **P1 done; all three P2 items have a first pass on `main`** | `availability.ts` + `nl-parser.ts`, both unwired. Next needs Dev A or a product call                                                                                                               | —                                                                                                                                                                      |

> **Dev A = `matija-tusek`, Dev B = `marko-majstorovic`** (from commit authorship). **Dev C is
> still unassigned in CODEOWNERS**, though `c/` branches now exist and are merged (this sitting).
> CODEOWNERS still uses `@dev-a`/`@dev-b`/`@dev-c` placeholders, which assign nobody. Replacing
> them and enabling branch protection is now a minutes-long job — see Open decisions.

---

## Next 3 issues per stream (ordered — start at the top)

_Not yet created on GitHub (needs `gh` or the web UI). These are the agreed next units of work._

- **Client (Dev A):** _P1 shell, tokens, month view, the P2 time-grid engine, the day/week views,
  the `apps/mobile` screen harness, the event editor, the month view's tap, the **Tension** visual
  world, the **wheel pickers** and now **persistence** are done. Every surface on the board is a
  target, the board has run on a phone, and the calendar survives a relaunch. **What is left on
  this stream is a phone, an appearance setting, and a signed-in user's zone.**_
  1. `[P2][NFR-1]` **The device pass on this round. Do this before anything else.** Six owner
     fixes landed with jsdom as the only witness (see the top of this file), and jsdom lays
     nothing out and scrolls nothing. The one that matters most is the **wheel spin on a real
     Android phone**: if a drag still does not reach it, replace the wheel's `ScrollView` with a
     `PanResponder` + `Animated.decay`, which owes nothing to gesture arbitration. Check with it:
     the header rule meeting the column rule in the week view, the chevrons' optical centring in
     the pager, the segment fill not touching the next label, and `ALL-DAY` whole in the gutter.

     **New, and it needs the same phone — plus a rebuilt dev build.** Persistence landed this
     sitting on `@react-native-async-storage/async-storage`, a **native** module: the dev build
     currently on the phone does not contain it, so `eas build` (or the local dev-build command)
     has to run before any of this can be checked. What to check once it does: **create an event,
     force-quit the app, reopen it, and see the event still there** — the whole loop is verified
     on the web target through a real browser reload, and AsyncStorage's native backend is a
     different implementation behind the same interface, which is exactly the seam a jsdom suite
     and a headless browser both run straight past.

     **Also new, and it needs the same phone.** The sheet's scroll lock is now web-exempt (see the
     top of this file), so the two platforms take different branches and only the web one has a
     test.
     On the device, with a picker open, check both halves at once: **the spin still reaches the
     wheel** (the lock is doing its job), and **Ends / Location / Notes are still reachable** —
     they sit ~290dp below the fold with a picker open, and on native the sheet cannot be
     scrolled to them. If that is a real problem on a phone, the answer is not to unlock the
     sheet — it is to make an open picker not push the rest of the form down.

  2. `[P2][FR-15]` **Appearance persistence — the obvious next one, and now cheap.**
     `ThemeProvider` still holds the choice in memory, so a cold start follows the OS again and
     the one real setting in the product behaves like a toggle rather than a setting. The
     mechanism it needs now exists: `apps/mobile/src/event-storage.ts` is the shape to copy, and
     AsyncStorage is already a dependency. The one design question it does raise is genuine —
     `ThemeProvider` lives in `packages/ui`, which is pure and has no storage, so the read and
     write belong in `apps/mobile` and are handed down as props. That is a small decision, not a
     blocked one.
  3. `[P2][FR-3]` **The `openapi.yaml` review Dev A and Dev C owe Dev B**, for the write
     endpoints #17 merged without it (CLAUDE.md §2 — second occurrence, see Contract changes).
     **This is no longer coupled to the client's persistence**, which is on the device by design;
     the review is owed on its own terms, because a frozen surface changed without the sign-off
     it requires and the client's generated types come from that file.
  4. `[P2]` **Pick up the `home_tz` item below the moment Dev B's auth lands** — it is the last of
     Dev A's P1 exit, and P1 cannot close without it.

  Still owed and still blocked: `[P1][FR-4]` render the **signed-in** user's `home_tz` instead of
  the hard-coded fixture zone. **Waiting on Dev B's auth** — pick it up the moment that lands, as
  it is the last of Dev A's P1 exit.

- **Platform (Dev B):**
  1. `[P2][FR-3]` **Event write API + data layer — done, awaiting review.** Branch
     `b/p2-event-write-api`: `POST`/`PATCH`/`DELETE /v1/events` in `services/api`, an `EventStore`
     interface in `@kairos/db` with in-memory (dev) and Supabase (RLS-scoped, per-request bearer
     token) implementations, and the corresponding `openapi.yaml` additions. **Open a PR and get
     Dev A + Dev C sign-off** — it's a frozen-surface change (CLAUDE.md §2), same as the still-open
     RLS sign-off below. Once merged: unblocks Dev A's editor persistence (previous section).
  2. `[P1][FR-1]` Supabase project + auth. **Partly done:** project live at
     `izeepfiekmtttktvrqvp.supabase.co`; magic link (on by default) and Google both confirmed
     working — `/auth/v1/settings` reports `google: true`, and `/auth/v1/authorize?provider=google`
     302s to `accounts.google.com` with the right `client_id`/`redirect_uri`. **`SUPABASE_URL` /
     `SUPABASE_ANON_KEY` are now wired into `services/api`'s `/health` check** (2026-09-02): when
     both are set, `/health` pings the project's PostgREST root with the anon key and reports
     `dependencies.database` as `ok`/`unreachable` instead of the old hardcoded `'skipped'`; unset
     stays `'skipped'`. This is a health check only — no `/v1/me` or auth middleware exists yet,
     and none was added, because exposing the signed-in user (e.g. `home_tz`) needs a new endpoint
     in `packages/contracts/openapi.yaml`, a frozen surface requiring all-three sign-off (CLAUDE.md
     §2). **That sign-off conversation is the real next step for Dev A's blocked `home_tz` item.**
     **Still remaining:** Apple Sign In (needs a paid Apple Developer enrolment — human task).
  3. `[P1][NFR-10]` `0002_rls_policies.sql` — RLS + policies for all six P0 tables. **Merged to
     `main`, but Dev C never signed off** (frozen surface, CLAUDE.md §2), and it has **not been
     applied to the live Supabase project**. Both still outstanding.
  4. `[P1][NFR-10]` **Apply `0002_rls_policies.sql` to the live Supabase project** — still
     outstanding, still needs Dev C's sign-off first, and needs a human with live project
     credentials; no environment in this session had them.
  5. `[P1]` **Generate API types from `openapi.yaml`.** ✅ **The other half of this line — the
     breaking-change diff in CI — is done** (thirteenth sitting, see top of file):
     `scripts/openapi-breaking-diff.mjs`, wired into `.github/workflows/ci.yml`. Type generation
     itself still isn't: its output belongs in `packages/contracts/src/types.ts`, a frozen
     surface, and this stays undone until it goes through the same sign-off the contract itself
     requires — not built unprompted, per the pattern already flagged below.
- **Scheduling (Dev C):** ✅ **All three of P2's named items (SSD §7 roadmap: "conflict
  detection, free/busy computation, first natural-language parser") have a first pass on
  `main`** — `availability.ts` and now `nl-parser.ts` (see top of file), both test-first, both
  100% covered, neither touching a frozen surface. P1 recurrence work is merged too, ending the
  since-P0 silence flagged in every prior sitting (`6c4745f`/`0a8d892`/`5c05c6e`, squash-merged
  locally since `gh` isn't reachable on this machine). `pnpm verify` clean, 10/10 turbo tasks,
  **640 tests**. **Every remaining item below needs another stream or a product call Dev C
  shouldn't make alone** — this is a real stopping point for solo Dev C work, not a queue that
  ran dry by accident.
  1. `[P2]` Wire `detectConflicts`/`computeBusyIntervals`/`parseEventText` into something that
     uses them — right now all three are tested in isolation with no caller. Needs Dev A: where
     does a conflict warning surface, where does NL entry live in the editor, what triggers a
     free/busy query. Bring Dev A in on the design before building the wiring, not after.
  2. `[P2]` Two open product questions, both documented where they're deferred rather than
     guessed: what does an all-day event "conflicting" with anything mean (`availability.ts`);
     and whether a bare weekday/time without its pair should default to something instead of
     producing no result at all (`nl-parser.ts`). Both need a human call, not an engineering one.
  3. `[P4 prep]` Once CP-SAT design starts, the school fixture's genuine infeasibility under the
     P0 greedy placer (see above) is a ready-made regression case: solving it is a real exit
     signal for the new model, not just "does it run."

---

## Open decisions needing all three

- **⚠️ The typeface for _Tension_.** The world has **no face of its own**: the build falls
  through to the platform sans, rendering as SF on iOS, Roboto on Android and the browser
  default on web — three faces where `PRODUCT.md` commits to one design language. Raised
  against Station Time and unchanged by the world swap; `DESIGN.md` still records it as this
  world's largest open decision. Raised by the Impeccable finish review and deliberately not fixed there, because
  self-hosting a face is a licensing commitment for the whole team. **This is the single largest
  thing standing between the client and its own craft ceiling**, and the reviewer's disposition
  stayed at `fix` on this item alone. Decide the face and the licence together, then it is a
  one-file change (`tokens.ts` + `Text.tsx`) plus an asset.

- **✅ Largely settled for Android (2026-09-02): the dev-build route works and Kairos now runs on
  a phone.** The decision below stands unchanged for **iOS**, which no free route reaches. Read the
  rest as the record of how the Android answer was chosen.

- **⚠️ The Expo SDK pin has locked the whole team out of Expo Go, so nobody can run Kairos on a
  phone.** The project is on **SDK 57** (`expo@57.0.18`, `react-native@0.86.3`, `react@19.2.3`);
  the newest Expo Go on the App Store is **SDK 54**. Expo Go only loads the SDK it ships with, so
  three versions is not review lag anyone can wait out. **Confirmed end to end on 2026-09-01** on
  an iPhone 17: a tunnel connects, Expo Go opens, reads the manifest and refuses the project.
  Nothing about the network is in the way — LAN, firewall and QR were all ruled out first.

  This reclassifies the "never run on a device" debt below. It has been recorded as something
  nobody got round to; it is actually **structural**, and it puts the P2 device pass (NFR-1)
  outside the team's reach without a decision here. The options, cheapest first:

  1. **Android dev build via EAS. ✅ Scaffolded in #12 — this is the route taken.** Builds in
     Expo's cloud from Windows, installs as an APK, needs no paid account and no local Android
     SDK (this machine has none, and Java 21 but no `adb`). `eas.json` carries `development`,
     `preview` and `production` profiles; `expo-dev-client` is installed. Only an Expo login and
     `eas build:configure` remain, both human steps. It still needs an Android device, and it
     still never exercises iOS — so it narrows the gap rather than closing it.
  2. **iOS dev build via EAS — the recommended one.** Needs the **$99/yr Apple Developer
     enrolment this file already lists as owed** for Dev B's Apple Sign In, which SSD FR-1 makes
     mandatory for the App Store once any social login exists. That enrolment is already on the
     critical path and merely deferred, so one payment unblocks device testing _and_ FR-1.
  3. **Downgrade the monorepo to SDK 54.** The only free way to give all three developers Expo Go
     on both platforms. It drags React Native from 0.86 back to ~0.81 and disturbs Reanimated 4,
     `react-native-worklets` and the New Architecture setup — a monorepo-wide dependency decision,
     not a branch-sized one.
  4. **Stay on web.** ADR-004 makes `apps/web` the same component tree, so it stays useful for
     logic and layout. It can never exercise native touch targets, Dynamic Type or real gestures —
     which is exactly what the FR-3 editor's 44dp touch band is made of. That code is tested and
     has never been touched by a finger.

  **Also worth settling: was SDK 57 chosen deliberately at P0, or is it just what the scaffold
  produced?** If the latter, the team pinned itself out of Expo Go by accident. Either answer
  deserves an ADR.

  **What is still open after #12:** iOS. Option 2 (the $99 Apple enrolment) is unchanged and
  still on the critical path for Dev B's Apple Sign In, so it is one payment for two blockers.
  Android alone cannot check the iOS safe-area inset, Dynamic Type, or the sheet over the iOS
  keyboard, and PRODUCT.md commits to one design language across both.

- **⚠️ Enforce the frozen-surface rule or drop it. Two merges have now bypassed it** —
  `0002_rls_policies.sql` and #17's `openapi.yaml` — so it is a pattern, not an accident. A rule
  that is written down, required by CLAUDE.md §2 and SSD §7.3, and routinely ignored is worse than
  no rule: it makes the working agreement unreliable everywhere else too. Nothing is wrong with
  either change; the point is that nobody checked. **Assign Dev A / Dev B / Dev C by name**, replace
  the `@dev-a`/`@dev-b`/`@dev-c` placeholders in `.github/CODEOWNERS` — they currently assign nobody,
  which is why review never gets requested — and turn on branch protection requiring CODEOWNERS
  review for `packages/contracts` and `packages/db/migrations`. It is a minutes-long job and it is
  the only thing that will make the rule true.
- **⚠️ Ratify (or reverse) `.claude/settings.json` — decided by Dev A alone, needs B and C.**
  Impeccable was installed at user scope while CLAUDE.md §5 binds the whole repo, so Dev B and
  Dev C could not follow the rule. **Dev A resolved it by committing `.claude/settings.json`**
  (the repo's first `.claude/` file) declaring the `pbakaus/impeccable` marketplace and enabling
  `impeccable@impeccable`. On their next clone or restart, B and C are **prompted to trust and
  install a third-party plugin**, which also brings **2 harness hooks (`PostToolUse`, `Stop`) and
  4 agents** into their sessions. That is a real change to someone else's tooling and it was not
  agreed by three. **Confirm at the next sync — or drop the file and narrow §5 to Dev A.**
  It tracks the marketplace's `main`; upstream publishes no tags, and the `ref` field takes only
  a branch or tag, so there is no version to pin to. Everyone can drift to a new Impeccable
  version independently.
- **Ratify ADR-001, ADR-002 and ADR-004.** ADR-004 (`apps/web` is the Expo Router web target, not
  a second app) commits the team to one component tree for mobile and web.
- Find one real school / club / team as the P4 validation partner (do this in week one).
- Record the part-time effort multiplier against the SSD's ~23 focused weeks.
- P1: keep the hand-rolled `Intl`-based time layer, or adopt Temporal / Luxon before the RRULE engine is built on top of it.

## Design work goes through Impeccable — now installed

**Every design decision in this repo — visual design, layout, spacing, type, colour, tokens,
component appearance, dark mode — goes through the Impeccable skill (CLAUDE.md §5).**

**Installed 2026-09-01:** `impeccable@impeccable` v4.1.2, from the `pbakaus/impeccable`
marketplace (Apache 2.0). It brings 1 skill, 4 agents and 2 harness hooks (`PostToolUse`,
`Stop`); ~527 tokens always-on. **It loads at session start, so the session that installed it
cannot use it — restart first.**

**It is declared in `.claude/settings.json`, so a fresh clone offers it to everyone** — the repo's
first `.claude/` file. New devs are prompted to trust and install it; nothing is installed
silently. Personal overrides go in `.claude/settings.local.json`, which is gitignored: set
`"impeccable@impeccable": false` there to opt out for yourself. **This was Dev A's call alone and
still needs B and C — see Open decisions.**

Kairos is an **Operate** surface in Impeccable's terms: the visitor completes a task, so
scanability, consistency and native expectations outrank expression.

**Used five times. On 2026-09-02 it ran the direction round that replaced the world** (below).
Earlier, on 2026-09-01: the day/week views, a full visual overhaul, and its finish
review.** The shipped `impeccable-finish-reviewer` was run against the built world and returned
`fix` with eight material items. Seven were applied; the eighth is the typeface above. The review
also caught **three regressions the fix batch itself introduced** — a contrast failure hidden in
an opacity blend, a lost safe-area inset, and the tab bar left carrying selection on ink value
alone — all three repaired in the same commit. A second scoring pass marked every one resolved.
**Its disposition is still `fix`, not a pass**, because the typeface stays open: that is the
honest state to hand over. `/impeccable init` wrote
**`PRODUCT.md` at the repo root** — durable product truth (personas, positioning, the FR/NFR
constraints that shape interface work, and what is deliberately _absent_: no logo, no voice, no
real users, no design partner, so nothing downstream fabricates them). ⚠️ `PRODUCT.md` is **not**
this file — one letter apart. Keep them separate.

Two answers were recorded there as durable product truth, both Dev A's call inside Dev A's stream:

- **One Kairos design language on iOS, Android and web** (platform _affordances_ still honoured:
  system back, sheets, safe areas, Dynamic Type, 44pt/48dp targets). Follows ADR-004's single
  component tree; per-OS divergence would double the design and test surface for three people.
- **`packages/ui/src/tokens.ts` is binding** — P2 extends it, never re-picks it.

**`DESIGN.md` is now written**, from the built world rather than from intentions. Per CLAUDE.md
§5, when it and `tokens.ts` disagree the tokens are the build — fix both in one PR.

**The visual world is _Tension_** — a tensegrity column: matte carbon members held apart by cord
under tension, standing on a pale concrete bench. Chosen by the owner on 2026-09-02 from the
Impeccable direction round, seed `72af5209`, re-roll round 1, as the **dealt challenger** rather
than the roll's assignment. It replaced _Station Time_, which lasted one day: the owner did not
want the departure-board yellow and asked for a blue lead, rounder shapes, a gradient on the
primary action and a press that gives. **Do not restore Station Time's yellow, its red or its
squared-off corners** — that world is gone, not paused.

The source world's **red** cord is drawn **blue** here. That translation is named in the direction
contract: the owner pinned the accent, and red keeps its other job in the same system — a failed
member, which is `danger`.

Three of its rules are product-level, not styling, and `DESIGN.md` explains why:

- **A day is a structure in balance.** Appointments are rigid members; the free time between them
  is the cord that holds them apart. This is why `accent` is a line and never a fill.
- **`field` is a loaded member** — the primary-action plate, washed from `field` to `fieldLift`
  along the load. The wash is the only gradient in the product; anywhere else it is decoration.
- **`accent` is the cord and means tension**: now, today, selection, focus. Unlike Station Time's
  red it _may_ mark selection — that is what tension is — but it is always a line or a mark, never
  a ground. `field` and `accent` share the blue and are told apart by shape, never by hue.

**The signature moved.** The Hilfiker sweep went with Station Time; the now rail no longer
animates at all. This world's motion is the **give a member has under load** — `Button` presses on
a spring (`PRESS_SCALE`, `pressSpring`), the only spring in the product, and it stops under Reduce
Motion.

The build ran **code-led**: this machine has no image generation, so no comp round was possible
and `.impeccable/config.local.json` records `buildPath: code` as a per-machine fact. `.impeccable/`
is gitignored. The direction contract is at `.impeccable/build/contract.md` — **local only**, so
copy it into the PR description if the team wants it reviewable.

## Design-system changes

- **2026-09-02 — appearance moved to Settings alone, and is named the way a phone names it.**
  The board's `ThemeSwitch` ("Day board" / "Night board") is deleted, component and all. Settings
  already had the full three-way control, so the header's was a second route to one setting under
  a second vocabulary — the board said _night board_, Settings said _Night_, a phone says _Dark_.
  Settings now reads **System · Light · Dark**; _day board_ / _night board_ stay the palette names
  in `DESIGN.md` and the code, where they are precise, and stop being interface copy. It also
  gives the pager back a slot on the row that could not fit a fifth control at 390dp. Taken
  through Impeccable (`clarify`).

- **2026-09-02 — a pressed month cell is a rule, not a ground, and the whole cell is the target.**
  The cell carries three grounds already (`surface`, `surfaceMuted` outside the month, `today`) and
  the recessed one cannot recede further, so a pressed ground needed three new tokens for one
  interaction. It takes the board header's own 2dp `borderStrong` rule instead, inset as an overlay
  so the day number does not shift under the finger — one treatment over all three grounds, today's
  tint and red number untouched, no new token. Chips inside a cell stay inert: one caption line is
  far under 44dp and there is no room to give it a band. Taken through Impeccable (`polish`).

- **2026-09-01 — the drawn size of a thing and its tap target are two measurements.** A
  quarter-hour block is 18dp against a 44dp minimum, so the block keeps its true height and
  carries a 44dp touch band centred on it (`time-grid-hit.ts`). Where bands overlap the product
  **asks** rather than resolving to the nearest — a calendar that silently opens the wrong event
  teaches people not to trust it. Lanes disambiguate horizontally first, so a busy day is
  ambiguous only where blocks genuinely stack.
- **2026-09-01 — forms are ruled rows, never boxed fields**, and a sheet's depth is a 2dp
  `borderStrong` rule plus the new `scrim` token, never a shadow. `scrim` is a token rather than a
  hardcoded black because black over the night board's `#0A0C0F` is very nearly no scrim at all.
- **2026-09-02 — times and dates are set by a wheel, and the stepper is deleted.** Reversed from
  2026-09-01, which had chosen stepping _because_ the platform pickers are native modules and
  ADR-004 commits to one component tree including web. That reasoning still holds and the wheel
  answers it: `Wheel` is a `ScrollView`, which all three targets have, so no native picker and no
  per-platform fork of the editor. What did not hold was the quarter-hour: 09:07 was not a time
  this editor could express, and a date three weeks out was thirty presses away. Every row of every
  wheel is also a button, because a spin is unreachable without a pointer — and that is what the
  tests press, since jsdom scrolls nothing. The day/start/end rows each disclose one picker in
  place, one at a time, and the reading is drawn in the cord whether or not its picker is open: a
  value that only looks like a control once you have pressed it is a control nobody finds.
- **2026-09-02 — the world changed, so every ground changed with it.** `palettes.light` is the
  **day bench** (pale concrete, carbon ink) and `palettes.dark` the **night bench**. Same token
  names, one new role — `fieldLift`, the lit end of the primary plate's wash, which `tokens.test.ts`
  now holds to AA for both inks on the plate. `radius` gained `pill`, which is a member's end cap
  and the shape of every pressable in the product. `wash()` is the one gradient, and it is
  platform-forked on purpose: React Native draws it with `experimental_backgroundImage` and
  `react-native-web` with CSS `backgroundImage`, and neither understands the other's key — a
  component setting only one ships a flat button to the target it forgot.
- **2026-09-02 — today is marked with a node collar**, not with the word alone. At seven columns a
  cell is ~37dp on a 320dp phone and TODAY set in tracked caps does not fit; it clipped to "TODA…"
  in the month view. The collar is a filled cap around the date — a difference in _shape_, so
  NFR-6 still holds without colour doing the work — the word is kept wherever the column is wide
  enough (the day view, a three-column week), and every cell's accessible name says it in every
  case. PRODUCT.md's accessibility clause was amended in the same pass.
- **2026-09-01 — `Button` gained a `danger` variant: a ruled box in the destructive token, not a
  filled red one.** Under _Tension_ the reason is the same and the story is better: red is a
  **failed member**, and a solid red plate beside the action the user probably wants would shout
  the wrong thing.
- **2026-09-01 — fixed: `Segmented`'s indicator never left the first cell.** The "place without
  animating" guard was spent on the first render, when the control had not been measured and the
  cell width was still 0, so the real placement became an animation from 0. Any board opening on a
  segment other than the first left its indicator under the first one — which put the live cell's
  ink on an unlit ground and **made that label invisible**. The board opens on Week, so the word
  WEEK was missing from the shipped client. jsdom fires no `onLayout`, so no component test could
  have caught it; the browser pass did.

- **⚠️ The typeface is still the top open design decision**, and it survived the change of world
  unchanged. The build falls through to the platform sans, so it renders as SF on iOS, Roboto on
  Android and the browser default on web — three faces where PRODUCT.md commits to one design
  language. Self-hosting a face is a licensing commitment for the whole team. **Needs all three,
  and it is the single biggest thing standing between this world and its own craft ceiling.**
- **2026-09-01 — `Text` gained `caps` and `numeric`.** `numeric` is not cosmetic: it is the
  tabular-figures rule the whole timetable world rests on, and it needs a platform split because
  `react-native-web` silently drops React Native's `fontVariant`.
- **2026-09-01 — the day/week time grid's density is 72dp per hour.** Not a free number: a
  15-minute slot is then exactly 18dp, which is one line of `typography.caption` plus its 1dp
  border and 1dp padding. At the 56dp first tried, every slot on a 40-appointment day clipped its
  own label. FR-15's density control moves this later; until then it is load-bearing.
- **2026-09-01 — event blocks are the calendar colour at 14% over the surface, with a 50% border
  and the label in `colour.text`.** A block filled with an arbitrary calendar colour cannot
  promise 4.5:1 for its label (NFR-6); a near-white tint can, for any hue. Blocks clipped by
  midnight lose the radius and border on that edge, so a continuing event reads as continuing.
- **2026-09-01 — `colour.accent` `#3B82F6` → `#2563EB`, `accentPressed` → `#1D4ED8`.** The old
  accent was 3.68:1 on white — failing WCAG AA both behind a primary button's white label and as
  the 11px "Today" marker. Caught by the contrast assertions in `packages/ui/test/tokens.test.ts`,
  which now hold the line. Visible: every accent surface is a step darker.

## Contract changes since last phase boundary

_Pre-P1 entries pruned — `solver.schema.json` v1.0.0, `openapi.yaml` v0.1.0 and `0001_init.sql`
were all created at P0 and are unchanged since; the files and git hold the detail._

- **2026-09-01 — `packages/db/migrations/0002_rls_policies.sql` merged to `main`.** RLS +
  ownership/self-access policies for all six 0001 tables (SSD §12.2), additive-only. **It landed
  without the all-three sign-off a frozen surface requires (CLAUDE.md §2)** — Dev A has reviewed
  it, Dev C has not — and it has not been applied to the live Supabase project.
- **2026-09-02 — `packages/contracts/openapi.yaml` gained `POST /v1/events` and
  `PATCH`/`DELETE /v1/events/{id}`, plus `EventInput`/`EventPatch` schemas. Merged as #17
  ⚠️ without the all-three sign-off a frozen surface requires (CLAUDE.md §2, SSD §7.3)** — neither
  Dev A nor Dev C reviewed it. Second occurrence after `0002_rls_policies.sql`. `GET /v1/calendars` and `GET /v1/events` also gained a documented `401` path they
  didn't exercise before (they were already declared in the spec, just unauthenticated in practice).

## Known problems / debt

- **A storage write that fails is silent, and NFR-9 says it must not be.** `writeEvents` catches
  and `console.warn`s — on a browser with site data blocked, or a device out of space, the event
  is on the board and not on the disk and nothing says so. There is nowhere to say it yet: the
  banner NFR-9 describes is a designed surface, and inventing one inside a persistence change
  would have been inventing scope (CLAUDE.md §4). It belongs with whoever designs the sync
  status surface, through Impeccable (CLAUDE.md §5), and it is the same surface a superseded
  write needs — so it should be designed once, for both.

- **The stored calendar is a JSON blob, which is not what ADR-002 says the client's store is.**
  ADR-002 makes local SQLite (WatermelonDB) the source of truth with PowerSync reconciling. The
  blob is deliberate — a schema for a sync engine that is not here yet would be a guess — and the
  interface (`save`/`remove`/`find`, `readEvents`/`writeEvents`) is what survives the swap.
  Worth re-reading ADR-002 when the sync work actually starts rather than assuming this is it.

- **The web target's static pre-render no longer contains the board.** `store.ready` gates the
  screen, and `useEffect` does not run during static rendering, so `dist/index.html` now holds
  the shell and the tab bar and nothing else; the board appears on hydration. Arguably more
  honest than before — a server cannot know what is on someone's device — but it is a change in
  what the exported HTML holds, and whoever next owns the web shell should know it was chosen
  rather than broken.

- **This file is 970-odd lines against a ~150-line contract.** CLAUDE.md §0 says `PROJECT.md`
  records _state_, not history, and asks for aggressive pruning; instead every sitting has added
  a `Last updated:` block on top of the last, so eight sittings of narrative now sit above the
  sections anyone actually reads. Git holds the history. **The prune is a session of its own and
  wants a human deciding what stops being true** — nobody should fold it into a feature branch,
  and this sitting did not. Until then, the state starts at "## Current phase".

- **The sheet's scroll lock now branches by platform, and only one branch has a test.**
  `EventEditor` keeps `Sheet`'s scroll open on web and closes it on touch while a picker is open.
  `packages/ui` renders through `react-native-web`, so its tests can only ever assert the web
  branch; the native branch rests on the previous sitting's diagnosis of the Android nested-drag,
  which is still unobserved. Both are in the device-pass item above. The underlying shape is the
  real debt: an open picker pushes ~290dp of form below the fold, and the two platforms currently
  disagree about whether you can get to it.

- **`.impeccable/design.json` is gitignored, so only `DESIGN.md` is shared.** The sidecar written
  alongside the design record (tonal ramps, motion tokens, the component HTML/CSS the live panel
  renders) sits under `.impeccable/`, which `.gitignore` excludes as per-machine working state.
  That is the right call for build state and the wrong one for a generated artifact the whole team
  reads through — but unpicking it means splitting the ignore rule, which is a decision, not a
  cleanup. Whoever runs `/impeccable document` next regenerates it locally; nobody else has it.

- **An all-day chip is a 24dp touch target, under the 44dp floor `PRODUCT.md` commits to.**
  Knowingly, and it is the second documented exception after the month-view chip. A chip is one
  caption line; growing it to 44 pushes the grid a third of a screen down on any day carrying two
  all-day events, and `hitSlop` to reach 44 would overlap between stacked chips and resolve
  silently — exactly what `time-grid-hit.ts`'s picker sheet exists to prevent. The honest fix is
  a band that discloses (one chip drawn, "+2 more" opening a list), which is a product decision,
  not a styling one. Dev A, with FR-15.

- **`props.pointerEvents is deprecated. Use style.pointerEvents` on every `TimeGridView` render.**
  Pre-existing, emitted by `react-native-web` from inside a component tree this repo owns; it is
  noise in every test run and it is a deprecation, so it has an expiry. Not chased here — it is
  unrelated to this round and touching it would have widened the diff.

- **The dark-mode tab bar renders with the light palette on the _web export only_.** Visible in
  `.impeccable/review/phone-*-night.png`: the board is on the night bench and the bottom tab bar is
  still ivory. It is an artifact of expo-router's static pre-render — the first paint is baked at
  build time with the light scheme — and it corrects itself on the first in-app interaction
  (verified by toggling Dark mode in Settings and re-reading the computed styles). It does not
  occur on the native targets, which do not pre-render. Not chased: the fix belongs with whoever
  next owns the web shell.

- **⚠️ This file is 674 lines against a ~150-line budget** (CLAUDE.md §0: "keep the state portion
  under ~150 lines and prune aggressively"). It is still accurate, but accuracy is not the
  constraint — it is meant to be readable top to bottom in under two minutes at the start of a
  session, and it is not. Several sections are now history rather than state and belong in git:
  the P0/P1 narrative, resolved debt marked ✅, and the design-system entries older than the
  current phase. **Prune at the P1→P2 phase boundary**, which is the natural moment and stops this
  becoming a rolling chore nobody owns.

- **⚠️ `locationX` / `locationY` do not exist on the web target, and the types say they do.**
  Fixed for the grid in #14, but the trap is repo-wide and worth knowing before the next pointer
  feature. React Native's `NativeTouchEvent` declares both as non-optional `number`s, so
  TypeScript will never warn you. `react-native-web` does not route `Pressable`'s `onPress`
  through the responder system that computes them — its `PressResponder` calls `onPress` from the
  DOM **`click`** handler, and says so in its own source: _"The event's `nativeEvent` is a
  `MouseEvent` not a `TouchEvent`."_ A `MouseEvent` has neither field, so both read `undefined`
  and any arithmetic on them yields `NaN`.

  **And `NaN` defeats a range check.** `NaN < 0 || NaN > max` is `false`, so a guard written to
  reject out-of-range values reports an unusable one as valid. It then survived `hitTest`
  (matching nothing, so the touch looked like empty grid), `slotStartMinute`, and
  `clampToColumn` — `Math.min`/`Math.max` propagate `NaN` — before surfacing four functions and
  one component later as a date error. **Guard with `Number.isFinite` before comparing, not
  after.**

- **The appearance choice does not survive a restart.** `ThemeProvider` holds it in memory only;
  there is no `AsyncStorage` in the project and adding one was not in this unit. On a cold start
  the app follows the OS again. Dev A, with the rest of FR-15's settings persistence.
- **✅ Resolved (#11), and the "~503dp" diagnosis was wrong.** There was never a layout floor
  at 503px. Chrome cannot open a headless window narrower than about 500px on Windows, so
  `--window-size=390,844` rendered the page at ~503 and cropped the PNG to 390 — the earlier
  bisection measured Chrome's minimum window width, not Kairos. Re-measured through CDP
  `Emulation.setDeviceMetricsOverride`, which sets a real viewport, `document.scrollWidth` equals
  the viewport at **320 / 360 / 390 / 430 / 503 / 520 / 1280** and always did. **The lesson is
  the tooling one: `--window-size` is not a viewport. Use device-metrics emulation for any
  narrow-width claim in this repo.**

  The correct measurement then found two defects the wrong one had masked, both now fixed:
  - **The now reading was clipped at every width.** The 56dp gutter was sized against the hour
    labels (regular weight, 46.8dp); the now reading is bold and padded at 55.2dp, so it hung
    3.2dp off the left edge of the screen — on every viewport, since it was written. Gutter is
    now 60dp.
  - **The pager overflowed at 320dp**, putting the appearance control off the right edge. The row
    wraps, but React Native defaults a flex item to `flexShrink: 0`, so it sized to its four
    controls and never wrapped. `flexShrink: 1` engages it.

- **Nothing the editor writes survives a reload.** `apps/mobile/src/calendar-store.ts` is
  in-memory. See Dev A's next issue; this is the stopping point the seam forced, not an oversight.
  **A working API now exists for it** (`b/p2-event-write-api`, unmerged) — the remaining work is
  Dev A wiring the store to it once the branch is reviewed and merged.
- **✅ Fixed (#12): `app.json` pinned `userInterfaceStyle` to `"light"`, keeping native on the
  day board for the whole of P2.** `useColorScheme()` reports what the app declares it supports,
  so `ThemeProvider`'s `system` preference could never resolve to the night board on hardware;
  the web target reads `matchMedia` and was unaffected, which is why four browser passes and 286
  tests all stayed green over it. `apps/mobile/test/app-config.test.ts` now guards it. **The
  lesson generalises: `app.json` is the one input to this client that no test path here reads**,
  so anything decided in it is unverified unless asserted directly.
- **The month view's press state has never been seen.** Same cause as the editor sheet below:
  `react-native-web` ignores synthetic clicks for its pointer responder, so `pressed` cannot be
  captured headlessly. It is covered behaviourally by 4 component tests and 3 screen tests; the
  _rule_ itself wants one human look, on the device pass.
- **✅ The editor sheet has now been opened and captured in a browser, and doing it found a
  crash.** The old note here said `react-native-web`'s pointer responder "ignores synthetic clicks
  and CDP-injected mouse events alike". **That is wrong about CDP:** `Input.dispatchMouseEvent`
  drives the responder perfectly well — it is only `fireEvent`-style synthetic DOM events that do
  not. The first real click on open grid took the screen down with `RangeError: Invalid time
value`; see the entry below. **The whole class of pointer bug is automatable, and was not being
  automated.**
- **A fifth control does not fit the board header at 390dp.** New sits in the title row rather
  than the pager for that reason — worth remembering before FR-15 adds a density control.
- **`react-native-safe-area-context` is stubbed in the `apps/mobile` harness**
  (`test/safe-area-context.tsx`). Vitest loads that package through Node's own CJS loader before
  any Vite alias can redirect it, so it lands on the _native_ provider, whose codegen specs
  import Flow-typed React Native source. The stub substitutes only the source of the insets —
  the screen still reads them through the same hook — but it is the one place this harness is
  not running the real dependency. Revisit if a second native module needs the same treatment.
- **Drag-to-move and drag-to-resize do not exist.** An event's time is changed by stepping in the
  editor, in quarter-hours. Retargeting something months away is genuinely slow — the trade
  `DESIGN.md` records against adopting a native date picker, which would break the web target.
- **The current-time line does not tick.** It is read once per render, so it is correct when the
  screen is drawn and drifts while it stays open. A per-minute re-render is a battery decision
  this unit did not make.
- **Kairos has no icon set.** The navigator's placeholder triangles are now suppressed
  (`tabBarIcon: () => null`) rather than replaced, so the tab bar is labels only. Authoring a real
  mark is a design decision alongside the typeface, not a cleanup.
- **✅ 2026-09-02 — the client has run on an Android phone, and nothing was found wrong.** An EAS
  `development` build (dev client, internal distribution, SDK 57) installed and ran; the reviewer
  found no immediate bugs or major defects. **That is a real result, not an empty one**: it is the
  first time the 44dp touch band, the safe-area insets, the tab bar and the Hilfiker sweep have
  been touched by a finger rather than inferred from `react-native-web`.

  **What it does _not_ yet cover**, so nobody reads more into it than it says: iOS entirely (still
  needs the $99 enrolment); Dynamic Type at large sizes; a 40-appointment day under a real finger;
  and NFR-1's actual numbers, which are _measured_ targets and were not measured. **NFR-2 cannot
  be exercised at all until persistence exists** — an airplane-mode suite over an in-memory store
  proves nothing.

  Day-to-day this needs no rebuild: the dev client loads JS from Metro, and `metro.config.js`
  watches the workspace root, so edits to `packages/ui` and `packages/core` hot-reload on the
  phone. **A new build is needed only for native changes** — adding a native module (`expo-sqlite`
  and AsyncStorage both count, so item 1 will need one), native `app.json` keys, or an SDK bump.

- **"Week" shows three days under 600dp.** Deliberate: seven columns on a 360dp phone leaves ~44dp
  each, which is below a usable target. The header names the span it is actually showing rather
  than claiming a week.
- **Hour rows step by one _real_ hour**, so in a zone whose DST shift is not a whole hour
  (Lord Howe, +30 min) the row labels drift off the hour for part of the day. Correct for every
  zone Kairos targets today; tested for Europe/Zagreb only. Revisit if such a zone matters.
- **The client fixture hand-copies the `@kairos/db` seed** (`apps/mobile/src/fixtures/calendar.ts`),
  because `@kairos/db` imports `node:fs` and Metro cannot bundle it. Nothing detects drift.
  **Issue for Dev B: expose a browser-safe `@kairos/db/seed` subpath.**
- **Component tests render via `react-native-web` — no native layout coverage.** Behaviour, ARIA
  and computed box properties only; an iOS/Android-only regression needs the P2 device pass (NFR-1).
- **jsdom cannot check the type scale**: RNW's base rule sets the `font` shorthand, which jsdom
  will not let a `font-size` longhand override. Asserted against the token table instead.
- **`colour.today` is defined but unused** — `MonthView` draws today with `tone="accent"`. Wire it
  up or drop it. Dev A, P2. A design decision, not a cleanup — take it through Impeccable.
- **Dark mode is not in the tokens.** `colour` is a single light palette. P2 adds the second
  palette behind the same token names (SSD §10) — no new names, or every component changes twice.
  Take it through Impeccable.
- **Only the first instance of the recurring seed event is shown.** The client will not hand-roll
  RRULE expansion; it renders one instance until Dev C's `packages/core` engine lands.
- **The solver stub enforces only 3 of 5 hard constraints.** `resource_capacity` and
  `opening_hours` are refused at `/validate` with `unknown_constraint` rather than silently
  ignored — correct behaviour, but it means the stub happily schedules an exam at midnight.
  P4 replaces the greedy placer with CP-SAT.
- **✅ Resolved (thirteenth sitting, Dev B): the OpenAPI breaking-change diff SSD §8.4 asks for
  is now in CI** — `scripts/openapi-breaking-diff.mjs`, run from `.github/workflows/ci.yml`'s
  `contracts-changed` job against the PR's base-branch copy of `openapi.yaml`. See the top of
  this file for what it checks and how it was verified.
- **Client types are not generated from `openapi.yaml`.** Hand-written types in
  `packages/contracts/src/types.ts` are kept honest by a drift test, not by codegen.
- **`0002_rls_policies.sql` needs Supabase, not vanilla Postgres** — its policies call `auth.uid()`,
  which `infra/docker-compose.yml`'s plain `postgres:16-alpine` does not have. Covered by
  string-based hygiene tests only; it has **not** been applied to the real project yet
  (`izeepfiekmtttktvrqvp.supabase.co`) and still needs an actual migration run.
- **Credential hygiene:** the `kairos.kalendar.app@gmail.com` password was pasted into an AI chat
  during Google OAuth setup — **rotate it.** The Google OAuth client secret and the Apple `.p8`
  key belong in Supabase's dashboard and local `.env` files, never in the repo.

---

## How to run everything

```
pnpm install && pnpm solver:setup   # one-off; the solver needs a Python 3.11+ venv
pnpm dev                            # all four: expo :8081 (mobile + web), api :3001, solver :8000
pnpm verify                         # format + lint + typecheck + test (what CI runs)
pnpm --filter @kairos/mobile build:web   # bundle + statically render the web target (CI runs this)
pnpm --filter @kairos/core test          # time-zone golden files (NFR-3) + coverage gate
```

---

# Reference — Per-Dev Roadmaps

> This section mirrors SSD §7 (stream ownership) and §10 (phased roadmap), split by developer,
> so each dev sees their whole arc in one place. It is **reference** (changes only at phase
> boundaries); the **state** above the line is what gets pruned every session. Keep the _state_
> portion tight; this reference can be longer. Phase durations are focused-work estimates.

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
