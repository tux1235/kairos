# Kairos — Project State

> **This file is the state; `docs/SSD.md` is the plan.** Read it top to bottom at the start of
> every session — it exists so somebody returning after a week, or an assistant with no memory,
> can reconstruct where things stand in two minutes. The session ritual itself lives in
> CLAUDE.md §0 and is not repeated here.
>
> **It records _state_, not history.** Git holds the history. **Do not add a session block on
> top — edit the sections below to say what is true now**, and delete a section the moment it
> stops being true. Everything above `# Reference` stays under ~150 lines (CLAUDE.md §0).
> Last pruned: 2026-09-18 (still over the ~150-line budget — a real prune is due).

---

## Current phase

**P3 — External calendars** (SSD §10), **started 2026-09-16**, signed off by all three developers.

**P2 exit is met** (owner, 2026-09-16): the dogfood week ran on both builds (Android and iOS), and
every feature merged since was tested on an Android dev build. The device pass is clean — run 6 closed
the last boxes, including the two-phone checks and the refused-connection notice (checklist in
Reference). The P2 story is in git history and in the per-PR descriptions; it is pruned from here.

**P3 exit** (SSD §10): a user with Google, Outlook and iCloud accounts sees one coherent merged
calendar, edits propagate both ways within 60 seconds, and a two-week soak test shows no duplicate
or lost events. Per SSD §10 P3 and ADR-005/006, the phase also carries FR-10 (ICS import/export
and feed subscription), FR-8 (iTIP invitations) and FR-13 (calendar/event colour and tags).

