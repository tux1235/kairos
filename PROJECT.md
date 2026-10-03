# Kairos — Project State

> **This file is the state; `docs/SSD.md` is the plan.** Read it top to bottom at the start of
> every session — it exists so somebody returning after a week, or an assistant with no memory,
> can reconstruct where things stand in two minutes. The session ritual itself lives in
> CLAUDE.md §0 and is not repeated here.
>
> **It records _state_, not history.** Git holds the history. **Do not add a session block on
> top — edit the sections below to say what is true now**, and delete a section the moment it
> stops being true. Everything above `# Reference` stays under ~150 lines (CLAUDE.md §0).
> Last pruned: **2026-09-22** — 453 lines down to this. The P2 narrative, the closed P2
> device-pass checklist and the per-PR history came out; all of it is in git.

---

## Current phase

**P4 — The solver** (SSD §10), **started 2026-09-28**, agreed by all three (relayed by the owner).
Dev C had been overlapping into P4 since 2026-09-26 (#306, #320).

**P4 exit** (SSD §10, amended by ADR-020, accepted 2026-10-02): `gimnazija-mock-matura.json`
(#444, a school built from public Matura data) produces a valid, conflict-free schedule within
NFR-4 timing that the team, acting as coordinator, judges usable. The real school or club moves
to P7's closed beta. #446 (the weekly limit) is live and closed; #442 is closed, not a regression. **The live re-run passed 2026-10-03** (job `4e93e2fe…`, solver `0.7.0`, 2.8 s
on the server; results and rank 1's timetable on #444): every hard rule held in all 3 ranks,
the weekly limit included (0 student-weeks over 4; 12 and 6 before #446). **Left:** the team
reads rank 1 as coordinator.

**P3 closed 2026-09-28 without its two-week soak** (ADR-016; SSD §10 amended): the team judged
the testing sufficient. The merged calendar and the 60 s propagation were met on build 16 against
Railway, no `Sync now` (Google 10 s in / 15 s out, Outlook 6 s / 29 s, iCloud 11 s / 18 s). **A
duplicate or lost event found in use now comes ahead of P4 work** in its stream — event identity
(ADR-009) first. **Nothing from P3 is open.** #318, #161 and #357 closed, #335 merged and
#352 closed for now, 2026-09-28, all by the owner.

**Migrations.** Everything through **`0014` is applied live**: `0013` (#360's `schedule_job` +
`schedule_solution`) and `0014` (#360's `app_group`, `membership`, `resource`), both signed by
all three, were applied by the owner on 2026-09-30 with `migrate:apply`. **The API on Railway
runs #360's code since the owner redeployed it the same day**: its automatic deploys of #387 and
#394 had stuck at "in progress", leaving `55b272d` live and the new paths 404. Now
`/v1/schedule-jobs` and `/v1/groups` answer 401 unsigned. If a merge to `services/api` does not
show up live, check the API's Deployments tab first. **`0012` (#285 tombstones, #161's
COUNTER columns; ADR-015, PR #314, signed by all three) went live 2026-09-26 (owner)**, and the
laptop's API runs from `main` on it. #285 passed live the same day on Google: a Google event
deleted in Kairos was gone at Google after `Sync now` and stayed gone after a second sync. Dev A:
`participant.proposed_start_utc`/`proposed_end_utc` replicate (`SELECT *`) for the invite UI to
show an attendee's proposed time with accept/decline (accept = move the event and clear both;
decline = clear both). `0010` (#205) and `0011` (#160)
went live 2026-09-24 (owner), with `migrate:status` reporting nothing pending afterwards. That
run also closed #266's live check. Without corepack: from `packages/db`, `npx tsc -p
tsconfig.build.json`, then `node dist/migrate-cli.js status|apply` with `DATABASE_URL` set.

**Accounts live above the board**, in `app/_layout.tsx` rather than the Settings stack (#250): a
`calendar` row carries `account_connection_id` and no address, and `account_connection` is in no
sync stream, so naming a calendar's account needs `/v1/connections` wherever calendars are drawn.

**iOS build 15's device pass is done 2026-09-25** (owner; results on #163, which is closed).
Build 14 (2026-09-23) had passed every sign-in route including **Sign in with Apple**. Build 15
passed Accounts, Google connect and `Sync now`, Outlook, iCloud, two accounts told apart, import
(no picker hang), #241 offline and #239 on two devices (iPhone + emulator). The feed passed on the
emulator only. #253's rename conflict is marked passed without being run (owner: won't be done).
**Found:** #297 (iOS export opens no share sheet) and #298 (iCloud connect shows no progress) —
both confirmed on iOS build 16 and closed (2026-09-28) — and #299 (mirrored calendars left behind a revoked connection, Dev B; closed 2026-09-27: PR #313, the live cleanup, and no removal from the app). Not tried: iCloud's wrong password.

**Builds.** Android `development` build **`807afe08`** (2026-10-01, #421's `fontScale` plugin) — dev client,
JS from Metro, so a reload picks up `main`. **Installed on `kairos-pixel-7` only. The phone still
has `49d11fd3`, which crashes on today's `main` with `Cannot find native module
'ExpoDocumentPicker'` — install `807afe08` before using it.** iOS: **build 18** (EAS `461e36de`, 2026-10-02, at `f2ef5fa`) is **installed on the iPhone** (owner, 2026-10-02) and carries #421's iOS fix, #415 and #434; #421 passed on it. **Build 17** (EAS `61b1948d`, 2026-09-30, at `ef3f693`) came before it (its device pass is done); build 15 points at the retired ngrok tunnel and no longer reaches an API. From P4's first build, `ITSAppUsesNonExemptEncryption: false` (#338) skips TestFlight's Missing Compliance step. **The API runs on Railway** (owner, 2026-09-27, #318; SSD §6.2) at `https://kairosapi-production-2a59.up.railway.app`: one always-on instance from `services/api/Dockerfile`, the sync loop running, `/health` `database: ok` and `solver: ok` (the solver is its own private service since 2026-09-29, #367). EAS `production`'s `EXPO_PUBLIC_API_URL` points there. Setup, variables and restart are in `infra/README.md`. **The laptop API and ngrok are retired** — don't run them with the service-role key, or two sync loops run. **The token key was rotated** (the old one was lost); every account has been reconnected since.

---

## Where each stream stands

| Stream     | Dev | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client     | A   | **P2 and P3 done; P4 under way: #362 built and checked on the emulator; #367 done: the solver runs on Railway and #362 passed against it (2026-09-29); #363's constraint editor built and passed against Railway (2026-09-30); #364's result view closed 2026-10-01 (correct on the 200-student job; "usable" left to the P4 exit); #434's rank comparison closed 2026-10-01 (manual check passed against Railway); #421 (Text Size applies at once, NFR-6) closed 2026-10-02 after passing on the iPhone (build 18) and the emulator.** P3: **#164** (FR-13 colour/tags), **#72** (ICS import/export), **#236** (create a calendar, choose an event's), **#237** (`redirect_to` + `account_email` wired), **#244** (uncaught `refresh()`), **#251** (a failed sync no longer offers a retry that cannot work), **#248** (a new event's row names the calendar it will go to), **#250** (two calendars sharing a name say which account each is in), **#252** (an optimistic row now carries the colour the re-read will resolve) and **#260** (the editor's `Calendar colour` draws the event's own calendar, not a constant Blue — test-only) are all closed, and **#236's and #237's device passes passed 2026-09-22**. **#275** (a calendar deleted at its provider is named in the notice strip) passed its manual check 2026-09-26. **#308** (invite people from the editor, see their replies — #161's client half) passed its device check on the Android dev client 2026-09-26 (invitation arrived, accepted in Gmail, `Sync now` read `Accepted`; no row on iCloud or Kairos-only), after a fix: choosing someone crashed Android, because a keyed row moved to the top as it gained the wash, so the rows are now keyed by position. **#163 and #165 are closed**: build 15's device pass is done (2026-09-25). Open from it: **#297** (fixed in code, the export now shares once the sheet's modal has gone) and **#298** (fixed in code, the iCloud sheet says `Connecting…` and why while the server works); both await an iOS build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Platform   | B   | **P2 and P3 done** (P3 without the soak, ADR-016); **P4 under way: #360 is done** (2026-09-30; manual check passed on Railway, closed): schedule jobs (`/v1/schedule-jobs`, a job worker in the API, migration `0013`) and groups, rosters and rooms (`/v1/groups`, roster CSV import, migration `0014`), both migrations live. P3's provider code passed live 2026-09-27. All three providers sync on one loop (`sync-loop.ts`'s `syncConnection`, used by the sweep, `Sync now` and a first sync): **Google** (#157, closed), **iCloud over CalDAV** (#158), **Outlook over Microsoft Graph** (#158, passed live 2026-09-27). Single moved/cancelled occurrences round-trip on all three and in ICS (#205, #223, #159; migration `0010`). ICS feeds can be subscribed (#160, `0011`). Invitations go through the providers (#161; COUNTER passed live, #357). A calendar deleted at the provider goes with its events and the sweep rediscovers hourly (#235). A sync failure says when only reconnecting helps (#257). `schema_migrations` gets RLS (#266). **2026-09-26, test-only:** #293 (PR #310), #294 (PR #311), #284 (PR #312), #299's code half (PR #313), and #285's tombstones with #161's COUNTER (PR #314, migration `0012`, live) are merged. #158 closed 2026-09-28 (live pass passed). **#335 merged 2026-09-28** (owner): connecting answers once the connection and its calendars are stored, and the first sync runs after the answer. #161 closed 2026-09-28 (removing every invitee works); its COUNTER passed live (#357, closed).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Scheduling | C   | **P2 and P3 done; P4 under way** (#306, #320), test-first and fully covered. P3 backlog merged 2026-09-17: ADR-008 wire semantics (#172), free/busy `busyStatus` (#173), ADR-009 `groupByUid` (#174), RRULE-aware `detectSeriesConflicts` (#175), ADR-010 `colour`/`tags` (#188). **Nothing open for P3.** P4 overlap started 2026-09-26 (above): **#306 merged 2026-09-26** — CP-SAT now enforces the contract's full five-hard-constraint enum (`ENFORCED_HARD_CONSTRAINTS` grew 3→5 in the same commit), plus `fixed_at` (a pre-existing, silently-ignored contract field). **Found and fixed the same day:** the benchmark fixture's own generator produced a subject-conflict graph with no valid schedule at all (every one of 25 subjects shared a student with every other, needing 25 clash-free days inside a ~15-day horizon) — not a solver bug, a property of drawing 200 students' subjects uniformly at random; `generate_fixtures.py` now clusters subjects into streams. `SERVICE_VERSION` is `0.2.0`. **#320 merged 2026-09-27** — all five `SoftConstraintType` values are genuinely optimised now (weighted, minimised in the CP-SAT objective), not just reported as unevaluated; `Explanation.binding_participant_id` and `most_valuable_relaxation` are generated from the real solved violations. A request declaring no soft constraints keeps #306's exact fast path unchanged (`MAX_SOLVE_SECONDS = 9.5`). One that does runs two phases against the _same_ `CpModel`: phase one solves the lean, hard-constraints-only model (`_build_model` no longer adds any soft-term machinery at all); only once that succeeds does `_add_soft_terms` add compactness/fair*load/etc.'s variables and an objective, and phase two re-solves, seeded with phase one's answer as a CP-SAT hint so it can never end up with nothing, only "no improvement". **Two real bugs found chasing CI timing failures, both now fixed, not band-aided:** (1) enabling an objective measurably changes CP-SAT's search strategy — attaching `Minimize()` before phase one made it occasionally return `UNKNOWN` within its own 9.5s cap, so the objective and all of `_add_soft_terms`'s variables are now built only \_between* the two phases, never before phase one touches the model; (2) `_build_model` was unconditionally adding #320's soft-term variables and constraints regardless of which phase used them, so even the "objective-free" phase one was solving a measurably bigger model than #306 ever had — split into `_build_model` (hard only) and `_add_soft_terms` (called from `_solve_model`, only after phase one succeeds) fixed it; phase one is back to matching #306's original ~1.6s exactly. Also corrected: NFR-4 names two separate checkpoints — "first feasible < 10s" and "optimised < 60s" — so `test_benchmark_performance.py` tests them separately (phase one's own timing directly; the full `solve()` under a 30s CI-friendly ceiling) rather than squeezing both under the shorter one. `MAX_OPTIMIZING_TOTAL_SECONDS = 20.0`; `num_search_workers` matches GitHub's actual 4 vCPUs rather than the earlier, oversubscribed 8. **After both fixes, the exact same lean model #306 always used still occasionally returned `UNKNOWN` within its 9.5s cap on CI** (confirmed via repeated re-runs of the identical commit) — genuine shared-runner performance variance for this fixture, predating #320 entirely, not a regression either fix could address from the Python side. The benchmark test now allows one retry (a fresh solver against the same already-built model) before failing, the standard mitigation for a timing-sensitive CI check against noisy infrastructure — it still fails if two consecutive attempts both miss. Worth a real backlog item if it keeps needing retries: a smaller school fixture, or a fixture-independent way to prove NFR-4's timing claim. **2026-09-30:** #404 (weights compare across units), #402 (plain-language advice) and #413 (the objective, up to three ranked solutions); **2026-10-02:** #437 (exact violation magnitudes) — see Next 3 below. |

---

## Next 3 issues per stream (ordered — start at the top)

**Client (Dev A)**

1. **Build 16's device pass is done** (owner, 2026-09-28): all three accounts reconnected against
   Railway, #297 and #298 verified and closed, #322/#324/#326/#327 fine on the phone. **#335's
   fix passed on the phone 2026-09-29** (owner, build 16): Google, Outlook and iCloud each
   returned to Accounts within seconds of Reconnect, and their calendars filled in after.
   Font scaling at 1.3× is clean on the emulator (2026-09-28): #340 (`ALL-D…` gutter label →
   `ALL-` / `DAY`); #342, #343, #344 were one Android cause — text measured a hair narrow wraps
   its last glyph out of sight (`22` → `2`, `WEEK` → `WEE`, `WEEK OF JAN 4` → `WEEK OF JAN`). The
   month date and every `Button` label are now one line. Not on an iPhone until P4's first build.
   **#350 (owner, 2026-09-28, through Impeccable `shape`):** the editor's choice rows (Repeat,
   Alerts, Tags, Calendar, Colour, Invitees) open **in place under their row** instead of on the
   docked plane, every reading ends in a chevron, chosen is a ring (one answer) or a ticked square
   (a set) — `ChoiceMark` — and Repeat offers **Yearly**. Wheels and the scope question keep the
   plane. Checked on the emulator; reaches a phone with P4's first build.
   **The password eye (owner, 2026-09-29, a P2 dogfood find, through Impeccable `layout`):**
   `Show`/`Hide` beside the password box made it shorter than the email box; an eye now sits
   inside the box, which spans the full row (358dp at 390, same as email). This introduces the
   icon set, `Icon`, drawn from `View` borders (no native module, no build). Checked on the web
   at 390/1280, night bench only. Reaches a phone with P4's first build.
   **#352, closed for now, not fixed** (owner, 2026-09-28): once on build 16, an `.ics` import's
   events didn't appear until Kairos was force-quit. No cause found in the code, and not a
   general background problem. **Reopen if it recurs** and run the check on the issue first.
2. **P4's client work, filed 2026-09-28** (SSD §10; every look goes through Impeccable, `shape`
   first). **#362 is built** (2026-09-28, shaped with the owner): a **Schedule** tab between
   Calendar and Settings, one form (When · Sessions · Rooms · People), people pasted per session,
   Check pinned under the list, each conflict on its row (`app/schedule.tsx`,
   `src/schedule-job.ts`, `SessionSheet`/`RoomSheet`; DESIGN.md "The Schedule tab"). Checked in
   tests and on the web at 390/1280 (night bench only). **Its manual check passed on the emulator
   2026-09-28** against a local solver, and **again 2026-09-29 against Railway** (_Feasible_),
   so #362 is closed. **#367 is done** (2026-09-29): the solver runs on Railway as the private
   service `solver` (`services/solver/Dockerfile`, Dev C signed off), and the API's `/health`
   reports `solver: ok`, `database: ok`. Railway's `railway.json` is deprecated and closed to
   new services, so **Railway settings live in the dashboard** for both services (owner,
   2026-09-29, #373; listed in `infra/README.md`). No `railway.json` is left in the repo; the
   API redeployed from dashboard settings alone and `/health` stayed `ok`.
   `apps/mobile/.env` points the dev client at Railway now. Not built, by decision: a zone picker (the job is the home zone), an objective
   control (the solver ignores it), multi-day session windows, and saving the draft (#360).
   **#363 is built** (2026-09-30, shaped through Impeccable with the owner): a **Rules** section
   between Rooms and People (`RuleList`; DESIGN.md "The Schedule tab") lists every rule, each
   turned on in place — **Must hold**: opening hours (days + hours, rooms only), a gap between a
   person's sessions, rooms shared by seats; **Try to**: four preferences at Off · Low · Medium ·
   High (weights 1 / 3 / 9, `PRIORITY_WEIGHT`). **By owner decision, and against the issue's
   literal AC:** `no_double_booking` and `session_window` are a closing sentence, not switches (the
   solver keeps both unasked); `preferred_time_of_day` is not offered (nothing to act on until
   people's preferences exist — **#383**, P5).
   Checked on the web at 390/1280 on both benches and on the emulator at 1.3×; the issue's manual
   check (Mon–Fri 08:00–16:00 + a 60-min gap) was _Feasible_ against Railway, and again with two
   preferences on. **#382 is built** (2026-09-30, shaped through Impeccable with the owner): a
   rule on gains a Covers row (rooms, people or sessions, the kind the solver reads for it) opening
   `CoverSheet`; only opening hours repeat, as sets (`+ Hours for other rooms`); a rule covering
   nothing is refused before sending; the gap says it covers everyone. People are kept by name
   and keyed at build. Checked on the web at 390/1280 both benches; on the emulator against
   Railway, Hall A + Lab with hours on Hall A only was _Feasible_, and an empty second set was
   refused. Number fields (minutes, seats, gap, at most) now drop anything not a digit as typed
   (owner, 2026-09-30); checked on the emulator, `9a0` reads `90`. **Publishing (#365) is P5
   work** (ADR-018, owner, 2026-09-29): P4's client flow ends at #364, where the coordinator
   judges a solution usable; publishing builds on Dev B's P5 `published_schedule` and feed. Dev B
   and Dev C to be told.
   **#364 is built** (2026-09-30, shaped through Impeccable with the owner; DESIGN.md "The job's
   result"). Once Check says _Feasible_, the strip's action is **Make the schedule**
   (`POST /v1/schedule-jobs`), and `app/schedule/job.tsx` is pushed over the form. Schedule is now
   a stack (`app/schedule/`), with the submitted job held in `src/schedule-run.tsx`. The screen
   follows the job every 2 s (the cord, `JobProgress`), then shows how long it runs, How it went
   (each Try-to rule's outcome and "What would help most", written by `src/schedule-result.ts`
   from the violations, with names from the draft), and the timetable (`SessionTimetable`, List ·
   Week). Infeasible and failed jobs show our sentence, then "The solver said: …". **Not built, by
   decision** (on #364): choosing a rank (#365), and listing past jobs (no names without the
   draft). Checked in tests, on the web at 390/1280 on both benches (API faked), and on the
   emulator at 1.3× against Railway (2 sessions, Try-to on: _Runs on 1 day_, the week grid
   scrolls inside the list). **#364 is closed** (2026-10-01, owner; results on the issue). Its
   third run against Railway (solver `0.5.0`, job `6d50d81a…`; the 200-student fixture, Oct
   5–19, six 80-seat halls, Mon–Fri 08:00–18:00, 60 min gap; close together Low, at most 1 a
   day High, busiest day Medium) took 44.4 s and was correct in every rank: no hard-rule
   break, no hall over its seats (#426), nobody on 3 a day (rank 1: 133 with at most 1, 67
   with 2). **"Usable" was not judged** (owner: hard to tell on a synthetic fixture); it stays
   with the P4 exit and the real school or club. A coordinator would likely flag random start
   times (week one all 16:00) — **08:00–13:00 opening hours fix that today** (job
   `f93079d7…`, still _Feasible_, rank 1 at 08:00/11:00 only, 129 / 71) until #383 — and that
   **the ranks can't be compared** (the switcher reads `1 · 15 D` for all three): **#434**, now
   closed (below).
   The web target reaches Railway directly (#405) and a bad token answers 401 (#406). **P4's first iOS build is built: build 17** (EAS
   `61b1948d`, 2026-09-30, at `ef3f693`), carrying everything since build 16. Its TestFlight
   submission (`838dbd71`) was queued the same day. **Build 17's device pass is done** (owner,
   2026-10-01, #418 closed): installed over 16 with all three accounts still connected,
   compliance skipped (#339), and the Schedule tab, rules, result screen, choice rows, password
   eye, icons and 1.3× text all passed on the iPhone. **Found:** #420 (Dev B: `Sync now` sometimes
   read `Last sync failed` on all three accounts; fixed, passed live 2026-10-01, closed) and **#421** (Dev A: a Text Size change shows
   only after the view type changes; NFR-6). **#421's iOS fix is built** (2026-10-01, logic only,
   not yet on the iPhone): a React Native 0.86 bug — on a Text Size change `SurfaceHandler` marks
   text for measuring but leaves the root clean, so nothing is laid out again. `packages/ui`'s
   `Text` (and `CodeField`'s slots) now pass a `maxFontSizeMultiplier` that never caps but changes
   with the scale (`useFontScaleMultiplierCap`, one shared `Dimensions` listener), so React sends
   the change itself and no state is lost; remove once React Native lays out on its own. Rejected:
   patching React Native, which needs `ios.buildReactNativeFromSource`. **Android's half passed
   on the emulator** (2026-10-01, dev build **`807afe08`**, installed on `kairos-pixel-7`): a
   font-scale change used to relaunch `MainActivity` and lose an open editor; a config plugin now
   puts `fontScale` in its `configChanges`. With a title typed, Home → Text Size 1.0 ↔ 1.3 →
   back kept the editor and its title, and each screen matched a fresh one at that scale.
   `TextField` takes the same cap (its typed text had stayed at the old size). An `adb settings
put` while the app is in front truncates `Button` labels (`SA…`); through Home and back
   it doesn't (seen, not traced in React Native), and a user changes Text Size from Settings.
   **#421 passed on the iPhone** (owner, 2026-10-02, build 18) and is closed: Week view → Text
   Size two steps up → back was larger at once, and an unsaved event's editor kept its typed
   title through a Text Size change.
   **#434 is closed** (2026-10-01, owner; shaped through Impeccable `shape`, DESIGN.md "The job's
   result"): the rank cells read the rank alone, and `RankComparison` under them sets each rank's
   figure under its cell, one row per measure (Runs, then each Try-to rule; `compareSolutions` in
   `src/schedule-result.ts`). No best is marked; a row every rank ties on is said once. **Its
   manual check passed against Railway** (job `0cb3a9f9…`, the 200-student fixture, 44.4 s):
   without opening a rank, Schedule 1 has the fewest people over 1 a day (83 / 110 / 112),
   matching a recount from the assignments. Rank 1's "half within" read 11 days 8 h where the
   assignments give 10 days 21 h: the solver's, **#437** (Dev C, solver `0.6.0`, PR #440).
   **#437's manual check passed live** (2026-10-02; results and the recount script on #437):
   `0.6.0` is on Railway, and #364's job, made twice (`094a79af…`, `1d6d2ee4…`), had every
   magnitude match its assignments in every rank; rank 1's "half within" reads 10 days 21 h.
   **Found:** the same job's schedules are worse on `0.6.0` — **#442** (Dev C, below). **Next
   for Dev A:** the P4 exit; P4's client issues are all closed. With no real school or club in
   reach, **ADR-020 (accepted 2026-10-02)** judges it on #444's public-data gimnazija instead
   (Scheduling, below): the team reads rank 1 of the 2026-10-03 live run (timetable on #444) as
   the coordinator. #442 is closed (below).
   **#415 passed live** (2026-10-01): the app's `SOLVER_BUDGET_SECONDS` and the API's
   `EXPECTED_SOLVE_MS` are both 40 s (#413's 20 s for rank 1 + 2 × 10 s), so `Working · N s of
about 40.` counts in step. On the iPhone with build 18.
   **#402 is built** (Dev C): `most_valuable_relaxation` is plain language now. Seen on the emulator,
   not chased: typing via `adb input text` into a number field dropped its last digit (`90` →
   `9`); check by hand before calling it a bug.

**The icons pass (#385, owner, 2026-09-30, shaped through Impeccable) is merged**, one PR per
change so each reverts alone; **`pre-icon-overhaul` tags `main` before it** (`a307be5`). #386 the
drawn set (refresh, close, plus, search, pencil, view, import, export, feed) and `Button`'s icon
forms; #388 Accounts' sync/disconnect as marks; #389 a pencil opens **Edit calendar** — colour for
all, **name for one made in the app** (FR-2 amended, ADR-019); #390 a `+` on the Calendars head and
an X on each calendar you made; #391 marks before Import/Export/Subscribe; #392 the view mark and a
down arm on the switcher; #393 Search as a magnifier and New as a large `+` (named `New event`).
Checked on the web at 320/390/1280 both benches and on the emulator at 1.3×; reaches a phone with
P4's first build. **Brand marks (item 8) stay words** (owner, 2026-09-30): Apple forbids its
icons without a written licence, Google's product icons need Partner Marketing Hub approval, and
Microsoft's app icons are not for decorative use. Instead Settings' calendar rows end a mirrored
calendar's name with its provider in brackets — `(Google)`, `(Outlook)`, `(Apple)` — which closes
#385.

**COUNTER works live; its client UI is not built** (owner, 2026-09-28, #357 closed). With a
genuine `@outlook.com` organiser (`tuxotrik@outlook.com`), a time proposed from Google Calendar
reached `participant.proposed_*`, and accepting or declining in Outlook cleared it on the next
sync. Until there are buttons, the organiser answers in Outlook and Kairos mirrors it. **Before
building accept/decline:** Graph has no "decline proposal" call, so check live whether a Kairos
edit clears `proposedNewTime` at Outlook (title only = the decline path; a move to the proposed
time = the accept path). If it doesn't, a Kairos decline comes back on the next pull. Outlook.com
throttles a new account's outgoing mail; allow for that.

**#161's last case is a known limit** (owner, 2026-09-28): removing every invitee works, because
Google lists the organiser and the phone never deletes that `participant` row. Only removing
everyone within ~30 s of inviting them (before the pull brings the organiser row) is undone.

**#250's last case is a known limit, not a bug** (owner, 2026-09-23): two calendars with one name
_inside_ one Google account look alike. Google allows it and draws them alike itself, and nothing
the phone receives tells them apart. Revisit only if a user trips on it.

**Platform (Dev B)**

0. **#420 is closed** (2026-10-01, from build 17's device pass). `Sync now` sometimes read `Last
sync failed` on all three accounts: a pull inserted an event that was already stored
   (`event_provider_event_id_idx`), which aborted the connection's whole pass. Fixed (#425):
   Outlook's pull adds each row it writes to its own map, and `syncConnection` runs one sync at a
   time per connection (an in-process lock; the API is one process). **Passed live** (owner,
   2026-10-01): after the redeploy, repeated `Sync now` on all three accounts alongside the sweep,
   no failure in the app and no `syncOneConnection` error in Deploy Logs.
   **The live pass is done (2026-09-27, owner, on the laptop's API) — everything passed**, results
   on each issue: #299 (cause confirmed — two calendars behind a revoked connection, cleaned up by
   that connection's id; `error` connections are not orphans), #284 (colour and tags on all three,
   after `MailboxSettings.Read` and an Outlook reconnect), #294 (gov.uk feed), #205 on Google and
   #278 (an untouched event's `etag` held across three syncs), iCloud (an edit each way, a moved
   occurrence) and Outlook (an edit each way, a moved and a cancelled occurrence each way) on
   #158, and #159 (a Kairos export into Google, and Google's export back into Kairos). **Not
   tried:** Apple Calendar import (iOS adds a `.ics` only from Apple's Mail app or Safari).
   COUNTER passed later (#357, above under Client). Outlook's Azure app: `Calendars.ReadWrite`, `User.Read`,
   `offline_access`, `openid`, `email`, `MailboxSettings.Read`, redirect on the ngrok
   `/v1/connections/microsoft/callback`; `MICROSOFT_OAUTH_*` in the laptop API's window.
1. **P4's platform work** (SSD §10). **#360 part 1 is built** (2026-09-30, test-only): the job
   queue and solver orchestration. `POST /v1/schedule-jobs` stores a `SolveRequest` as a `queued`
   `schedule_job` and answers `202`; `schedule-worker.ts` (started in `main.ts` with the service
   role, a 2 s poll) claims it, calls the solver's `POST /solve` + `GET /solve/{id}` and writes
   `schedule_solution` rows, then `succeeded`/`infeasible`/`failed` with the solver's sentence in
   `error`. `GET /v1/schedule-jobs` lists (newest first), `GET /v1/schedule-jobs/{id}` adds `spec`
   and ranked `solutions`. `progress` is elapsed time against the solver's 20 s budget, not work
   done — the solver reports none. A job `running` for 5 min (a restart) is failed, not retried.
   Dev mode runs a job in-process. **#360 part 2 is built** (2026-09-30, test-only): groups,
   their rosters and rooms (`0014`; `app_group`, because `group` is reserved). `GET`/`POST
/v1/groups`, `GET /v1/groups/{id}/members`, `POST /v1/groups/{id}/roster` (CSV: `name`
   required, `email`/`role` read, every other column an attribute; a known email is skipped, not
   doubled; `roster-csv.ts`) and `GET`/`POST /v1/groups/{id}/resources`. A group is its
   creator's alone. Not built, nothing uses them yet: `schedule_job.group_id`, editing or
   removing a member or room, and filling a job from a group — Dev A's wizard picks people and
   rooms from these lists when it wants to. **#360's manual check passed on Railway 2026-09-30**
   (`0013`/`0014` live, API redeployed): signed in as a real account, the 200-student fixture
   (25 sessions, 200 people, 6 halls) validated _Feasible_, `POST` answered `202` in 0.7 s,
   the job went `queued` → `running` (progress 0.11 … 0.95) → `succeeded` 25 s after submit
   (solve 20.6 s, `solver_version` `0.2.0+contract.1.1.0`), and rank 1 placed all 25 sessions
   with no person in two at once; the list showed the job newest first. #360 is closed. **For
   Dev C, not #360:** the fixture sets no opening hours, so rank 1 puts exams at 23:59–01:59
   Zagreb time — legal for its rules, not usable by a coordinator (P4 exit); and rank 1's
   `score` is negative (−15961) while its violations' penalties are positive. The first
   feasible answer's own time (NFR-4's 10 s) is not visible through the API, only the total.
   Railway needs no new variable (the worker uses `SUPABASE_SERVICE_ROLE_KEY` and
   `KAIROS_SOLVER_URL`); like the sync loop it assumes one API instance. Dev A: the API's deploy
   log now also says `schedule job worker started`. **Filed from #364's check (2026-09-30):**
   **#405 is built** (2026-09-30, test-only): the API answers a CORS preflight on `/v1/*` for
   the origins in `KAIROS_WEB_ORIGINS` (comma-separated, never `*`), plus
   `http://localhost:8082` outside production; another origin gets no CORS headers. **Railway's
   `KAIROS_WEB_ORIGINS` is `http://localhost:8082`** (owner, 2026-09-30, ADR-017; the image runs
   with `NODE_ENV=production`): a preflight from it answers 204 with the CORS headers, one from
   another origin gets none. **#405 passed live 2026-10-01**: #364's re-run used the web target
   against Railway with no proxy, and a preflight from `http://localhost:8082` answers 204 with
   `access-control-allow-origin`. **#406 is done** (2026-09-30,
   test-only): once a store call fails, the API asks Supabase Auth (`/auth/v1/user`) whether it
   accepts the caller's token; a rejected one answers **401** on every authenticated route, and a
   real database failure stays 502 with its cause logged (`databaseFailure` in `app.ts`, #234's
   rule for every route). **Passed live 2026-10-01:** `curl -H "Authorization: Bearer nonsense"
…/v1/me` → 401. **#415 is done** (2026-10-01, test-only): `EXPECTED_SOLVE_MS` is 40 s, so a
   running job's `progress` reaches 0.95 at 40 s, not 20 s. **Passed live 2026-10-01** (job
   `463c2a70…`, the fixture with 80-seat halls): `progress` rose evenly, 0.40 at 18 s, 0.93 at
   39 s, 0.95 at 42 s, then `succeeded` (41.0 s on the server, 3 ranks).
   **Railway is Dev A's since 2026-09-28** (ADR-017), including the
   solver deploy (#367); the rest of `infra` stays here; the solver is live there (2026-09-29). P3 closed without the soak (ADR-016);
   **reconnect Google on 2026-10-06** all the same (Testing tokens expire after 7 days; last reconnected 2026-09-29).
2. **Railway runs the API** (#318 closed 2026-09-28; ADR-016 dropped its soak condition). **The
   Google OAuth app stays in Testing** (owner, 2026-09-27): publishing needs a privacy policy and
   terms, a launch task. Testing's refresh tokens expire after 7 days, so reconnect Google with
   **Reconnect**, never disconnect, which deletes the mirrored calendars.
   `KAIROS_OAUTH_REDIRECT_ALLOWLIST` must include `kairos://` (`infra/README.md`).

**Things Dev A picks up from Dev B's P3 work.** Done, test-only: the `reauth_required` branch
in `causeOf` (#257), and **connecting iCloud and Outlook from Accounts** (#158's client half):
three provider buttons side by side, an iCloud sheet (Apple ID + app-specific password, a link
to account.apple.com), Reconnect going the way each account came in, and `caldav` named
**iCloud** everywhere. Outlook answers "can't connect Outlook" on a server without
`MICROSOFT_OAUTH_*`; the laptop's has them.
Also done, test-only: **subscribing to a feed** (#160's client half) — `Subscribe to a calendar`
beside import/export, a one-field sheet, and a feed whose `feed_error` is set says "Didn't
refresh" under its name (the server's words are not shown). Unsubscribing is `Delete a
calendar`, which already offers a feed. And **#72's occurrence warning is gone** from both
directions — export and import both carry cancelled and moved occurrences now (#205, #223,
#159), so the confirm step said something false. **#275** is done, and its manual check
passed 2026-09-26 on the emulator against iCloud (disconnect's silence left to the tests; results
on #275): a
mirrored calendar that stops replicating while its account is still `active` (re-read, so a
disconnect from any phone stays silent) is named in the notice strip ("Work is no longer in your
Google account, so Kairos removed it and its events"). The load-only test flakes are
fixed: `test/setup.ts` sets Testing Library's wait to 3s (the store's first device read came in
past 1s under the full suite). The invite UI is **#308**, device-checked on Android: an Invitees row
where `canInvite` holds (a writable Google calendar, not someone else's meeting), a checklist
plane like Tags with each reply, and a save that writes only a changed list.

**Design notes worth knowing before touching the sync code:**

- A push never writes back what the same sync's pull just wrote (`pulledIds`). Without that,
  every provider-side change was patched straight back and came back as a new change.
- Graph has no incremental feed for series masters, so each Outlook sync lists the calendar
  and diffs by `@odata.etag`. Its cancelled occurrences are found by expanding the RRULE with
  `packages/core`, inside a 90-day-back / 400-day-ahead window.
- The server fetches user-chosen URLs only for ICS feeds, behind an SSRF guard (debt below);
  CalDAV is iCloud-only for the same reason.
- CalDAV credentials live in `account_connection.tokens` as `ProviderTokens` (password in
  `accessToken`, see that type's comment); the username is `account_email`.

**Scheduling (Dev C)**

0. **#444 is built** (2026-10-02, by Dev A at the owner's direction; Dev C to review; no
   contract change): `gimnazija-mock-matura.json`, a Croatian gimnazija's own mock Matura
   fortnight from public NCVVO data — 200 students in 8 classes, 18 papers at their real
   durations, subject choice matching NCVVO 2025 (4.45 subjects a student against the published
   4.5), one exam a day, every paper at 09:00 (a per-session `opening_hours` as long as the
   paper), a 200-seat sports hall and two 14-seat classrooms sharing by seats. Which subjects go
   together is assumed (four tracks), and marked so in `generate_fixtures.py`.
   `test_gimnazija_fixture.py` holds it to its sources and recounts every rank's hard rules from
   its assignments; phase one and the full solve take about 2 s. The contract cannot state three
   rules a real school needs — one exam in several rooms at once, two start times a day, at most
   four exams a week (rank 1 had 9 student-weeks with 5) — recorded on ADR-020. **#446 is merged
   and passed live** (2026-10-03, PR #450, solver `0.7.0`, contract `1.2.0`; results on #446):
   `Participant.max_per_week`, a hard limit per local Monday-to-Sunday week (DST-aware; a cut
   week counts), and `/validate` refusing an impossible one as the new conflict code
   `participant_over_limit`. The gimnazija fixture sets 4; every rank keeps it (rank 1 in 2.5 s,
   0 student-weeks over 4). The `packages/contracts` half (schema, `types.ts`, README) is
   applied, and the app has a sentence for the new code (`CONFLICT_SENTENCE`); the app can't set
   a weekly limit yet. Live, the fixture validates _Feasible_ (so Railway runs `0.7.0`; `0.6.0`
   would refuse the key) and one student at 0 is refused as `participant_over_limit`.
   **#442 is closed, not a regression** (2026-10-03, owner). `0.6.0`'s worse live schedules on
   #364's job (rank 1 103 and 108 people over 1 a day, against 67 and 83) were noise: a local
   A/B had `0.6.0` match or beat `0.5.0` in 14 paired runs, and four more live runs on `0.7.0`
   gave 111, 78, 84, 69. **Do not revert #437.** The cause of the noise is **Railway's trial
   plan, which caps the solver at 2 vCPU** (Metrics: flat at 2.0 through the runs), while the
   solver runs 4 CP-SAT workers in a fixed 40 s. Rank 3 can still put ~20 people on 3 a day
   (2 of 4 runs; `0.5.0` did too): a soft rule, never guaranteed. **When the owner moves to
   Hobby (8 vCPU):** re-run #364's job four times (`r442.mjs`, results on #442) to confirm it
   steadies.
   **#437 is merged and passed live** (2026-10-02, PR #440, solver `0.6.0`, no contract change).
   Some `compactness` violations had reported a longer span than the assignments give (job
   `0cb3a9f9…`). Cause confirmed: `compactness`, `minimise_span`, `fair_load`'s peak,
   `max_sessions_per_day`'s overage and `preferred_time_of_day`'s overlap were bounded on one
   side only, with only the objective pulling them tight, so a solve stopped by its time limit
   could leave them loose. Now each is pinned exactly (`AddMaxEquality`/`AddMinEquality`, overlap
   both ways). `test_solve_exact_magnitudes.py`: with every session pinned, each magnitude has
   one value (this failed before the fix), and #364's job on the school fixture recounts every
   rank's magnitudes from its assignments (this passed before the fix on the laptop, where the
   time limit falls elsewhere). Both NFR-4 benchmarks still pass. Its manual check passed on
   Railway (Dev A, above under Client).
   **#361 is merged** (PR #380, 2026-09-30, signed by all three; a `solver.schema.json`
   change, contract `1.0.0` → `1.1.0`). Each constraint type's `params` is a schema
   (`OpeningHoursParams`, `MinGapBetweenSessionsParams`, `MaxSessionsPerDayParams`, `NoParams`),
   mirrored in `types.ts` as discriminated unions and tabled in `packages/contracts/README.md`.
   A wrong, missing or extra key fails `/validate` as `schema_invalid` naming it; an
   `opening_hours` window whose `end` is not after `start` fails there too. `test_contract.py`
   pins the schema's defaults to `solve.py`'s. **Dev A's #363 is unblocked.** Known and
   documented, not changed: `min_gap_between_sessions` ignores `applies_to`.
1. **#404 is merged** (PR #412, 2026-09-30, solver `0.3.0`; no contract change — `weight`'s "relative
   penalty" description already says this): each soft rule's cost is `weight × (its
magnitudes ÷ their worst case)`, so a rule costs at most its weight and weights compare
   across units. `Violation.magnitude` keeps its unit (minutes, sessions); `penalty` is now that
   share, per subject. On #364's job run locally (fixture, Oct 5–19, Mon–Fri 08–18, 60 min
   gap, close together 1 / a day's limit 9 / busiest day 3): before, 118 students had 3 exams
   on a day (610 over the limit); after, nobody has 3, 128 have at most one a day (78 over).
   **Confirmed live 2026-10-01** (#364's re-run on Railway, solver `0.4.0`): nobody has 3 a
   day. **#426 is built** (2026-10-01, solver `0.5.0`, no contract change; Dev C chose a hard
   rule, SSD §5.2's "room capacity not exceeded"). A room seating fewer than a session's people
   is never chosen for it, exclusive or `resource_capacity`. A session no room of its class can
   seat is refused before solving: the job is `infeasible` with `Session X has 71 people, but
the largest room of class 'exam_hall' seats 60` (one clause per session). **Check still
   says _Feasible_ for that case**, because `/validate` has no code for it; adding one
   (`room_too_small`) is a contract change for all three plus a sentence from Dev A, not filed
   yet. The fixture's halls seat 80 (`SCHOOL_HALL_SEATS`; largest subject 71). **#364's
   re-run:** six 60-seat halls are now refused with 9 reasons (seen live 2026-10-01, `0.5.0`,
   in 3.9 s); six 80-seat halls gave a correct schedule (#364, closed).
   **#402 is merged** (PR #414, 2026-09-30): `most_valuable_relaxation` is plain language, naming the
   rule to loosen and never a key, type or number. It names the rule costing most _in all_;
   the app picks the single costliest violation, so on #364's job the solver says close
   together and the app says the day limit. Either reading is defensible; Dev A's call.
   **#413 is built** (2026-09-30, solver `0.4.0`, no contract change; design chosen by the
   owner). The `objective` breaks ties the rules leave open, at a tenth of the lowest declared
   weight, and is never a violation: `compact` = the schedule's span, `balanced` = each
   person's busiest day, `max_attendance` = nothing until P5 (every participant is required).
   After rank 1 (20 s), up to two alternatives (10 s each) each move at least a fifth of the
   sessions to another day than every earlier rank; `score` = −(penalties + the objective's).
   On #364's job: 3 ranks in 40.6 s, rank 1 71 over the limit, ranks 2–3 117 and 122. Also
   fixed: `fair_load`'s busiest-day count was capped at the number of days, so anyone with
   more sessions than days made the optimising pass infeasible. #415 (both halves now 40 s) is done.
2. `services/solver/benchmarks/generate_fixtures.py`'s `SCHOOL_STREAM_COUNT = 2` was tuned
   empirically to make the school fixture solvable at all (see above) — revisit if the fixture
   ever changes shape (subject/student counts, load range), since a different shape can need a
   different stream count to stay under the horizon's day budget. #426 changed only the halls'
   seats, not the subjects, students or load, so the sessions are byte-identical and 2 stands
   (checked 2026-10-01).
3. On call for P3's merged calendar: a duplicate found in use that traces to ADR-009's identity
   rules comes first (ADR-016).

---

## Open decisions needing all three

- **⚠️ Enforce the frozen-surface rule or drop it — 1 for 5, and the one that passed left no
  record.** Four merges skipped the check (`0002`, #17, #63, #70). **#39 is the exception** — Dev C
  genuinely re-reviewed a migration — **but GitHub shows no review on it either**, because Dev C
  has no account and signs in person. Two fixes, both undone: **branch protection** on
  `packages/contracts` and `packages/db/migrations` (needs a paid GitHub plan for a private repo),
  and **recording Dev C's sign-off on the PR itself**, as #57 did and #39 did not.
- **⚠️ The typeface for _Tension_.** The build falls through to the platform sans — three faces
  where `PRODUCT.md` commits to one design language. Self-hosting is a licensing commitment for
  the whole team. **The largest single thing between the client and its craft ceiling**, and the
  one item the Impeccable finish review left at `fix`.
- **⚠️ Ratify or reverse `.claude/settings.json` — Dev A decided it alone.** It declares the
  `pbakaus/impeccable` marketplace and enables the plugin, so B and C are prompted to trust a
  third-party plugin bringing 2 hooks and 4 agents into their sessions. No version pin is possible.
- **Which phase takes FR-6's other three clauses**, and who owns them — a geocoder is a service,
  and the daily push is Dev B's P5 notification service.
- **Whether iOS applies for Apple's critical-alert entitlement.** Until somebody decides, **iOS has
  no alarm at all**; the flag survives on events, only the control is gone.
- **Reconcile the two working-hours models** — the DB's per-weekday arrays against `packages/ui`'s
  single range — before `working_hours` returns to the `User` schema. Needs an issue.
- **Ratify ADR-001, ADR-002 and ADR-004** (ADR-004 commits the team to one component tree);
  ADR-002's amendment, the store/AsyncStorage split (#69), is proposed and not signed.
- **Was SDK 57 chosen, or is it what the scaffold produced?** Either answer deserves an ADR.
- Record the part-time effort
  multiplier against the SSD's ~23 focused weeks; keep the hand-rolled `Intl` layer or adopt
  Temporal / Luxon.

---

## Contract changes since last phase boundary

**#361** (PR #380, 2026-09-30, signed by all three, recorded on the PR) — `solver.schema.json`
`1.1.0`, per-type constraint `params`. **#360 part 1** (2026-09-30, signed by all three, relayed by
the owner) — migration `0013` (`schedule_job`, `schedule_solution`) and `openapi.yaml`'s
`/v1/schedule-jobs`, `/v1/schedule-jobs/{id}`, `ScheduleJob` and `ScheduleJobDetail`; additive.
**#360 part 2** (same sign-off) — migration `0014` (`app_group`, `membership`, `resource`) and
`openapi.yaml`'s `/v1/groups` paths, their schemas and the `invalid_roster` problem code;
additive. **#446** (PR #450, 2026-10-03) — `solver.schema.json` `1.2.0`,
`Participant.max_per_week` and the `participant_over_limit` code; additive. Signed by Dev A and
written by Dev C; **Dev B's sign-off was not relayed**, the owner merged on their call (recorded
on the PR). Migrations are applied live through **`0014`** (2026-09-30). P2's and P3's contract changes were pruned at their
boundaries and live in git (P3's: migrations `0005`–`0012`, and `openapi.yaml`'s connections,
feeds, `reauth_required` and colour/tags surfaces). Their sign-off was uneven — see Open decisions.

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

**2054 tests, this table's own sum, once PRs #311–#313 merge** (+41 on 2026-09-26: `services/integrations` 159 → 193 for #294 and #284, `services/api` 102 → 109 for #293, #294, #284 and #299) (+111 on 2026-09-24: `packages/db` 117 → 142 for #266, #235, #205, #160, #161 and #158, `services/integrations` 93 → 159 for #235, #205, #223, #159, #160, #161 and #158, `services/api` 82 → 102 for #235, #257, #223, #160 and #158) (+12 on 2026-09-23: `services/integrations` 92 → 93 (#253's
pull-side provider-win detection, one case) and `services/api` 71 → 82 (#234's server-side logging,
3 cases; the REST layer's new `colour`/`tags`, 8 cases) — `packages/db` stays at 117, #220's fix
changed what an existing case asserts rather than adding one; re-verified with `corepack pnpm
--filter <pkg> test`/`typecheck`/`lint`, plus a `build` on `packages/db` and `services/integrations`
to catch a stale-`dist` typecheck false-negative (`services/api` imports integrations' built
output, not its source, so a source-only change silently passed typecheck until the dist was
rebuilt — worth remembering next time a cross-package type changes), plus `prettier --check` on
every touched file — all green.
**+2 on 2026-09-22: `packages/db` 116 → 117 and `services/api`
70 → 71, one regression test each for #233/#235; re-verified with `corepack pnpm --filter <pkg>
test`/`typecheck`/`lint`, plus `prettier --check` on the touched files — both green. +28 on
2026-09-21: `apps/mobile` 550 → 578 for #165's
provider-win notice; and +31 earlier the same day: `packages/db` +17, `services/api` +10,
`services/integrations` +4, for #209–#212 — `packages/contracts` unchanged at 24, see its own row;
re-verified with `corepack pnpm --filter <pkg> test`/`typecheck`/`lint`, see the environment
gotchas below for why `corepack`). Backend packages re-verified with `pnpm --filter <pkg> test`/
`typecheck`/`lint`/`format:check` individually the previous session — `turbo`'s own `pnpm verify` couldn't
resolve its package-manager binary in this shell; format/lint/typecheck/test all green regardless.
Everything green 2026-09-18 except `apps/mobile`'s pre-existing OneDrive module-resolution
failures, below). **`services/integrations` (88) and `services/api` (60) re-measured 2026-09-18**
for #215/ics-export's uid fix/#160's groundwork (+16/+1): `isReadOnlyForApps`, a pull test
collecting a `fromGmail`/`birthday` id, a push test skipping one, a push test proving one refused
event is logged and counted rather than blocking the rest (`google-sync.ts`); `eventToVevent`
exporting a stored `uid` verbatim (`ics-export.ts`); the new `ics-feed.ts` fetch-and-diff module
(10 cases, unwired — see Platform's next-issues list); one new `services/api` regression test
reproducing #215's exact device-pass shape. **`packages/db` (99), `services/integrations` (72
before today), `services/api` (59 before today) and `packages/contracts` (24) re-measured
2026-09-18** for #157 (+27/+35/+13/+3): `token-crypto.ts`, the connection stores
(both implementations), the 0007 migration; `google-client.ts` (mocked `fetch`) and
`google-sync.ts`'s mapping/pull/push; the `/v1/connections*` routes and `sync-loop.ts`; the
connections surface in `openapi.yaml`. **`apps/mobile` re-measured at 550 and `packages/ui` at 595 on 2026-09-19** (550 and 595 after #72's import/export; 530 after the sign-in handover's colour-and-tags test; 529 after #165's Accounts section; 495 and 577 after its conflict strip; 484 and 567 after #164's colour and tags in the editor and views; 478 and 549 after its model; the table had held `packages/ui` at a stale 447, and mobile was 471 after #153's "This event" override); the history below explains the older counts —
**merged from three branches, not re-run**: Dev B resolved #86 (OTP sign-in), #87 (connection,
already on `main`) and #89 (`home_tz`) against `main` 2026-09-11 and could not re-run
`apps/mobile`'s suite to confirm the arithmetic (the OneDrive checkout breaks its module
resolution — see the environment-gotcha note below). `apps/mobile` is **271**: the 264 already on
`main` after #86/#87, plus **3 from #89** (the account's own zone) and **4 from #92** (the callback route). **Re-run in full on 2026-09-12** — the arithmetic above is now measured rather than added up. `packages/ui` is **447**,
unchanged by #89. **`packages/db` (57) and `services/api` (40) were re-measured 2026-09-11** after
#75/#81 — `packages/db` gained 9 (the migration-runner tests), `services/api` gained 1 (the
`/health` regression test). The other packages' counts are carried forward from the last run that
covered them, not re-verified in that session. **`packages/db` (72), `services/integrations` (37)
and `services/api` (46) re-measured 2026-09-18\*\* — the table's `packages/db`=57 row below had not
moved since 2026-09-11 despite several merged sessions in between, so this count includes that
backlog, not only today's own additions (+5 for [PR #198](https://github.com/tux1235/kairos/pull/198)'s
migration tests; `services/integrations` +9 and `services/api` +6 are [PR #197](https://github.com/tux1235/kairos/pull/197)'s
own, both still awaiting review).

| Package                 | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`         | 374   | Time-zone/DST goldens, the RRULE engine, the 200+-case RFC 5545 suite (NFR-3's gate), civil dates, conflict detection/free-busy (`busyStatus`-aware, #173), RRULE-aware series conflicts (#175), UID grouping (#174), the NL parser. Re-measured 2026-09-17. 100% stmt/branch (98% until 2026-09-03 — closed the 5th-ordinal-BYDAY-doesn't-exist skip and the WKST/UNTIL parse-error paths). NFR-8's gate is 90%.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `packages/ui`           | 705   | **Re-measured 2026-09-27 with #327** (+10 for it: a read-only event opens as a record — titled `Event`, no Save/Delete/Cancel, nothing to type, switch or open, every value read out by name, an empty place and notes left out, an all-day one by its day, no colour/tags/invitees, the reason naming the calendar and ahead of a clash, and a writable one unchanged). **+1 for #326 (2026-09-27)**: a calendar the editor may not save into is named, not `Default`. **+1 for #322 (2026-09-27)**: an import counts updated events apart from new ones. **−3 for #72's warning (2026-09-24)**: the confirm step's three cases went with it. **+5 for #160's client half (2026-09-24)**: the subscribe sheet (held until an address, trimmed, what a subscription is, a refusal stated and not pressed twice) and a calendar row's failure line. **+6 for #158's client half (2026-09-24)**: the iCloud sheet — why the password is not the Apple ID's, Apple's page, Connect held until both fields and while busy, the Apple ID trimmed, a reconnect prefilled, a refusal stated in the sheet. **+9 for #239.** **+2 for #163**: Apple's slot first among the providers on both sides, and absent without one. **Re-measured 2026-09-23** (+5 for #260: `Calendar colour` drawn from the event's own calendar, new and existing, following a calendar change, and the fallback). **All six FR-4 views** — the agenda and year builders test-first, full-density month, the switcher plane — plus week-start, the ISO week-number gutter and the working-hours interval (FR-15), **the alert model, the alert list and the default-alert sheet (FR-6)**, a11y, **both benches**, theme, the editor and its docked picker plane, the wheels, the 44dp hit test, the FR-12 parse **and taking it back**, **the `Notice` in both configurations (NFR-9)**, **the alert list's `None` row**, **a column header that opens its day**, **what the editor forgets between events**, **an alert that is an alarm (#49)**, **the sign-in sheet's two peer routes and its three strip states (FR-1)**, search, and **an event's own colour and tags — the palette with its calendar zero, the tags plane, tags in rows and every label, and found by search (FR-13)**, and **what a clash reads as, named with its time and collapsed to a count past the first (FR-2)**. **Plus the provider-win notice (28, #165/#210)**: the `sync_conflict` read against a real SQLite — a Postgres-spelled `timestamptz` compared as an instant and never sorted as text, a conflict whose event has not replicated left out, an unreadable timestamp dropped; the watermark that decides what counts as seen, including a baseline taken from the clock so a fresh sign-in does not open on months of conflicts another phone already read; and the strip itself — named when it is one and counted when it is several, stated rather than alarmed, dismissed rather than retried, and waiting behind a write that did not land.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `apps/mobile`           | 692   | **Re-measured 2026-09-27 with #327** (+1 net: the board and search each open a read-only calendar's event as a record; #260's case now proves its colour on the Calendar row). **+1 for #322 (2026-09-27)**: the ids held before an import tell updated events from new ones. **−5 for #72's warning (2026-09-24)**: the five loss-counter cases went with `exportLosses`/`importLosses`; the two screen cases that warned now prove a changed occurrence transfers on one press. **+5 for #160's client half (2026-09-24)**: `feed_error` read as `feedFailed` without its words; subscribing sends the address once and says so, an address that is not a calendar and one the server refuses each stated in the sheet, and a failing feed named under its name. **+12 for #158's client half (2026-09-24)**: `startConnection` for Outlook and a server with no client for it; `connectCalDav`'s body, a refused password and no network; the three providers offered; Outlook through the browser and unconfigured; iCloud connected from its sheet, refused, Apple's page, and reconnected by its password; Outlook reconnected through Microsoft. **+9 for #239 (2026-09-24)**: deleting a calendar you made, with its events. **+3 for #257's client half (2026-09-24)**: `code: reauth_required` read as its own cause, the sentence that points at reconnecting without the re-read, and a not-configured provider named as itself rather than Google. **Re-measured 2026-09-23** (+1 for #260: a mirrored calendar's colour handed to the editor; +16 for #163's Sign in with Apple: the nonce hashed for Apple and raw for Supabase, cancel/failure/no-token/refusal, availability, the button's style per bench, and the sheet offering it first). The calendar screen: which view opens, the six-view switcher, paging by day/3 days/week/month/year, the edit loop, month → day, year → month, the search loop over the shell's one store, every FR-15 control, **what reaches the notification system and when (FR-6)**, **a write that failed and the retry that lands it (NFR-9)**, **which channel an alarm is posted to (#49)**, and **what survives a relaunch — the calendar, its alerts, the appearance choice and the settings**. **Plus the sync mapping (19)**: the row↔event crossing, including a zoneless timestamp read as UTC rather than device-local — the SSD §6.4 bug that is invisible from a machine in UTC. **Plus the account's own zone (3, #88)**: the board reading in `home_tz` rather than the phone's, the phone's kept where there is no profile to read one from, and a zone `Intl` cannot parse falling back instead of taking the calendar down. **Plus the synced store and its connection (35, #69)**: the device's SQL run against a real SQLite rather than a fake — a left join that keeps an event whose calendar has not replicated, an update that leaves a replicated `rrule` and `etag` alone, reminders on the row and uploaded as a real array, what `event_local` held moved onto the row once, an all-day row's dates read in its own `tz` and a new one saved `free` (ADR-008), the sign-in handover, including that it moves what is in storage and **never the fixture calendar**, and the replication lifecycle — connecting with the session's own token and no other, staying local when no instance is configured, closing on unmount but clearing on sign-out, and a server-refused write stated rather than lost. **Plus the emailed code (8, #80)**: `verifyOtp` signing in where a scanned link cannot, the server's own words on an expired code, the spaces a grouped code field invites being stripped — from a real **8**-digit code, because this project's OTP length is not the documented six — and the screen's own wiring: the code redeemed against the address it was sent to and as `type: 'email'`, the sheet closing once there is a session, staying open with the refusal when there is not, and a spent code cleared when another link goes out. **Plus where a sign-in lands (4, #92)**: the callback route putting the reader back on the board once the code is spent and after a refusal too, and the web target's sign-in popup leaving the one-time code to the window that opened it rather than spending it where nobody is watching. **Plus the auth session (41)**: a session too large for one SecureStore value round-tripping through the chunked store and reading back as _signed out_ rather than as a broken session when a write is interrupted, both callback shapes a dev client and a store build produce, the magic-link and Google routes end to end against a fake project, the one-time code spent once, the first-sign-in `app_user` row carrying the device's zone, the bearer token on `/v1/me`, and the account row in all three of its readings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `services/solver`       | 39    | Contract parity with TS, `/validate` conflict codes, placement rules, job lifecycle, the `[P4 prep]` benchmark fixtures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `packages/db`           | 142   | **+2 for #158 (2026-09-24)**: a connection keyed by provider and address (Google and iCloud under one address stay two, both listed active); a CalDAV connection's calendars mirrored with `source = 'caldav'`. **+2 for #161 (2026-09-24)**: `setParticipants` makes an event's invitees exactly the given set by address, keeping an existing row's id, `created_at` and role and changing only `rsvp_status` (0003's trigger), in memory and in Supabase. **+7 for #160 (2026-09-24)**: 0011's hygiene (4), a feed calendar in memory (created read-only, written to, refreshes recorded with a failure keeping the last validators; not leaking into another store), and in Supabase (owned by the caller, read back with the owner's `home_tz`). **+8 for #205 (2026-09-24)**: 0010's hygiene (4, including its no-destructive-statements case): the columns, the trigger reusing 0007's function, the partial unique index. Exceptions in both stores: one row per `(event_id, recurrence_id)` even when Postgres spells the instant `+00:00`, 0005's cancelled-xor-override refused in memory, delete, the series' delete cascading, RLS hiding another user's. **+3 for #235 (2026-09-24)**: `pruneProviderCalendars` removes only this connection's calendars missing from the provider's list (in-memory and Supabase-backed), and an empty list prunes nothing. **+3 for #266 (2026-09-24)**: `ensureMigrationsTable` enables RLS on `schema_migrations`, revokes `anon`/`authenticated` only where `pg_roles` has them, and is safe to run twice. **2026-09-23**: `EventInput`/`StoredEvent` carry `colour`/`tags` (ADR-010), both stores' column lists updated; the in-memory store's "updates in place" case no longer compares `updated_at` for equality against its pre-update value (#220's fix — same count, an existing case changed). Migration hygiene (additive-only, `timestamptz`-only), RLS coverage, seed integrity. **The migration-tracking runner (#75)**: drift computation, transactional apply (rollback and stop on the first failure, nothing recorded for it or anything after), idempotent re-apply, backfill never sends a migration's SQL — against an in-memory `MigrationClient` double, not a live Postgres. **0006's `uid`/`colour`/`tags` (5, #189, merged)**: the hex check, the null-or-empty-tag rejection. **Plus #157 (27, [PR #206](https://github.com/tux1235/kairos/pull/206), merged)**: `token-crypto.ts`'s AES-256-GCM round-trip/tamper/wrong-key rejection, both `ConnectionStore` implementations (RLS scoping, the service role's cross-user view, encrypted-at-rest tokens), 0007's migration-hygiene assertions. **Plus #209–#212 (17, 2026-09-21, assistant session)**: `0008`/`0009` migration-hygiene assertions, keying a second Google account by `account_email` (in-memory and Supabase-backed, RLS-scoped through `event` → `calendar`), `updateConnectionTokens`/`clearConnectionTokens` leaving identity untouched, `recordProviderWon`/`listSyncConflicts`, `deleteConnectionCalendars` scoped to the right connection. **Plus #233 (1, 2026-09-22)**: reconnecting a pre-`0008` connection (`account_email` still `null`) backfills the existing row rather than duplicating it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `services/api`          | 109   | **Plus 2026-09-26 (7)**: import into a read-only calendar or a feed refused (#293, 1 new case plus a feed check); subscribing answers `201` while the fill never finishes, and when it fails (#294, 2); a re-import changes colour/tags only where the file says (#284, 1); disconnect deletes calendars before marking `revoked`, stays active when that fails, `404`s another's connection (#299, 3). **Plus #158 Graph (3, 2026-09-24)**: Microsoft connect answers `502` unconfigured; start → callback stores a `microsoft` connection keyed by its address and syncs it, and a replayed state is refused; the sweep syncs a Microsoft connection through Graph with a refreshed, rotated token. **Plus #158 (4, 2026-09-24)**: connecting iCloud stores a `caldav` connection, syncs it and `Sync now` works with no Google configured; a refused password is a `400` `reauth_required` creating nothing; a body without both fields is a `400` `validation_error`; the sweep syncs an iCloud connection through CalDAV with its stored password and never touches Google. **Plus #160 (5, 2026-09-24)**: subscribing creates a read-only `ics` calendar named from the feed and holding its events; a non-http(s)/webcal URL is a `400`; a feed that answers `404` is a `502` and creates nothing; the sweep refreshes a never-refreshed and a stale feed but not a fresh one, and one feed's failure doesn't stop the next. **Plus #223 (2, 2026-09-24)**: a Google-style export with a cancelled and a moved occurrence imports as one series and exports back with its `EXDATE` and `RECURRENCE-ID`; a second import of the same file updates rather than duplicates. **Plus #257 (3, 2026-09-24)**: a sync whose tokens no longer decrypt answers `502` with `code: reauth_required` and marks the connection so; a transient failure carries no code and marks it `error`; the sweep treats a decrypt failure like a rejected grant. The #209 route test also asserts the code. **Plus #235 (3, 2026-09-24)**: a second `Sync now` after a calendar is deleted at Google leaves one calendar; the sweep mirrors and prunes on a connection it hasn't seen, doesn't call `calendarList` again within the hour, and does once the hour has passed. **Plus 2026-09-23 (11)**: `GET`/`DELETE /v1/connections*` and `POST .../sync` each `app.log.error` the caught error with its message and the request id before the 502 (#234's audit gap, 3 cases, a dedicated `vi.mock('@kairos/db')` forcing the store to throw); `POST`/`PATCH /v1/events` accept and validate `colour` (`HEX_COLOUR`) and `tags` (`isValidTags` — ADR-010's "refuses only a null or empty tag"), default to `null`/`[]`, round-trip through a patch including back to `null` (8 cases). Routes, range validation, degraded health (solver and Supabase), 502 when the solver is down, **`GET`/`POST` calendar ICS export and import — including the round-trip through both against a live app instance**. **`/health` probes a real table, not the PostgREST root (#81)** — a fake-PostgREST regression test pins the fix. **`alerts`/`alarm` on `POST`/`PATCH /v1/events` (6, #159's REST half, merged)**. **Plus #157 (13, [PR #206](https://github.com/tux1235/kairos/pull/206), not yet merged)**: the OAuth connect flow against the dev store (start → callback → list, a replayed `state` rejected), disconnect, the manual sync endpoint's 404s, `sync-loop.ts`'s sweep (refreshes a near-expired token, one connection's failure doesn't stop the next). **Plus #215 (1, 2026-09-18)**: a connect flow whose calendar already has one event on Google makes exactly 3 fetch calls (token exchange, calendarList, the initial pull) — no 4th patch call — reproducing the device-pass bug where the first sync patched a just-pulled event straight back. **Plus #209–#212 (10, 2026-09-21, assistant session)**: a failed sweep/manual sync sets `reauth_required`/`error`, a successful one clears it back to `active`; connecting two Google accounts creates two rows; `redirect_to` rejected outside the allowlist, a connect (success or failure) `302`s there instead of answering JSON when one was given; disconnect calls Google's revoke endpoint with the right token. **Plus #235 (1, 2026-09-22)**: a manual "Sync now" rediscovers calendars, mirroring one made in Google after connect — 3 fetch calls (calendarList.list, then one `events.list` pull per mirrored calendar), and the connection's reported `calendars` count reflects the newly discovered one too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `services/integrations` | 193   | **Plus 2026-09-26 (34)**: overlapping refreshes of one feed make one fetch and one copy of each event (#294, 1); `appearance.ts`'s palette/`colorId`/Outlook preset/`COLOR` mappings and the pull rule (15), Google's `colorId` and private-property tags both ways with a local colour kept (5), Outlook categories as tags and a category colour filling only an uncoloured event, a `403` on categories not failing the pull (4), CalDAV/ICS `COLOR` and `CATEGORIES` both ways and a resource without them keeping the local ones (9) — all #284. **Plus #158 Graph (20, 2026-09-24)**: the client's auth URL, code exchange, rotated refresh and a refused one, the account name, paging with `Prefer: UTC`, `401`/`412`, delete of a gone event; recurrence Graph → RRULE (weekly, last-Tuesday monthly, yearly) and RRULE → Graph and back, an inexpressible RRULE refused; mapping with a Windows zone and an all-day date; a pull with a moved and a cancelled occurrence, unchanged etags left alone and a vanished event deleted, a provider win, attendees and replies; a push creating a series with its recurrence, an `If-Match` patch, a `412` won by Outlook, and a cancelled occurrence deleting its instance. **Plus #158 CalDAV (16, 2026-09-24)**: the client's discovery chain (name, Apple colour, writability, VTODO lists skipped, Basic auth, depth), `401` → `CalDavAuthError`, `sync-collection` changed/deleted/token and a refused token, `calendar-multiget` with entities decoded (`&#13;` included), `GET`, create/update `PUT` preconditions, `412`; the sync engine's full pull with occurrences, incremental delete with no refetch of a known etag, token fallback dropping what the server no longer has, a provider win on pull, a new local event as a new resource, a changed series written back whole with `If-Match` and its occurrences, a `412` won by the server, and nothing written to a read-only calendar or back from the same pull. **Plus #161 (3, 2026-09-24)**: a Google event's attendees pulled as participants (organiser, optional, reply) and a later reply updating `rsvp_status`; a newly invited address pushed as an attendee with `sendUpdates=all` though the event itself didn't change; no attendees and no `sendUpdates` for an event nobody is invited to. **Plus #160 (11, 2026-09-24)**: `refreshIcsFeed` mirrors a feed with its EXDATE, updates/deletes and never duplicates (UID-less rows included), a `304` changes nothing and sends the validators, a broken feed or non-calendar body keeps the events and records the error; the SSRF guard refuses six private/loopback/metadata/IPv6 hosts without fetching and a redirect into one. **Plus #223/#159 (9, 2026-09-24)**: import reads `EXDATE` across lines and comma lists, a `RECURRENCE-ID` `VEVENT` as an override (only the differing fields), a cancelled one as a cancellation, one without its series skipped with a reason, and a whole series round-trips through export and back. Export writes `EXDATE` timed and `VALUE=DATE`, an override `VEVENT` keeping the series' duration, and `RECURRENCE-ID` after a folded `UID`. **Plus #205 (6, 2026-09-24)**: a moved and a cancelled Google instance pulled onto their series, only the differing fields in the override; an instance identical to its series stores nothing; a local override pushed by `originalStart` lookup then `If-Match` patch, keeping the series' duration; a local cancellation pushed as `status: cancelled`; an occurrence's `412` records the win against the series; push skips what the same pull wrote. **Plus #235 (1, 2026-09-24)**: `listGoogleCalendars` follows `nextPageToken`. **Plus #253 (1, 2026-09-23)**: `pullCalendar` calls `onProviderWon` when the row it's about to overwrite changed locally since `calendar.pushed_at`, proven with a controlled clock (a local rename, then a provider rename in the same pull) — `providerWon: 1`, the callback fires with the local event's id, and the provider's version is what's on the row after. `mapGoogleEventToInput` no longer returns `colour`/`tags` at all (an update must not reset them; a create adds its own `null`/`[]`). ICS export (FR-10): one `StoredEvent` → one `VEVENT`, `TZID`-local time, RFC 5545 line folding/escaping. **ICS import**: the reverse — zoned/bare-UTC/floating/all-day `DTSTART`/`DTEND`, `RRULE` passthrough validated via `packages/core`, one bad `VEVENT` skipped with a reason rather than failing the file; **now keeps the parsed `uid` instead of discarding it (ADR-009 decision 2)**. Round-trips against the encoder. **VALARM export/import (9, #159's alerts half, merged)**. **Plus #157 (35, [PR #206](https://github.com/tux1235/kairos/pull/206), not yet merged)**: `google-client.ts` against a mocked `fetch` (pagination, `410`→`SyncTokenExpiredError`, `412`→`PreconditionFailedError`, no-`refresh_token` rejection), `google-sync.ts`'s ADR-008 mapping (all-day in the calendar's own zone, RRULE passthrough, transparency↔busy_status) and `pullCalendar`/`pushCalendar` (full/incremental sync, `groupByUid` adoption of an ICS-imported row, cancelled→delete, a `412` pulling the provider's copy fresh). **Plus #215 (4, 2026-09-18)**: `isReadOnlyForApps`, a pull collecting a `fromGmail`/`birthday` id, a push skipping one without a network call, one refused event logged/counted while the rest still push. **Plus the `ics-export.ts` uid fix (2, 2026-09-18)**: exports a stored `uid` verbatim, falls back to deriving one only when there is none. **Plus #160's groundwork (10, 2026-09-18, unwired — see Platform's next-issues list)**: `ics-feed.ts`'s `fetchIcsFeed` (200/304/error/network-failure/`webcal://` cases) and `diffIcsFeed` (new/update/delete by `uid`, a `uid`-less `VEVENT` always new, a skipped `VEVENT` passed through). **Plus #210/#212 (4, 2026-09-21, assistant session)**: `pushCalendar`'s `onProviderWon` callback fires with the local event id on a 412 and omitting it doesn't throw; `revokeGoogleToken` posts to Google's revoke endpoint and treats a 400 (already invalid) as success. |
| `packages/contracts`    | 24    | Schema compiles, fixtures validate, OpenAPI parses, `operationId`s unique, ADR-008's event fields and `EventOverride` (#172), ADR-010's `colour`/`tags` on `Event`/`EventInput`/`EventPatch` and their absence from `EventOverride` (#188, [PR #194](https://github.com/tux1235/kairos/pull/194)). **Plus the Google connection surface (3, #157, [PR #204](https://github.com/tux1235/kairos/pull/204), not yet merged)**: the five `/v1/connections*` paths exist, `AccountConnection` never carries `tokens`/`sync_token`, `uid` stays off `Event`. **#211/#212's `account_email` and `redirect_to` additions (2026-09-21) are additive and covered by the existing schema-compile test — no new case needed, count unchanged at 24.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**The web bundle is a CI step.** `pnpm test` never bundles, so a Metro-level break would go green
without it. CI also runs the OpenAPI breaking-change diff on any `openapi.yaml` change.

**Environment gotchas that read as a broken `main` and are not:**

- **Run `pnpm install` after pulling.** On 2026-09-24 it was `fast-xml-parser` (#282, CalDAV):
  `services/integrations`' build failed with `Cannot find module 'fast-xml-parser'`. Without
  corepack: `npx pnpm@10.15.0 install --frozen-lockfile` at the root. New dependencies (`@supabase/supabase-js`,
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
- **Plain `pnpm` is not on `PATH` on this machine, in Bash or PowerShell** (found 2026-09-21).
  Use `corepack pnpm <command>` instead — it works without a prior `corepack enable` (which itself
  fails with `EPERM: operation not permitted, open '...\nodejs\pnpx'`, harmless, `corepack pnpm`
  doesn't need it to have succeeded).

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

- **Two `apps/mobile` tests flake under load (2026-09-30).** CI failed #392 once on
  `settings-screen.test.tsx` › clearing the calendar (`Delete 46 events` not found); its rerun passed,
  and it passed 3/3 locally. Locally, `synced-calendar.test.tsx` failed once in a full run and
  passed alone. Both look like the waits `test/setup.ts` raised to 3s (#275) still being short on
  a loaded runner. **CI does not gate merging** (no branch protection) and a push to `main` runs no
  CI, so read a PR's checks before `gh pr merge`.

- **~~A provider win is never recorded, so the NFR-9 notice cannot fire (#253)~~ — fixed
  2026-09-23, test-only.** Found on hardware 2026-09-22: `syncOneConnection` pulled before it
  pushed, and `recordProviderWon` was wired only into `pushCalendar`'s 412 handler, so the pull
  overwrote the locally-changed row before the only code that would report the win ever ran.
  `pullCalendar` (`services/integrations/src/google-sync.ts`) now checks, for every row it's about
  to overwrite, whether that row changed locally since `calendar.pushed_at` (the same `needsPush`
  check `pushCalendar` already used) and calls `recordProviderWon` itself when it has — wired into
  both `syncOneConnection` (manual "Sync now" and the OAuth callback's initial sync) and
  `sync-loop.ts`'s automatic sweep, not just the 412 path. A new `google-sync.test.ts` case drives
  a controlled clock (not the real one — see #220 just below) through exactly this: a local edit
  after `pushed_at`, a provider edit in the same pull, asserting `providerWon: 1`,
  `onProviderWon` called with the local event's id, and the row ending up as the provider's
  version. **Not ADR-012 decision 4's deferred "superseded pending change"** — a different case.
  **Still keeps #165 open, but on verification now, not code**: re-run the issue's own live steps
  (rename in Kairos and in Google, `Sync now`) against a real account and confirm `sync_conflict`
  gets a row.
- **The client throws away the server's error `detail` (#251).** #234 put the real cause in
  `detail` specifically so it could be shown; `send()` in `apps/mobile/src/connections.ts` returns
  `response.ok` and drops the body, so every failure reads "Try again in a moment." Seen on the
  device: `Sync now` failed twice against a healthy server because the stored tokens could not be
  used, and retrying could never have fixed it — reconnecting did, immediately. **This answers the
  question the last pass left open** ("whether the client shows that `detail` anywhere is Dev A's").
  It does not.
- **An optimistic row must be what the re-read will produce (#252, closed).** It was not: `save`
  wrote the colour the _editor_ opened on, so an event moved between calendars carried its old
  calendar's colour onto the board until the subscription's re-read repaired it — and on a device,
  once in four attempts, that read did not come and the wrong colour stood until a force-stop. The
  rule now holds on both paths (`save` and `updateCalendar`), and the pass that follows confirms
  rather than repairs. **Any future optimistic write is subject to it.** The editor half, #260,
  is closed too: `Calendar colour` is the event's calendar's own, found in `calendars` for a
  writable one and handed over by the screen for a mirrored one or a signed-out device's (Blue).
- **~~`schema_migrations` had RLS off (#266)~~ — fixed in code 2026-09-24.** The owner fixed the
  live table on 2026-09-23. `ensureMigrationsTable` now also enables RLS and revokes
  `anon`/`authenticated` on every run. The revoke is guarded on `pg_roles`, so a plain Postgres
  without Supabase's roles still works. Both statements are idempotent. **Confirmed live
  2026-09-24**: `0010`/`0011` applied and `status` read back through the RLS-on table.
- **~~`packages/db`'s in-memory event store test asserts `updated_at` does not change (#220)~~ —
  fixed 2026-09-23.** `test/in-memory-event-store.test.ts:69` used to compare the updated event to
  `{ ...created.value, title: 'Renamed' }`, and `created.value` carries `updated_at` while
  `updateEvent` stamps a fresh one — so it passed only while both landed in the same millisecond.
  It red PR #245's CI, a client-stream PR touching no file in `packages/db`, and went green on a
  re-run of the same commit. Now asserts everything else in place and only that `updated_at`
  itself moved forward (`toBeGreaterThanOrEqual`), never comparing it for equality against the
  pre-update value. **#246 was filed for this before #220 was spotted and is closed as its
  duplicate.**

- **~~`packages/db`'s REST-facing `EventStore` had no `colour`/`tags` (#164's other half)~~ — fixed
  2026-09-23.** `EventInput`/`StoredEvent`, `services/api`'s validation (`HEX_COLOUR`, `isValidTags`
  — ADR-010's own rule, "refuses only a null or empty tag") and both stores' column lists
  (`supabase-event-store.ts`'s `EVENT_COLUMNS`, the in-memory store's seed construction) now carry
  them — the same class of gap #197 already fixed once for `alerts`/`alarm`, and #157 fixed again
  for `uid`. **One thing this fix had to get right that the others didn't:** Google carries no
  equivalent of either field, so `google-sync.ts`'s `mapGoogleEventToInput` no longer returns them
  at all (`Omit<EventInput, 'colour' | 'tags'>`) — a pull's `updateEvent` on an existing row omits
  the keys rather than resetting them to `null`/`[]`, so a user's own colour/tags on a mirrored
  event survive a sync instead of being wiped on every pull. A brand-new row (pull's create branch,
  and ICS import) gets explicit `null`/`[]` defaults at its own call site instead.

- **#157 (Google Calendar two-way sync) is series-masters-only; its three PRs are merged
  ([PR #203](https://github.com/tux1235/kairos/pull/203) migration, [PR #204](https://github.com/tux1235/kairos/pull/204)
  contract, [PR #206](https://github.com/tux1235/kairos/pull/206) wiring), each carrying its own
  debt:**

  - ~~Single-occurrence exceptions~~ — **#205, done 2026-09-24** (see Platform's list).
  - `google-client.ts`'s HTTP shapes were first run live on 2026-09-18: OAuth, `calendarList`
    and `events.list` work; `events.patch` failed in practice — **#215, fixed in code the same
    day** (`google-sync.ts`'s `pushCalendar`/`pullCalendar`; see the Platform next-issues list for
    the fix and its one stated remaining gap: `eventType` isn't persisted, so a read-only event's
    skip only holds within the sync cycle that saw it). Verified live 2026-09-19.
  - Token encryption (`token-crypto.ts`, AES-256-GCM keyed by `KAIROS_TOKEN_ENCRYPTION_KEY`) is a
    stated stand-in for SSD §12.2's "managed KMS key" — no KMS exists in `infra/` yet.
  - The automatic sync loop (`sync-loop.ts`) is a plain `setInterval` inside `services/api`'s own
    process under the Supabase service-role key — single-process, no distributed lock (only an in-process
    per-connection one, #420), a stand-in
    for a real worker/queue. It's also the one deliberate place RLS is bypassed; every user-facing
    route still goes through a caller's own token as before.
  - The automatic loop maps a Google all-day event's date using `'UTC'` as "the calendar's own
    zone" (`calendar` has no timezone column) rather than the connecting user's `home_tz` — the
    manual `/v1/connections/:id/sync` endpoint and the OAuth callback's own initial sync both use
    the real `home_tz` (reusing ICS import's identical, already-existing answer to the same gap);
    only the unattended loop takes the simpler path. A stated simplification, not a silent one.
  - Deleting a locally-created, Google-linked event through `DELETE /v1/events/:id` removes the
    Kairos row but does not yet tell Google — the next pull re-imports it as "new". Propagating a
    delete needs the deleting request to know which connection owns that event's calendar, a
    cross-cutting lookup not wired up this session (`deletePushedEvent` exists in `google-sync.ts`
    but nothing calls it yet).

- **Settings' sections and the calendar controls: Android dev build looked at, iOS not.** The
  owner went through them on the Android dev build (2026-09-16) and found them fine, bar the
  colour name not looking pressable, which is now a button. iOS passed on build 14 (2026-09-23).
  Still unchecked: #164's first criterion across two devices (a colour changed on one appears on the other).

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
  so they are stated, not silent.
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
- **~~ADR-008's client half is unwitnessed between two devices~~ — witnessed 2026-09-17 (owner).**
  Every test stubs the socket, so this was the proof owed. Run on an Android phone and a
  `kairos-pixel-7` emulator signed into one account: two alerts and the alarm set on the phone
  arrived on the second device as `Alarm, 10 minutes before +1`; one week of a weekly series moved
  five hours showed moved there, with the weeks either side untouched; deleting the series with
  "All events" took the moved week with it. So reminders upload as a real array and override
  payloads as a real object, and an override arrives as an override rather than as a cancellation
  plus a stray event. **Events split by the old "This event"** (a cancelled week plus a one-off
  event) stay split; nothing can tell which one-off belonged to which series.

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
  `app.json`, so Android will use its own default rather than a drawn mark — correct for now
  (`Icon` draws in-app marks from views, which a notification cannot use; a notification mark
  would be an asset like the app icon), and a thing to look at rather than to be surprised by.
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
- **~~The appearance choice does not survive a restart~~ — done.** `AppearanceProvider`
  (`apps/mobile/src/appearance.tsx`) reads it off the device and hands it to `ThemeProvider` as
  `initial`; the provider reports a new choice through `onPreferenceChange` and still holds no
  storage of its own. Verified through a real browser reload against an opposite phone setting.
  **Still not witnessed on a phone**: the line was never added to the device-pass list before that
  pass ran, so the native AsyncStorage backend remains unobserved. One force-quit next time
  anyone has the dev build open — **now item 4 on the device-pass checklist**, which is the list
  that did not exist when this was missed.
- **A timed repeating event expands in the home zone, not its own `tz`** (#115). `StoredEvent`
  has no zone and this client writes the home zone into `event.tz`, so everything the phone
  authors is right; a timed series from another zone (P3's providers) keeps its wall-clock time in
  the wrong zone across a DST change only one of the two zones has. **All-day events are fixed**
  (#153): `mapping.ts` reads their dates in `tz` and hands the board home-zone midnights. Editing
  one rewrites it in the home zone with the same dates, which ADR-008 allows.
- **A repeating event's alerts are laid down five weeks ahead** (`reminders.ts`), re-planned
  whenever the app opens or the calendar changes. A phone not opened for over a month misses
  monthly alerts past the horizon.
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
- **Credential hygiene:** the Google OAuth secret and the Apple `.p8` key belong in Supabase's
  dashboard and local `.env`, never in the repo.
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
  check.~~ Done.** `packages/db`'s `migrate:status` (read-only drift report) / `migrate:apply`
  (transactional, one migration at a time) / `migrate:backfill` (records a migration already known
  live, without running its SQL) replace the SQL-Editor hand-paste — see `packages/db/README.md`.
  **`0001`–`0004` are backfilled into `schema_migrations`** (Dev A, 2026-09-17, #162) — no SQL ran,
  all four were already live. `migrate:status` should report no drift. A `migration-drift` CI job
  exists on `main` but is inert — it needs a `STAGING_DATABASE_URL` secret, and no staging
  environment exists yet.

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

- **A feed URL is guarded against SSRF, with one gap (#160).** `fetchIcsFeed` resolves the host
  and refuses a loopback/private/link-local/CGNAT address on every fetch and redirect hop. A DNS
  answer that changes between that lookup and `fetch`'s own (rebinding) is not covered. The full
  fix is pinning the connection to the checked address, which Node's `fetch` cannot do without a
  custom dispatcher. Worth doing before the API leaves the laptop.

- **Check `gh pr checks` before every merge.** `gh pr merge` doesn't wait for or respect CI
  without branch protection, and #281 merged red once (2026-09-24). Open decisions already has
  branch protection.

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