**Builds.** Android: `development` build `c472057c` (2026-09-19, at `eb5791d` — the first with
#72's three file modules; dev client, JS from Metro on this PC; reload to pick up `main`). Installed
on `kairos-pixel-7` only — **the phone still has `49d11fd3`, which crashes into `Cannot find native
module 'ExpoDocumentPicker'` on today's `main`; install `c472057c` on it first** (EAS build page). iOS: TestFlight build 13 (`0848f658`, at `82d7f66`) predates the demo-calendar
removal, the boxed text fields, Clear calendar, the year wheel and Change password — **the next iOS
build waits until more P3 features have landed** (owner, 2026-09-16; #163).

**Carried over from P2 (none gated the exit):** ADR-002's amendment (the store/AsyncStorage split,
#69) is proposed, not signed. Every migration through `0005` is recorded in `schema_migrations`
(#162's backfill, 2026-09-17), `0006` with them since 2026-09-18, and `0007` applied live the same day (owner, during #165's device
pass), and **`0008`/`0009` applied live 2026-09-21** (owner, during #72's attempted pass);
`migrate:status` reports nothing pending, so there should be no drift. Applying `0008`
reintroduced the duplicate connection it was written to prevent — **#233, fixed in code
2026-09-22** (no new migration: `upsertGoogleConnection` now finds and backfills a lone
pre-`0008` NULL-`account_email` row on reconnect instead of only matching by email).

---

## Where each stream stands

| Stream     | Owner | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Blocked by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client     | Dev A | **P2 done.** Six views, editor, search, reminders and alarm, settings (incl. Clear calendar), offline and sync, auth (link, code, Google, password), through Impeccable (DESIGN.md). **P3: #164 closed 2026-09-18** — FR-13 whole: per-calendar colour and visibility, the Settings split into four sections, and per-event colour and tags in the editor, the views, search and sync. **#165 in progress:** the conflict strip, and Settings → Accounts (connect Google, sync now, disconnect, each account's state, a failed one named on the index) are built, and its device pass passed 2026-09-18 except for pushing to Google (#215) — **retested live 2026-09-19 on `kairos-pixel-7` after #221 and passed**: a Kairos edit reached Google after `Sync now`, `Sync now` no longer reports a failure, and a read-only (Gmail/birthday) event did not block the rest. **The NFR-9 provider-win notice is built, 2026-09-21** — the client mirrors `0009`'s `sync_conflict`, reads it off the existing `owned_calendar` stream, and states it in `Notice`'s `quiet` configuration behind a write failure and ahead of `say`; "seen" is a device-local watermark, which ADR-012 leaves to the client. NFR-9's superseded-pending-change half stays unbuilt and named, per ADR-012 decision 4. A failed account, a second Google account, and the connect/disconnect flow finishing on its own are unblocked too (#209/#211/#212, merged 2026-09-21) — nothing left on Dev B's side for #165, and everything remaining on it is a device pass gated on `0008`/`0009` being applied live. **#72 closed 2026-09-21** (import/export in Settings → Calendar, merged as #224) — **its device pass passed in full** on dev build `c472057c`: export, import, recurrence, reminders, a DST-crossing series, a malformed `VEVENT` skipped with its reason, and an unreachable server stated in place. Occurrence-level change is not carried and is stated before it happens (#205/#223, Dev B); iOS unverified (#163). **#236 built and merged 2026-09-21** (ADR-013): creating a calendar and choosing an event's, FR-2's missing half — the pass that went looking for it found the app could do neither. Its other side is **#239** — a calendar still cannot be deleted, which needs a product decision about the events inside before it can be built. **#237 closed 2026-09-22** — the client halves of #211/#212 are wired: `startGoogleConnection` sends `redirect_to` so the in-app browser closes itself, a refused redirect is told apart from an outage, `?status=failed` is stated instead of passing in silence, and every row and control names its account by `account_email` (falling back to the provider where there is none). The one-Google-account guard is lifted — #211 made a second account a second connection, so the reason to hide the button was gone. It also corrected `DisconnectSheet`, which still promised the mirrored calendars would stay on the board after #212 made disconnect delete them. **Its device pass passed 2026-09-22** (#248 and #252 found alongside). **#244 closed 2026-09-22** — the uncaught `refresh()` that exited the mobile suite 1 with every test passing; both call sites now swallow a read the database refused, with a deterministic regression test. **Open on this stream: #239.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | **#153 is done** — the four ADR-008 client criteria merged (#184, #185, #186 and the "This event" override), and the two-phone check passed on 2026-09-17 (an Android phone and a `kairos-pixel-7` emulator, one account). **#164's device pass passed on both devices, 2026-09-18** (owner; phone + `kairos-pixel-7`, one account). It found one bug, fixed in #202: colour and tags synced and showed in the editor on both devices, but the board drew every event in its calendar's colour — `toStoredEvent` read the calendar's into `colour` instead of letting an own colour replace it, against the `ownColour ?? calendarColour` the editor and the local store both keep. Apple Sign-In has a declared capability and no handler. |
| Platform   | Dev B | **P2 done.** Schema `0001`–`0007` live with RLS; PowerSync live over WebSocket; `/v1/me`; ICS codecs and endpoints (#61, #70); `has_password()` (`0004`, live 2026-09-16). `0005` (alerts/alarm) applied by Dev A 2026-09-17 ([PR #178](https://github.com/tux1235/kairos/pull/178)); `0006` (`uid`/`colour`/`tags`, ADR-009/ADR-010) applied by Dev A 2026-09-18 ([PR #198](https://github.com/tux1235/kairos/pull/198), #189 — merged with no review recorded on the PR, see Open decisions); `0007` (Google connection sync state, #157, [PR #203](https://github.com/tux1235/kairos/pull/203)) applied by Dev A 2026-09-18 during #165's device pass; `migrate:status` reports nothing pending. [PR #197](https://github.com/tux1235/kairos/pull/197) (alerts/alarm REST wiring + VALARM round-trip) merged 2026-09-18, also with no review recorded. **#157 (Google Calendar two-way sync) — the OAuth-app/test-account blocker is gone.** Split three ways mirroring the ADR-008 lineage: **`0007_google_connection.sql`** ([PR #203](https://github.com/tux1235/kairos/pull/203)) and the **`/v1/connections*` contract** ([PR #204](https://github.com/tux1235/kairos/pull/204)) are both merged; [PR #206](https://github.com/tux1235/kairos/pull/206) (OAuth flow, token encryption, `google-client.ts`, `google-sync.ts`'s pull/push, `sync-loop.ts`'s interval loop) is merged too (2026-09-18) — #157's series-masters wiring is on `main`. Series masters only — single-occurrence exceptions counted and left alone, split to **#205**. `google-client.ts`'s first live run (2026-09-18): connect and pull work, push fails. **#215 fixed in code 2026-09-18** — `pushed_at` is now seeded right after the first pull so nothing just-pulled bounces straight back, a Gmail-derived/birthday event is skipped instead of refused every sync, and one event's refusal is now logged and skipped rather than throwing and blocking the rest of the calendar (details in Known problems/debt). **Verified against a live account 2026-09-19** (owner, #165's retest on `kairos-pixel-7`): a Kairos edit reached Google, `Sync now` reported no failure, and a read-only event did not block the rest. **The REST-layer `colour`/`tags` gap two sessions found independently today is still open** (Platform's next-issues list). **#209, #210, #211 and #212 merged 2026-09-21** (PRs #227–#230, assistant session, frozen-surface sign-off relayed by the owner — same pattern as #188/#194): a failed sync now sets `reauth_required`/`error` instead of staying silently `active` (#209); a provider win is recorded in a new `sync_conflict` table, replicated via PowerSync, no REST (#210, **ADR-012**); a second Google account creates a second connection instead of overwriting the first, and `AccountConnection` gains `account_email` (#211, migration `0008`); `POST .../google/start` takes `redirect_to` so the phone's in-app browser closes itself, and disconnect now revokes at Google, clears the tokens and deletes the mirrored calendars (#212). **`0008` and `0009` are merged to `main` but not yet applied live** — no Supabase credentials were available in the session that wrote them; `migrate:apply` still needs to run against the real project, the same gap `0007` had before #165's device pass closed it. **Applied live 2026-09-21** (owner, during #72's attempted pass; `migrate:status` reports nothing pending) — applying `0008` surfaced **#233, #234 and #235, all three fixed 2026-09-22** (assistant session, Dev B stream, no contract/migration touched): **#233** — `upsertGoogleConnection` matched `.eq('account_email', …)`, which can never match the NULL a pre-`0008` row still carries, so the first reconnect after the migration duplicated it; it now falls back to the lone legacy NULL-`account_email` row for that provider and backfills it on reconnect instead of inserting a second one (`packages/db/src/supabase-connection-store.ts`). Its own test exposed a second, pre-existing gap in the fake-PostgREST double: `PATCH` ignored `.single()` and always answered with an array, silently breaking any assertion reading `.id` off an updated row — fixed alongside it (`test/helpers/fake-postgrest.ts`). **#234** — the connection endpoints' bare `catch {}` reported a missing column exactly like a real outage; `GET /v1/connections`, `DELETE /v1/connections/:id`, `POST .../:id/sync` and the callback's config-vs-outage split now surface the underlying error's own message. **#235** — a calendar made in Google after connect needed a destructive disconnect/reconnect to appear; `syncOneConnection` now rediscovers and re-mirrors the account's calendars on every sync, not just at connect (a `discoverCalendars` flag, default `true`; `false` only on the callback's own call, which just discovered them a few lines up), wired into the manual "Sync now" route. **`sync-loop.ts`'s own separate 30-second interval implementation does not call it yet** — a periodic rediscovery there is a real Google-quota cost this session didn't decide to spend, left open and named rather than guessed at (CLAUDE.md §4/§6). 2 new tests (`packages/db` +1, `services/api` +1); full `test`/`typecheck`/`lint`/`format` green on both packages. | Branch protection needs a paid GitHub plan; the Google Cloud project may move to a company account (a migration, not a blocker). #157's three PRs (#203, #204, #206) are merged, and its first live run (2026-09-18, #165's device pass) showed connect and pull working and push failing (#215, fixed in code the same day and verified live 2026-09-19). **#209–#235 are all closed** (2026-09-21/22) — nothing left blocking #165's device pass on Dev B's side; #157's own remaining gap is still single-occurrence exceptions (#205, needs its own `event_exception` data layer).                                                                                                                                                      |
| Scheduling | Dev C | **P2 done**, test-first and fully covered: conflict detection, free/busy, the FR-12 parser. `detectConflicts` surfaces in P3 (conflict banners), `computeBusyIntervals` feeds the solver in P4 (#31). **P3 backlog merged 2026-09-17:** ADR-008 in `openapi.yaml` (#172, alerts/alarm, `EventOverride`, the all-day rule); free/busy reads `busyStatus`, all-day included (#173); ADR-009 and `groupByUid`, UID as the cross-provider identity (#174); `detectSeriesConflicts`, RRULE-aware conflicts for #165's banners (#175); ADR-010's `colour`/`tags` on `Event`/`EventInput`/`EventPatch`, `EventOverride` untouched (#188, [PR #194](https://github.com/tux1235/kairos/pull/194)) — #189 (Dev B) merged on top of it; #164 (Dev A) closed 2026-09-18, using both.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

**Dev A = `matija-tusek`, Dev B = `marko-majstorovic`, Dev C = `ercegbojega`** (added as a
collaborator on `tux1235/kairos`, 2026-09-16). **`tux1235`, the repo owner, is Dev A too** — the
same person as `matija-tusek` (owner, 2026-09-17), so a review from either account is Dev A's
signature. Before this, Dev C had no GitHub account and the
owner signed frozen-surface changes in person, recorded in the PR by hand (as #57 and #146 do) —
that history stands; #151 onward should show Dev C's own review on the PR instead. **#172 did
not quite:** Dev B's sign-off was relayed by Dev A, not given as a GitHub review (recorded on the PR).
**#194 (#188) further from the pattern:** both Dev A's and Dev B's sign-off were relayed by the
owner in the assistant session and merged by the owner by hand — neither is a GitHub review, and
no sign-off comment landed on the PR itself (the harness refused to post one as a self-approval
risk). It also merged as a merge commit, not the squash the conventions call for — one more thing
to watch for on a manual merge. Worth a real review from both on the next frozen-surface PR.

---

## Next 3 issues per stream (ordered — start at the top)

_All on GitHub (`phase:P3`, one `stream:` label each), created 2026-09-16._

**Client (Dev A)**

~~**#164**~~ **closed 2026-09-18** — FR-13's per-calendar and per-event colour and tags, verified
on two devices (phone + `kairos-pixel-7`, one account). Its last criterion, colour mapped to each
provider's own (ADR-010 decision 4), is **carried to #157 and #158** and recorded on both: there is
no provider connected to map to yet. `packages/db`'s `EventStore` still has no `colour`/`tags` on
the REST side (found independently by two sessions 2026-09-18; PROJECT.md's debt register).

**The device pass ran on 2026-09-22** (emulator `kairos-pixel-7`, dev build off `main` at
`7234911`, `services/api` in the owner's window, two live Google accounts). **#236, #237 and
#165's remaining checks all ran.** Everything #237 and #236 shipped passed on hardware; #165
passed every check but one, and that one is a real defect (#253).

**Passed:** the in-app browser closes itself after consent and the app states
"Google connected" (#212); `redirect_to` is accepted — a dev build's `Linking.createURL` resolves
to `kairos://<metro-host>/...` and clears the server's `kairos://` allow-list; every row and
control names its account by address, including with **two accounts connected side by side**
(`tuxotrik@gmail.com` and `matijat2004@gmail.com`, #211/#237); `DisconnectSheet`'s corrected
sentence is live and true; a reconnect does not duplicate the connection (#233); a failed sync is
stated in danger ink and in words, never silently (#209); the clash strip reads
"Overlaps Book club evening, 09:00 – 09:30." (#165/#156); and all five of #236's criteria —
creating a calendar, surviving a restart, naming and changing an event's calendar, a deliberate
name-ordered default, and read-only mirrored calendars kept out of the picker.

**Failed: the provider-win notice (#253).** Editing one event in Kairos and the same event in
Google, then syncing, ends with the provider's version on the board and **no `sync_conflict` row
and nothing said**. The cause is not the client half, which is built and unit-tested:
`syncOneConnection` pulls before it pushes, so the pull overwrites the local row before
`pushCalendar`'s 412 handler — the only caller of `recordProviderWon` — can see a clash. #165's
"a provider that wins a conflict is stated" criterion is therefore **not met in practice**, and
#165 stays open on that alone.

**Found on the way:** #248 (a new event's `Calendar` row says `Default` and names nothing),
#250 (two calendars with the same name are indistinguishable — a normal two-account case, not
leftover state), #251 (the client drops the server's `detail` from #234 and offers a retry that
cannot fix a token failure — this is the question PROJECT.md left open for this pass, and the
answer is that it shows it nowhere), #252 (the board can keep an event's old calendar colour
after a move until a restart; intermittent, 1 in 4). **#249 was filed and closed the same day** —
three calendars looked stranded by a vanished connection, and connecting the second account
revealed the connection was a pre-`0008` row with a NULL `account_email` that #233's fallback
then backfilled. **#246 was closed as a duplicate of #220**, which was already open for the same
`updated_at` millisecond flake.

**Reading the device's own SQLite is the way to settle these** — `adb exec-out run-as
app.kairos.client cat databases/kairos.sqlite`, **and its `-wal` alongside it**, or the copy reads
minutes stale and invents bugs that are not there (it did, twice, during this pass).

Setup, corrected: `emulator -avd kairos-pixel-7 -no-boot-anim` (**`-scale` is ignored from
emulator v31 on**, and `adb shell wm size` resizes the _guest_, not the host window — shrink the
window in the AVD's own `config.ini`: `hw.lcd.width=432`, `hw.lcd.height=960`,
`hw.lcd.density=168`, then cold-boot with `-no-snapshot-load`), `adb reverse` 8081 and 3001,
`pnpm --filter @kairos/mobile dev`,
and `services/api` in the owner's own window with `start`. **That window needs all six env vars**
— `SUPABASE_URL`, `SUPABASE_ANON_KEY`, the three `GOOGLE_OAUTH_*`, and
`KAIROS_TOKEN_ENCRYPTION_KEY`; a missing `GOOGLE_OAUTH_*` reads as "Google can't be reached" and a
missing anything else as "Kairos can't reach your accounts", neither of which names the cause —
**#234, the server side fixed 2026-09-22**: the connection endpoints now put the real cause in the
response's `detail` (a missing `KAIROS_TOKEN_ENCRYPTION_KEY` now says so by name, and a thrown
error's own message rides along instead of a fixed "Database unavailable" string). Whether the
client shows that `detail` anywhere is Dev A's — still worth a look next device pass.

~~**#72**~~ **closed 2026-09-21** — FR-10's client half, and the first P3 client issue to pass a
device pass end to end. Settings → Calendar's `Import a file` / `Export a calendar` went through
`TransferSheet`: the export is a well-formed `.ics` (CRLF, `TZID` per `DTSTART`/`DTEND`, `RRULE`,
a `VALARM` per alert), recurrence and reminders both survive the round trip, a September weekly
series still draws at its local time in November (Europe/Zagreb turns 2026-10-25), a malformed
`VEVENT` is skipped with its own reason while the rest of the file imports, a calendar with no
events says so, and an unreachable server is stated inside the sheet rather than on a new surface.
**What it does not carry is occurrence-level change** — an export writes series masters only
(**#205**) and an import reads neither `EXDATE` nor `RECURRENCE-ID` and dedups by nothing
(**#223**), so re-importing into a calendar duplicates it. Both are Dev B's, both were stated to
the user before the transfer, and that warn-and-go-on rule is the owner's call of 2026-09-19 — the
warnings come out when #205/#223 land. **Unverified on iOS** (#163): the share sheet opens as the
transfer sheet closes.
**The emulator cannot complete a round trip unaided** — its share sheet offers only Drive. Bridge
it: `adb exec-out run-as app.kairos.client cat cache/<Name>.ics > out.ics`, then `adb push out.ics
/sdcard/Download/`. Use `exec-out`, **not** `adb shell cat`, which inserts CR and breaks RFC
5545's CRLF; from Git Bash prefix the push with `MSYS_NO_PATHCONV=1` or the `/sdcard` path is
rewritten. The same trick hands the app a deliberately malformed file, which is the only way to
check the skip path by hand.

1. **#165** — multi-account UI, sync status, conflict banners. **Everything buildable is merged**
   (the conflict strip; Settings → Accounts; Google connect, pull, Disconnect, and push retested
   live 2026-09-19 after #221) — **and the NFR-9 provider-win notice with it, 2026-09-21**: the
   client mirrors `0009`'s `sync_conflict`, reads it off the existing `owned_calendar` stream
   (`sync/conflict-store.ts`), and `NoticeHost` states "Your change to “X” was replaced by the
   provider’s version" in `Notice`'s existing `quiet` configuration — third in the one slot,
   behind a write failure and ahead of `say`. "Seen" is a **device-local watermark**
   (`provider-wins.ts`, `kairos.provider-wins.v1`), which ADR-012 leaves to the client on
   purpose; a device with no watermark takes one from the clock and says nothing, so a fresh
   sign-in does not open on months of conflicts another phone already read. 28 tests.
   **NFR-9's other half — a superseded pending change — is deliberately not built**: ADR-012
   decision 4 records that nothing in the sync engine detects it, and inventing a detector is
   scope this issue did not ask for (CLAUDE.md §4). Say so rather than tick it.
   **The device pass ran 2026-09-22 and #165 is down to one thing.** A failed account (#209), two
   Google accounts (#211), the browser closing by itself (#212) and the clash strip all passed on
   hardware. **The provider-win notice did not fire and cannot** — see #253: the notice's client
   half is correct and is simply never given a row, because `syncOneConnection` pulls before it
   pushes and only `pushCalendar`'s 412 path calls `recordProviderWon`. #165 should not close
   until #253 does. (The Google test account is set to GMT — a time two hours out is that, not a
   bug.)
2. **#236** — **built and merged 2026-09-21.** FR-2's missing half, found when #72's pass had
   nowhere to import to: the app could neither create a calendar nor say which one an event was
   in (every event went to `SELECT id FROM calendar ORDER BY id LIMIT 1`). **ADR-013** records the
   scope decision — the owner took it as a spec gap, not a bug — and SSD §5.1's FR-2 is amended in
   the same PR. Settings → Calendar gains `New calendar` (name and colour in one sheet); the
   editor gains a `Calendar` row above `Colour`, offering writable calendars only. No endpoint, no
   migration, no contract change: the upload connector is table-agnostic and `calendar_all_own`
   already admits an owner's insert. It also fixed two silent losses on the way — `saveSyncedEvent`
   never wrote `calendar_id` on an update (so a move would have done nothing; now written only
   when the event names a calendar, keeping #179's protection), and `defaultCalendarId` now orders
   by name and skips read-only calendars. **Its device pass passed on 2026-09-22**, all five
   criteria: a calendar created with a name and colour survived a restart, the editor names and
   changes an event's calendar, an untouched new event landed in the alphabetically-first
   _writable_ calendar (so the new ordering is live), and the two read-only Google mirrors were
   kept out of the picker. Two findings came with it — **#248** (a new event's row reads `Default`
   and names nothing, and the picker highlights no row until one is chosen) and **#252** (the
   board kept the old calendar's colour after a move until a restart; 1 in 4, storage was correct
   throughout).
3. ~~**#237**~~ **closed 2026-09-22** — the client halves of #211/#212. `startGoogleConnection`
   now posts `redirect_to` (the same deep link handed to `openAuthSessionAsync`), so the callback
   302s the in-app browser home and it closes itself; a `400` on that redirect is told apart from
   an outage, because a server that does not know this build's scheme is not Google being
   unreachable; and `?status=failed` on the way back is stated rather than passing in silence,
   which the old code could not do — it could not tell a refusal from someone closing the browser,
   and said so in its own comment. Every row and control names its account by `account_email`
   (`accountName`, falling back to the provider on a pre-`0008` row or a provider that gives none
   — #158), which is the whole point of the field. **The one-Google-account guard is lifted**: it
   existed because a second connection used to overwrite the first, and #211 ended that, so
   `Add another Google account` is offered as a `quiet` control beside the accounts already
   listed. Through Impeccable per CLAUDE.md §5; `DESIGN.md` gains the `AccountList` section it
   never had. **It also corrected a false sentence**: `DisconnectSheet` promised the mirrored
   calendars would stay on the board, which stopped being true when #212's server half made
   disconnect call `deleteConnectionCalendars`. 11 new tests. **Its device pass passed in full on 2026-09-22**, on the same screen as #236's and
   #165's: the in-app browser closed itself and the app said "Google connected", a second Google
   account connected beside the first and the two rows are told apart by their addresses, every
   control's accessible name carries its account (`Sync matijat2004@gmail.com now`), and the
   corrected `DisconnectSheet` sentence is on screen and true.
4. ~~**#244**~~ **closed 2026-09-22** — the uncaught `refresh()`. Both call sites that start it
   could not await it (`db.onChange`, and the `.then(refresh)` after the reminder handover, whose
   `.catch` guarded only `moveLocalReminders`), so a rejection from any of its reads escaped the
   process. Both now go through one `start()` that swallows, for the reason the file already gave
   for `unseenWins`: the rows are durable and the next change asks again. A genuine read failure is
   swallowed with it and that is recorded, not glossed — stating one needs the fourth
   `NoticeSource` the same function already named and deferred, and an unhandled rejection was
   never telling anybody anyway. The regression test forces a read to refuse rather than racing a
   teardown, so it is deterministic. **10 consecutive suite runs exit 0**, which is the criterion,
   since every test passed on the failing runs and only the exit status showed it.
5. **#239** — a calendar can be made but not deleted (#236's other side, found the moment the
   first throwaway calendar existed). **Blocked on a product decision**, not on code: what happens
   to the events inside — refuse while it holds any, delete them with it naming the count the way
   `ClearCalendarSheet` does, or move them to another calendar chosen in the same sheet. A
   mirrored calendar probably should not be deletable locally at all (it would resurrect on the
   next connect, or diverge — #235/#212). ADR-013 named the gap deliberately rather than
   inventing an answer (CLAUDE.md §4).
6. **#241** — **a spec question, not client work yet**, found closing #72: both halves of FR-10 go
   through `services/api`, so import and export are the one part of the app that needs the
   network — and NFR-2 says "every read and write works with the network disabled". Nothing is
   broken (the failure is graceful and says so), but it is an unstated exception. Three options
   on the issue: carve FR-10 out of NFR-2 and say why, move the codecs somewhere the client can
   reach offline, or export offline and leave import on the server. **All three developers**, then
   an ADR.
7. **#163** — the iOS build and device pass; Sign in with Apple is decided there. Now worth doing:
   one iOS build carries #164, #165, #72 and #236 together.

**From the 2026-09-22 device pass, in the order they are worth taking:** **#251** (the client
shows none of #234's `detail`, and tells people to retry a failure retrying cannot fix — NFR-9,
and small), **#248** (a new event's calendar is never named), **#250** (two same-named calendars
read identically, including to a screen reader), **#252** (the intermittent stale colour — wants a
failing test before a fix). **#253 is Dev B's** and is what #165 is now waiting on.

**Platform (Dev B)**

1. **#157** — Google two-way sync. **Series masters built 2026-09-18**, split three ways (the
   ADR-008 lineage's own pattern): **`0007_google_connection.sql`** ([PR #203](https://github.com/tux1235/kairos/pull/203) —
   `provider_calendar_id`/`sync_token`/`pushed_at` on `calendar`, `provider_event_id` on `event`)
   and the **`/v1/connections*` contract** ([PR #204](https://github.com/tux1235/kairos/pull/204))
   are both merged; [PR #206](https://github.com/tux1235/kairos/pull/206) (OAuth connect flow,
   encrypted token storage, `google-client.ts`, `google-sync.ts`'s pull/push, `sync-loop.ts`'s
   interval loop) is merged (2026-09-18). **Single-occurrence exceptions are
   out of scope here** — counted and left alone, split to **#205**, which needs its own
   `event_exception` data layer first (the same gap #159's override half already hit).
   **First live run 2026-09-18 (#165's device pass):** connect and pull work on a real account;
   push never succeeded (**#215, fixed in code 2026-09-18**, same session): `pushCalendar` now
   seeds `calendar.pushed_at` right after the first pull, before ever pushing, so a calendar's
   very first sync patches nothing back to Google; `pullCalendar` returns the `provider_event_id`s
   of any master Google marks `eventType: 'fromGmail'`/`'birthday'` (`isReadOnlyForApps`,
   `google-client.ts`'s `GoogleEvent.eventType`) and `pushCalendar` skips them outright instead of
   attempting and refusing every sync; and a refusal for any other event is now caught per event,
   logged (`console.error`, event id + Google's error) and counted (`PushSummary.failed`) rather
   than thrown, so it no longer blocks every other event in the calendar or leaves `pushed_at`
   stuck replaying the same failure forever. `services/api`'s manual sync route and `sync-loop.ts`
   both thread the pull's read-only set into the push and log a non-zero `failed` count. New
   regression test in `services/api/test/connections.test.ts` reproduces the exact device-pass
   shape (a calendar with one pre-existing Google event, first connect). **Verified against a
   live account 2026-09-19** (#165's retest: the edit reached Google, no failure reported, a
   read-only event did not block the rest). **Known gap, stated not silent:** the read-only skip is only as good as the
   ids `pullCalendar` saw in the _same_ sync cycle — an `eventType` isn't persisted anywhere
   (no schema change), so a `fromGmail`/`birthday` event edited in Kairos on a sync where Google's
   incremental page didn't return it again would still be attempted and refused once more; the
   per-event catch means that refusal is logged and skipped, not blocking, but not silently
   prevented either. Persisting `eventType` needs a `packages/db` migration — CLAUDE.md §2 sign-off,
   not done here. `uid` still has no index — fine for #157's own per-calendar
   lookups (it scans one calendar's already-fetched rows, not a global query), but worth revisiting
   if a future cross-calendar dedup needs one.
2. **#205**, and **#223** with it — the two halves of "an occurrence changed one at a time
   survives a transfer", both re-confirmed live by **#72's device pass, 2026-09-21**: an exported
   `.ics` contained no `RECURRENCE-ID` and no `EXDATE` at all, and re-importing it duplicated
   every event. **#72 shipped and closed around this**, stating each loss before it happens (the
   owner's warn-and-go-on call of 2026-09-19) — `apps/mobile/src/ics-transfer.ts`'s
   `exportLosses`/`importLosses` and `TransferSheet`'s sentences come out when these land, and
   not before. #205 is the data layer (store + REST) #157's exceptions and #159's
   overrides both need, then the Google `instances()` mapping on top of it.
3. **#159** — ICS `VALARM` and overrides. **VALARM half done, [PR #197](https://github.com/tux1235/kairos/pull/197),
   merged**: export writes one per alert, import reads them back, round-tripped. **The
   RECURRENCE-ID/override half waits on #205** for the same `event_exception` data layer —
   re-checked 2026-09-21 (a session working #209–#212), still true, deliberately not started:
   #205 needs its own `packages/db` migration and wasn't part of that session's ask, so building
   it to unblock #159 would have been unrequested scope (CLAUDE.md §4). Then
   **#158** (Outlook, iCloud), **#160** (ICS feeds), **#161** (iTIP). API types from
   `openapi.yaml` still need an issue.
4. ~~**#209–#212**~~ **closed 2026-09-21**, found building #165's Accounts (2026-09-18), fixed in
   an assistant session (PRs #227–#230; frozen-surface sign-off on #210/#211/#212 relayed by the
   owner, same pattern as #188/#194): #209 a failed sync now sets `reauth_required`/`error`
   instead of leaving the row silently `active`; #210 a provider win is persisted to a new
   `sync_conflict` table, replicated via PowerSync, no REST (**ADR-012**) — #165's notice UI
   against it is **built (Dev A, 2026-09-21), device pass pending**; #211 a second Google
   account creates a second connection instead of overwriting the first, and `AccountConnection` gains `account_email` (migration `0008`);
   #212 `POST .../google/start` takes `redirect_to` so the phone's browser closes itself, and
   disconnect now revokes at Google, clears the tokens and deletes the mirrored calendars.
   **`0008` and `0009` are applied live** (owner, 2026-09-21; `migrate:status` reports nothing
   pending), which unblocked #165's remaining checks — **and surfaced three issues of its own,
   all three closed 2026-09-22 (assistant session, Dev B stream):**
   - ~~**#233**~~ **— the one that was actively wrong.** `0008` added `account_email` without
     backfilling it, and `upsertGoogleConnection` matched on `.eq('account_email', …)`, which
     never matches NULL, so the first reconnect after the migration duplicated every pre-`0008`
     connection. Fixed without a new migration: a lookup that finds no exact-email match now
     falls back to the lone pre-`0008` row (NULL `account_email`, at most one per user before
     #211) and backfills it on reconnect instead of inserting a second row. The owner's account
     still carries the duplicate this bug produced live — cleaning that up is a one-time data fix,
     separate from the code fix, and not done here (no Supabase credentials in this session).
   - ~~**#234**~~ — the connection endpoints' bare `catch {}` reported a missing column as
     "Database unavailable", naming no cause. `GET /v1/connections`, `DELETE /v1/connections/:id`,
     `POST .../:id/sync` and the callback's own "store not configured" branch now all surface the
     underlying error's message instead of a fixed generic string.
   - ~~**#235**~~ — provider calendars were discovered only at connect (`listGoogleCalendars` ran
     once, in the OAuth callback), so a calendar made in Google afterwards needed a destructive
     disconnect/reconnect to appear. `syncOneConnection` now rediscovers and re-mirrors calendars
     on every sync (`discoverCalendars`, default `true`; the callback's own call passes `false`,
     since it just discovered them), reached through the manual "Sync now" route. **Deliberately
     not done:** `sync-loop.ts`'s separate automatic 30-second sweep still discovers only via
     whatever it already has — adding a live Google API call to every unattended cycle is a real
     quota cost, and this session didn't have the standing to decide that trade-off alone
     (CLAUDE.md §4/§6). Needs a word from the team, then the same change mirrored there.
5. **The `colour`/`tags` REST-layer gap `0006` left open** (found independently by two sessions
   2026-09-18, reviewing #198 and adding #157's `uid`). `EVENT_COLUMNS`, `EventInput`/
   `StoredEvent` and `POST`/`PATCH /v1/events` still don't carry `colour`/`tags` — #188's contract
   is still untrue there, the same way `alerts` was until #197. Wiring them needs the checks
   mirrored in `validateEventInput`/`validateEventPatch` as `isValidAlerts` mirrors `0005`'s —
   otherwise `supabase-event-store.ts`'s blanket `23514 → invalid_range` answers
   `PATCH {"colour":"green"}` with a start/end error, and `POST` 500s. **`ics-import.ts` no longer
   discards the parsed `UID`** (#157/#206 picks up ADR-009 decision 2) — **`ics-export.ts` fixed to
   match, 2026-09-18**: `eventToVevent` exports the stored `uid` verbatim when one is set (an
   earlier import, or #157's Google sync) and only falls back to deriving one from `event.id` when
   there is none, so a re-exported event keeps its cross-provider identity (ADR-009 decision 2)
   instead of getting a fresh `@kairos.app` one every export.
6. **#160 (ICS feed subscription) — groundwork only, 2026-09-18.** New
   `services/integrations/src/ics-feed.ts`: `fetchIcsFeed` (conditional `If-None-Match`/
   `If-Modified-Since`, `webcal://`→`https://`, never throws — a `4xx`/network failure comes back
   as `{ status: 'error' }` so a caller can keep the last good events per #160's third criterion)
   and `diffIcsFeed` (a fresh parse against the `uid`s seen on the last good refresh — masters
   only, `RECURRENCE-ID` waits on #205 the same as #157/#159 — returns creates/updates/deletes plus
   the usual per-`VEVENT` skip list). Fully unit-tested (10 cases), **not wired to anything**: no
   subscribe endpoint, and nowhere to persist a feed's URL/`ETag`/`Last-Modified`/last-error
   (`calendar` has no columns for any of them) — both `openapi.yaml` and a `packages/db` migration,
   which CLAUDE.md §2 reserves to all three developers' sign-off and was not sought this session.
   Next: get that sign-off, add the migration and the subscribe endpoint, then wire this module to
   a periodic sweep (mirroring `sync-loop.ts`'s shape).

**Scheduling (Dev C)**

**The P3 backlog (#151, #154, #155, #156) is merged. #188 (ADR-010 in the contract) is merged too**
([PR #194](https://github.com/tux1235/kairos/pull/194)), and #189 (Dev B) on top of it — **nothing left to start**.

1. **All-day occurrences across DST** (needs an issue): `series-conflicts.ts` gives every
   occurrence the same `durationMs`, so a busy all-day series in a DST zone is an hour off in
   `computeBusyIntervals` on changeover days (ADR-008 says midnight to midnight in `tz`). Noted on #175.
2. **P4 prep** — the CP-SAT model (#31), which P3 ↔ P4 overlap allows (SSD §10.1).

**Branch protection is unavailable:** GitHub offers it for private repos only on a paid plan, so
the frozen-surface rule stays a manual check until the plan changes (Open decisions).

**Actions minutes are scarce too** (free plan, 2,000 a month; ~200 went on 2026-09-18). Since
ADR-011, a Markdown-only PR runs only `docs.yml`'s Prettier check, and `ci.yml` re-verifies `main`
weekly (Monday 06:00 UTC, or by hand via `workflow_dispatch`) instead of on every merge. Batch
`PROJECT.md`-only updates into one PR where you can. GitHub Pro ($4 a month) would add 1,000 minutes
and branch protection both.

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
  true rather than aspirational — and for a private repo it needs a paid GitHub plan), and **recording Dev C's sign-off on the PR itself** — as #57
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

**P3:** `openapi.yaml` gains ADR-008's wire semantics — `alerts`/`alarm` on `Event`,
`EventInput` and `EventPatch`, `EventOverride`, the all-day rule on `all_day` (#172; Dev A and C
on the PR, Dev B relayed). `0005_reminders_and_overrides.sql` ([PR #178](https://github.com/tux1235/kairos/pull/178), #152;
signed by all three, merged and applied live 2026-09-17) is what makes that contract true
in the database — `alerts`/`alarm` on `event` with no null elements, and a check that an
`event_exception` row is cancelled or carries a non-empty override object. Additive.
`openapi.yaml` also gains ADR-010's `colour` (nullable hex) and `tags` (string array, default
`[]`) on `Event`, `EventInput` and `EventPatch` — `EventOverride` untouched, decision 3 ([PR #194](https://github.com/tux1235/kairos/pull/194), #188;
Dev A and Dev B relayed by the owner, merged 2026-09-17). **`0006_event_uid_colour_tags.sql`
([PR #198](https://github.com/tux1235/kairos/pull/198), #189; merged 2026-09-18, no review recorded
on the PR) is what makes it true in the database** — `event.uid` (ADR-009 decision 2, nullable),
`event.colour` with `calendar.colour`'s hex check, and `event.tags text[] not null default '{}'`
refusing a null or empty element. Additive, and **applied live 2026-09-18.** The REST layer does
not carry `colour`/`tags` yet (Platform's next-issues list). `openapi.yaml` also gains
`AccountConnection` and `/v1/connections*` (#157, [PR #204](https://github.com/tux1235/kairos/pull/204),
merged); `0007_google_connection.sql` adds `calendar.provider_calendar_id`/`sync_token`/
`pushed_at` and `event.provider_event_id`, plus the `event_set_updated_at` trigger #157's push
sweep needs (#157, [PR #203](https://github.com/tux1235/kairos/pull/203), merged) — **applied live
2026-09-18** (owner, `migrate:status` before and after). `AccountConnection` gains `account_email`
(nullable) and `POST /v1/connections/google/start` gains an optional `redirect_to` (#211/#212,
[PR #228](https://github.com/tux1235/kairos/pull/228)/[PR #230](https://github.com/tux1235/kairos/pull/230);
sign-off relayed by the owner in the assistant session, 2026-09-21). **`0008_google_account_identity.sql`
(#211) rekeys `account_connection` on `(user_id, provider, account_email)` instead of
`(user_id, provider)`** and **`0009_sync_conflict.sql` (#210, ADR-012) adds the `sync_conflict`
table** (RLS via `event` → `calendar`, replicated over PowerSync, no REST surface) — both merged
2026-09-21, **neither applied live yet** (no Supabase credentials in that session;
`migrate:apply` is next).
P2's, pruned at the boundary (details in each PR): `0002`/`0003` RLS and the
participant trigger (#39, live), `openapi.yaml`'s event writes (#17, #38, #63), `GET /v1/me`
(#57), the ICS endpoints (#70, merged unreviewed — see Open decisions), and
`0004_has_password.sql` (#146, signed off by all three, applied live 2026-09-16).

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

**1890 tests, this table's own sum** (+2 on 2026-09-22: `packages/db` 116 → 117 and `services/api`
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
and `services/api` (46) re-measured 2026-09-18** — the table's `packages/db`=57 row below had not
moved since 2026-09-11 despite several merged sessions in between, so this count includes that
backlog, not only today's own additions (+5 for [PR #198](https://github.com/tux1235/kairos/pull/198)'s
migration tests; `services/integrations` +9 and `services/api` +6 are [PR #197](https://github.com/tux1235/kairos/pull/197)'s
own, both still awaiting review).

| Package                 | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`         | 374   | Time-zone/DST goldens, the RRULE engine, the 200+-case RFC 5545 suite (NFR-3's gate), civil dates, conflict detection/free-busy (`busyStatus`-aware, #173), RRULE-aware series conflicts (#175), UID grouping (#174), the NL parser. Re-measured 2026-09-17. 100% stmt/branch (98% until 2026-09-03 — closed the 5th-ordinal-BYDAY-doesn't-exist skip and the WKST/UNTIL parse-error paths). NFR-8's gate is 90%.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `packages/ui`           | 595   | **All six FR-4 views** — the agenda and year builders test-first, full-density month, the switcher plane — plus week-start, the ISO week-number gutter and the working-hours interval (FR-15), **the alert model, the alert list and the default-alert sheet (FR-6)**, a11y, **both benches**, theme, the editor and its docked picker plane, the wheels, the 44dp hit test, the FR-12 parse **and taking it back**, **the `Notice` in both configurations (NFR-9)**, **the alert list's `None` row**, **a column header that opens its day**, **what the editor forgets between events**, **an alert that is an alarm (#49)**, **the sign-in sheet's two peer routes and its three strip states (FR-1)**, search, and **an event's own colour and tags — the palette with its calendar zero, the tags plane, tags in rows and every label, and found by search (FR-13)**, and **what a clash reads as, named with its time and collapsed to a count past the first (FR-2)**. **Plus the provider-win notice (28, #165/#210)**: the `sync_conflict` read against a real SQLite — a Postgres-spelled `timestamptz` compared as an instant and never sorted as text, a conflict whose event has not replicated left out, an unreadable timestamp dropped; the watermark that decides what counts as seen, including a baseline taken from the clock so a fresh sign-in does not open on months of conflicts another phone already read; and the strip itself — named when it is one and counted when it is several, stated rather than alarmed, dismissed rather than retried, and waiting behind a write that did not land.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `apps/mobile`           | 578   | The calendar screen: which view opens, the six-view switcher, paging by day/3 days/week/month/year, the edit loop, month → day, year → month, the search loop over the shell's one store, every FR-15 control, **what reaches the notification system and when (FR-6)**, **a write that failed and the retry that lands it (NFR-9)**, **which channel an alarm is posted to (#49)**, and **what survives a relaunch — the calendar, its alerts, the appearance choice and the settings**. **Plus the sync mapping (19)**: the row↔event crossing, including a zoneless timestamp read as UTC rather than device-local — the SSD §6.4 bug that is invisible from a machine in UTC. **Plus the account's own zone (3, #88)**: the board reading in `home_tz` rather than the phone's, the phone's kept where there is no profile to read one from, and a zone `Intl` cannot parse falling back instead of taking the calendar down. **Plus the synced store and its connection (35, #69)**: the device's SQL run against a real SQLite rather than a fake — a left join that keeps an event whose calendar has not replicated, an update that leaves a replicated `rrule` and `etag` alone, reminders on the row and uploaded as a real array, what `event_local` held moved onto the row once, an all-day row's dates read in its own `tz` and a new one saved `free` (ADR-008), the sign-in handover, including that it moves what is in storage and **never the fixture calendar**, and the replication lifecycle — connecting with the session's own token and no other, staying local when no instance is configured, closing on unmount but clearing on sign-out, and a server-refused write stated rather than lost. **Plus the emailed code (8, #80)**: `verifyOtp` signing in where a scanned link cannot, the server's own words on an expired code, the spaces a grouped code field invites being stripped — from a real **8**-digit code, because this project's OTP length is not the documented six — and the screen's own wiring: the code redeemed against the address it was sent to and as `type: 'email'`, the sheet closing once there is a session, staying open with the refusal when there is not, and a spent code cleared when another link goes out. **Plus where a sign-in lands (4, #92)**: the callback route putting the reader back on the board once the code is spent and after a refusal too, and the web target's sign-in popup leaving the one-time code to the window that opened it rather than spending it where nobody is watching. **Plus the auth session (41)**: a session too large for one SecureStore value round-tripping through the chunked store and reading back as _signed out_ rather than as a broken session when a write is interrupted, both callback shapes a dev client and a store build produce, the magic-link and Google routes end to end against a fake project, the one-time code spent once, the first-sign-in `app_user` row carrying the device's zone, the bearer token on `/v1/me`, and the account row in all three of its readings. |
| `services/solver`       | 39    | Contract parity with TS, `/validate` conflict codes, placement rules, job lifecycle, the `[P4 prep]` benchmark fixtures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packages/db`           | 117   | Migration hygiene (additive-only, `timestamptz`-only), RLS coverage, seed integrity. **The migration-tracking runner (#75)**: drift computation, transactional apply (rollback and stop on the first failure, nothing recorded for it or anything after), idempotent re-apply, backfill never sends a migration's SQL — against an in-memory `MigrationClient` double, not a live Postgres. **0006's `uid`/`colour`/`tags` (5, #189, merged)**: the hex check, the null-or-empty-tag rejection. **Plus #157 (27, [PR #206](https://github.com/tux1235/kairos/pull/206), merged)**: `token-crypto.ts`'s AES-256-GCM round-trip/tamper/wrong-key rejection, both `ConnectionStore` implementations (RLS scoping, the service role's cross-user view, encrypted-at-rest tokens), 0007's migration-hygiene assertions. **Plus #209–#212 (17, 2026-09-21, assistant session)**: `0008`/`0009` migration-hygiene assertions, keying a second Google account by `account_email` (in-memory and Supabase-backed, RLS-scoped through `event` → `calendar`), `updateConnectionTokens`/`clearConnectionTokens` leaving identity untouched, `recordProviderWon`/`listSyncConflicts`, `deleteConnectionCalendars` scoped to the right connection. **Plus #233 (1, 2026-09-22)**: reconnecting a pre-`0008` connection (`account_email` still `null`) backfills the existing row rather than duplicating it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `services/api`          | 71    | Routes, range validation, degraded health (solver and Supabase), 502 when the solver is down, **`GET`/`POST` calendar ICS export and import — including the round-trip through both against a live app instance**. **`/health` probes a real table, not the PostgREST root (#81)** — a fake-PostgREST regression test pins the fix. **`alerts`/`alarm` on `POST`/`PATCH /v1/events` (6, #159's REST half, merged)**. **Plus #157 (13, [PR #206](https://github.com/tux1235/kairos/pull/206), not yet merged)**: the OAuth connect flow against the dev store (start → callback → list, a replayed `state` rejected), disconnect, the manual sync endpoint's 404s, `sync-loop.ts`'s sweep (refreshes a near-expired token, one connection's failure doesn't stop the next). **Plus #215 (1, 2026-09-18)**: a connect flow whose calendar already has one event on Google makes exactly 3 fetch calls (token exchange, calendarList, the initial pull) — no 4th patch call — reproducing the device-pass bug where the first sync patched a just-pulled event straight back. **Plus #209–#212 (10, 2026-09-21, assistant session)**: a failed sweep/manual sync sets `reauth_required`/`error`, a successful one clears it back to `active`; connecting two Google accounts creates two rows; `redirect_to` rejected outside the allowlist, a connect (success or failure) `302`s there instead of answering JSON when one was given; disconnect calls Google's revoke endpoint with the right token. **Plus #235 (1, 2026-09-22)**: a manual "Sync now" rediscovers calendars, mirroring one made in Google after connect — 3 fetch calls (calendarList.list, then one `events.list` pull per mirrored calendar), and the connection's reported `calendars` count reflects the newly discovered one too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `services/integrations` | 92    | ICS export (FR-10): one `StoredEvent` → one `VEVENT`, `TZID`-local time, RFC 5545 line folding/escaping. **ICS import**: the reverse — zoned/bare-UTC/floating/all-day `DTSTART`/`DTEND`, `RRULE` passthrough validated via `packages/core`, one bad `VEVENT` skipped with a reason rather than failing the file; **now keeps the parsed `uid` instead of discarding it (ADR-009 decision 2)**. Round-trips against the encoder. **VALARM export/import (9, #159's alerts half, merged)**. **Plus #157 (35, [PR #206](https://github.com/tux1235/kairos/pull/206), not yet merged)**: `google-client.ts` against a mocked `fetch` (pagination, `410`→`SyncTokenExpiredError`, `412`→`PreconditionFailedError`, no-`refresh_token` rejection), `google-sync.ts`'s ADR-008 mapping (all-day in the calendar's own zone, RRULE passthrough, transparency↔busy_status) and `pullCalendar`/`pushCalendar` (full/incremental sync, `groupByUid` adoption of an ICS-imported row, cancelled→delete, a `412` pulling the provider's copy fresh). **Plus #215 (4, 2026-09-18)**: `isReadOnlyForApps`, a pull collecting a `fromGmail`/`birthday` id, a push skipping one without a network call, one refused event logged/counted while the rest still push. **Plus the `ics-export.ts` uid fix (2, 2026-09-18)**: exports a stored `uid` verbatim, falls back to deriving one only when there is none. **Plus #160's groundwork (10, 2026-09-18, unwired — see Platform's next-issues list)**: `ics-feed.ts`'s `fetchIcsFeed` (200/304/error/network-failure/`webcal://` cases) and `diffIcsFeed` (new/update/delete by `uid`, a `uid`-less `VEVENT` always new, a skipped `VEVENT` passed through). **Plus #210/#212 (4, 2026-09-21, assistant session)**: `pushCalendar`'s `onProviderWon` callback fires with the local event id on a 412 and omitting it doesn't throw; `revokeGoogleToken` posts to Google's revoke endpoint and treats a 400 (already invalid) as success.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packages/contracts`    | 24    | Schema compiles, fixtures validate, OpenAPI parses, `operationId`s unique, ADR-008's event fields and `EventOverride` (#172), ADR-010's `colour`/`tags` on `Event`/`EventInput`/`EventPatch` and their absence from `EventOverride` (#188, [PR #194](https://github.com/tux1235/kairos/pull/194)). **Plus the Google connection surface (3, #157, [PR #204](https://github.com/tux1235/kairos/pull/204), not yet merged)**: the five `/v1/connections*` paths exist, `AccountConnection` never carries `tokens`/`sync_token`, `uid` stays off `Event`. **#211/#212's `account_email` and `redirect_to` additions (2026-09-21) are additive and covered by the existing schema-compile test — no new case needed, count unchanged at 24.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**The web bundle is a CI step.** `pnpm test` never bundles, so a Metro-level break would go green
without it. CI also runs the OpenAPI breaking-change diff on any `openapi.yaml` change.

**Environment gotchas that read as a broken `main` and are not:**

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

- **A provider win is never recorded, so the NFR-9 notice cannot fire (#253).** Found on hardware
  2026-09-22. `syncOneConnection` pulls before it pushes, and `recordProviderWon` is wired only
  into `pushCalendar`'s 412 handler — so the pull overwrites the locally-changed row before the
  only code that would report the win ever runs. Demonstrated end to end: an event renamed in
  Kairos and in Google came back as Google's version with `select * from sync_conflict` empty and
  nothing on screen. The client half (`conflict-store.ts`, the watermark, the strip, 28 tests) is
  correct and simply never given a row. **This is the one thing keeping #165 open**, and it is not
  ADR-012 decision 4's deferred "superseded pending change" — that is a different case.
- **The client throws away the server's error `detail` (#251).** #234 put the real cause in
  `detail` specifically so it could be shown; `send()` in `apps/mobile/src/connections.ts` returns
  `response.ok` and drops the body, so every failure reads "Try again in a moment." Seen on the
  device: `Sync now` failed twice against a healthy server because the stored tokens could not be
  used, and retrying could never have fixed it — reconnecting did, immediately. **This answers the
  question the last pass left open** ("whether the client shows that `detail` anywhere is Dev A's").
  It does not.
- **An event's colour can go stale after a calendar move (#252).** The board kept the old
  calendar's colour until a relaunch, while storage and the editor were both correct throughout.
  Intermittent — once in four attempts, on the event's first move after creation — which points at
  `save`'s optimistic write racing the `refresh()` the subscription starts, the same function #244
  has just been through.
- **Two same-named calendars are indistinguishable (#250), and a new event's calendar is unnamed
  (#248).** Both from #236's pass. The first is a normal two-account case — one account's primary
  calendar shared into the other account shows up twice with one name and identical accessible
  names — and is the defect class #211/#237 fixed one screen over.
- **`packages/db`'s in-memory event store test asserts `updated_at` does not change (#220).**
  `test/in-memory-event-store.test.ts:69` compares the updated event to `{ ...created.value,
title: 'Renamed' }`, and `created.value` carries `updated_at` while `updateEvent` stamps a fresh
  one — so it passes only while both land in the same millisecond. It red PR #245's CI, a
  client-stream PR touching no file in `packages/db`, and went green on a re-run of the same
  commit. **It will red any stream's PR at random.** `packages/db` is Dev B's (CLAUDE.md §1), so it
  was opened rather than fixed across the seam. **#246 was filed for this before #220 was spotted and is closed as its duplicate.** **A red CI run is worth checking against this
  before hunting the PR's own diff.**

- **`packages/db`'s REST-facing `EventStore` still has no `colour`/`tags` (#164's other half).**
  `EventInput`/`StoredEvent`, `services/api`'s validation and the Supabase column lists never
  picked up `0006`'s `colour`/`tags` columns — the same class of gap #197 already fixed once for
  `alerts`/`alarm`, and #157 (2026-09-18) just fixed again for `uid`. Noticed while adding `uid`;
  left alone rather than silently widening #157's own PR, since colour/tags belongs to #164, not
  #157. Worth doing before #164's synced-store work starts, so nobody hits the same gap a third
  time.

- **#157 (Google Calendar two-way sync) is series-masters-only; its three PRs are merged
  ([PR #203](https://github.com/tux1235/kairos/pull/203) migration, [PR #204](https://github.com/tux1235/kairos/pull/204)
  contract, [PR #206](https://github.com/tux1235/kairos/pull/206) wiring), each carrying its own
  debt:**
  - Single-occurrence exceptions (`recurringEventId`) are counted and left alone — split to
    **#205**, blocked on `packages/db` having no `event_exception` store/REST path at all.
  - `google-client.ts`'s HTTP shapes were first run live on 2026-09-18: OAuth, `calendarList`
    and `events.list` work; `events.patch` failed in practice — **#215, fixed in code the same
    day** (`google-sync.ts`'s `pushCalendar`/`pullCalendar`; see the Platform next-issues list for
    the fix and its one stated remaining gap: `eventType` isn't persisted, so a read-only event's
    skip only holds within the sync cycle that saw it). Verified live 2026-09-19.
  - Token encryption (`token-crypto.ts`, AES-256-GCM keyed by `KAIROS_TOKEN_ENCRYPTION_KEY`) is a
    stated stand-in for SSD §12.2's "managed KMS key" — no KMS exists in `infra/` yet.
  - The automatic sync loop (`sync-loop.ts`) is a plain `setInterval` inside `services/api`'s own
    process under the Supabase service-role key — single-process, no distributed lock, a stand-in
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
  colour name not looking pressable, which is now a button. Still unchecked: iOS (#163), and
  #164's first criterion across two devices (a colour changed on one appears on the other).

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

## The device pass — Dev A's P2 checklist (closed: P2 exit met 2026-09-16)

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

**Met 2026-09-16 (owner):** the pass is clean after run 6, and the dogfood week ran on both builds.
All three developers signed off starting P3.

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
