# Kairos — Project State

> **This file is the state; `docs/SSD.md` is the plan.** Read it top to bottom at the start of
> every session — it exists so somebody returning after a week, or an assistant with no memory,
> can reconstruct where things stand in two minutes. The session ritual itself lives in
> CLAUDE.md §0 and is not repeated here.
>
> **It records _state_, not history.** Git holds the history. **Do not add a session block on
> top — edit the sections below to say what is true now**, and delete a section the moment it
> stops being true. Everything above `# Reference` stays under ~150 lines (CLAUDE.md §0).
> Last pruned: **2026-10-16**, at P5's close — about 410 lines down to this. The P5 narrative,
> per-issue checks and device-pass results came out; all of it is in git and on the issues.

---

## Current phase

**Development is stopping (2026-12-10).** The wrap-up is prepared, not run (#846):
**`docs/WRAP-UP.md`** is the runbook (what an assistant runs, what each dev does with their own
login, keep online or shut down, the CV text). The visitor README and an MIT license wait in
`docs/wrap-up/`. Nothing is shut down or published until all three decide. The git history's
secret scan was clean on 2026-12-10.

**The Railway incident (#792), 2026-10-22.** Railway reported a third party may have read
customer environment variables (status.railway.com, QH8L8B3E). Supabase's legacy keys are
disabled, and new `sb_publishable_`/`sb_secret_` keys and a new `KAIROS_TOKEN_ENCRYPTION_KEY`
(stored tokens re-encrypted) **are live since 2026-10-23**: `/health` reports `database: ok`,
and `web` was rebuilt on the publishable key (a plain redeploy kept the old one built in).
**Installed builds (21–24) can't reach Supabase** until #788's builds. Google is verified (a
reconnect from the web app stayed `active`), and the old Google, Microsoft, Resend and Expo
values are revoked (the owner, 2026-10-23). The invitation email passed on iOS build 30
(2026-10-29: delivered, both Resend webhooks signed and answered `204`). Left on #792: the log
review (not yet confirmed).

**P6 — Monetisation & polish** (SSD §10), **opened 2026-10-16** when P5 closed. **Exit:** a
purchase completes on iOS, Android and web, entitlements are honoured across devices, and a full
accessibility audit passes. **P6 is filed** (2026-10-16): #711–#725, with #609 (onboarding).
**#711 is merged** (ADR-034): `subscription` (`0027`, **applied live 2026-10-20**) and
`GET /v1/me/entitlements`, read by the tier limits (#712), both stores (#713, #714), the paywall
(#717) and the priority queue (#724). **#712's limits are on live** (`KAIROS_PLAN_LIMITS=on`,
2026-10-20): every account without a `subscription` row is Free, the owner's included.
**The store setup starts now**, since agreements take days (#713): Apple's Paid Apps agreement
with banking and tax (Dev B's, who alone holds the Apple account), a Play merchant account, a
RevenueCat project and a Stripe account.

**P5 closed 2026-10-16** (the owner): both halves of its exit were met. **A link answered:**
#468's timed test, three people new to the page on the mid-range Android, 41, 20 and 30 s, each
answer matching its card. **A feed subscribed:** #365, 2026-10-05, published, subscribed in Google
Calendar, republished, moved by Google without duplicates, withdrawn to 404. **Carried into P6:**
#507 (the redesign, ADR-024; it closes once #693, #694, #697 and #699–#702 are seen on the next
builds), #549 and #594.

**P4 closed 2026-10-03** (ADR-020). **P3 closed 2026-09-28** (ADR-016). **A
duplicate or lost event found in use comes ahead of phase work** in its stream (ADR-009 first).

**Migrations.** Everything through **`0028` is applied live** (`0028_funnel` 2026-10-31, by the owner). A stream change that
reads a new column goes **after** its migration. Without corepack: from `packages/db`, `npx tsc -p
tsconfig.build.json`, then `node dist/migrate-cli.js status|apply` with `DATABASE_URL` set.
**Contracts:** `solver.schema.json` is at `1.3.0`. The solver reads it from `packages/contracts`
at run time, so **a deploy must carry both**; the version is pinned on every job as
`solver_version`.

**Hosting (Railway, Dev A's since ADR-017).** The API is **`https://api.justkairos.com`** (one
always-on instance with the sync loop, the job worker and the notification sweep; `/health`
reports `database` and `solver`). The solver is its own private service (#367). The `web` service
is **`https://app.justkairos.com`**: the link pages, `/unsubscribe/{token}` and the signed-in web
app. Its `EXPO_PUBLIC_*` are read at build time, so a change needs a redeploy. The old
`*.up.railway.app` addresses stay attached for builds 21–22 and links already sent. On the API:
`KAIROS_WEB_ORIGINS` is `http://localhost:8082` and both `web` origins, `KAIROS_LINK_BASE_URL`
the `web` domain, `KAIROS_API_BASE_URL` and the Google and Microsoft redirect URIs the API
domain, and `KAIROS_PLAN_LIMITS` is `on` (#712). Settings live in the dashboard, not `railway.json` (`infra/README.md`). A variable edit
waits for **Deploy**. **If a merge doesn't show up live, check the Deployments tab first**
(automatic deploys have stuck). The laptop API and ngrok are retired. **Railway is on the Hobby
plan** (the owner, 2026-10-19): the solver's container reports 8 CPUs (`cgroup_cpus`, #723). Email is Resend on `justkairos.com` (ADR-030, verified); Android pushes go through
Firebase `kairos-a7107`; **iOS pushes need EAS's APNs key** (`eas credentials`).

**Supabase is on Pro** (the owner, 2026-10-20), after Free's quotas were passed (egress 6.3 of
5 GB, log ingestion 7.9 of 1 GB); `/health` reported `database: ok` after the upgrade. **The
main cause, #779, is fixed and verified live (closed 2026-10-23):** a feed refresh no longer
rewrites unchanged events (no `PATCH /rest/v1/event` in an hour of gateway logs; "SFZG -
Raspored"'s `max(updated_at)` holds), and #795 lets a 508-event feed finish its refresh. **#798
is verified live (closed 2026-10-29):** a sweep that pulls nothing and has nothing to push writes no
`sync_token` or `pushed_at` (each was a `calendar` write PowerSync replicated, about 11,500 a day
for the owner's two Google calendars), and a quiet Google pull reads no events. **The job worker's idle polling was about 80% of gateway requests** (3,580 `schedule_job`
`GET`s and `PATCH`es in an hour, 2026-10-27; `PATCH /rest/v1/calendar` was 15). **#807 is live and
closed:** a submit wakes the worker, and its timer is 30 s; idle fell from 60 a minute to 4 (made by Dev A at the owner's request, in Dev B's `services/api`).

**Google OAuth stays in Testing** (publishing needs a privacy policy and terms; #620 is P7's):
refresh tokens expire after 7 days. When Settings offers **Reconnect**, use it. Never
disconnect, which deletes the mirrored calendars. `KAIROS_OAUTH_REDIRECT_ALLOWLIST` is
`kairos://,exp://,https://app.justkairos.com/`: unset means only the first two, which refuses
the web app's connect with "The server doesn't recognise it". Supabase's redirect URLs list `app.justkairos.com/availability/*` and, since 2026-10-31, the
web app's `auth/callback` (#594, the owner).

**Builds.** iOS **build 24** (EAS `1d5abdd7`, TestFlight) and Android preview APK **`f3971c72`**
(a release build talking to `api.justkairos.com`), both at `28d739d` (2026-10-14). **Device pass 4
ran on them** (2026-10-15; results on #507). **Device pass 5 ran on iOS build 30** (2026-10-29,
iPhone only; results on #507, #712, #722, #788, #792): 28 of 32 passed, findings #815, #816, #817
and #700 (reopened). **Device pass 6 ran on Android APK `9eee6389`** (at `513b415`, Samsung
S24, 2026-10-30): 26 of 36 passed, findings #824–#831; the widget, share-sheet capture and the
New event shortcut were seen there first. **Device pass 7 ran on Android APK `b9a39c3b`** (at
`f9871c6`; S24 and the web, 2026-10-31; results on #788): 13 of 17
passed, 2 skipped, 1 unmarked, #827 reopened. **The current Android build is preview APK
`d61ed136`** (at `d78ae00`, 2026-11-01, carrying #827 and #829), not yet seen on a phone. **Still unseen on a phone:** #719 (the Live Activity), plus the iOS widget and share
extension, which wait on the extensions. Builds before #548 crash on `main`. Always confirm the
current builds with `eas build:list` from `apps/mobile`. `ITSAppUsesNonExemptEncryption: false`
skips TestFlight's compliance step. P6's native work (RevenueCat's SDK, widgets, the Live
Activity, intents, the share extension) all needs new builds: batch them. **#718's widgets are
the first:** the next iOS build adds the `ExpoWidgetsTarget` extension
(`app.kairos.client.ExpoWidgetsTarget`, App Group `group.app.kairos.client`). **#788's builds,
on the publishable key in both EAS environments:** Android passed on `9eee6389` (device pass 6).
**iOS's full build waits on Dev B's interactive run** (only Dev B holds
the Apple account; the run planned for 2026-10-19 never happened): non-interactive fails for want of the extensions' profiles
(`app.kairos.client.ExpoWidgetsTarget` from #718, `app.kairos.client.expo-sharing-extension` from
#721, both in App Group `group.app.kairos.client`). From `apps/mobile`, in a real terminal:
`npx eas-cli@latest build --platform ios --profile production --auto-submit`, with the Apple
login and team id. After that one run, iOS builds go non-interactive again. **Dev B can't pass
Apple's 2FA (2026-10-27), so meanwhile iOS build 30** (EAS `ee6aaa25`, auto-submitted) is made
from branch `mt/p6-788-ios-no-extensions` (`8c41192`, rebased on `0309ccb`, never to merge): `main` without the widget
extension (#718, #719) or the share extension (#721), so no App Group and no new profiles, plus
a guarded share read. It is for everything else in the device pass; the widgets, the Live
Activity and share-sheet capture still wait on the interactive run. Build 29, before #806, alerts
"Expo Head: Add the handoff origin…" on every render: skip it.

---

## Where each stream stands

| Stream     | Dev | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client     | A   | **P2–P5 done.** P5: tasks and task groups (FR-14), the link page (D-2, #468), the Schedule tab's five steps with answers, optional people and preferred times (#469, #489, #383), publishing and the Published list (#365, #542), overlays (#470, #655), free time and the radar with background notifications (#471, #548), replies (#583), group emails (#580), pushes (#581), and the Overprint / Black Stock redesign (#507, ADR-024; `DESIGN.md`). Every look went through Impeccable. |
| Platform   | B   | **P2–P5 done.** P5: tasks (`0015`, `0020`), feeds (#456), links and shared free/busy (#457, #458), draft jobs (#469), avoid-times (#571), invitation email (#459), telling subscribers (#460), replies (#486), overlays (`0026`). All live.                                                                                                                                                                                                                                                 |
| Scheduling | C   | **P2–P5 done.** P5: availability aggregation (#462), true free time (#464), task suggestions (#465), the radar's detectors and diff (#466), `max_attendance` on contract `1.3.0` (#463). Solver `0.7.0`; its wall-clock tests run in CI's weekly `benchmark` job (#639). P6: the sentence parser's 227-phrase golden file (#725).                                                                                                                                                           |

---

## Next 3 issues per stream (ordered — start at the top)

**Client (Dev A)**: every look through Impeccable, `shape` first (CLAUDE.md §5).

0. **#827 is built, not yet seen** (PR on #827): with Kairos closed, the Android widget is now
   redrawn by an alarm at each start, end and midnight of its timeline (`modules/widget-clock`,
   a new native module, so it needs a new APK). Verify on APK `d61ed136`: two short events, Kairos
   swiped away, the widget moves on at each change (`adb shell dumpsys alarm | grep kairos` shows
   the one alarm). **Pass 7 passed the rest of pass 6's fixes:** #824 (the alert, now that Save asks for
   permission), #825 (resize, once the launcher's handler registered), #826 (Dark mode), #830
   (the day wheels scroll into view) and #831 (Android text set at the system scale by hand:
   board, Tasks, Schedule and the editor whole at One UI's largest size; Settings went
   unmarked). **#829 is built, not yet seen:** on Android the wheel's coast now runs out and glides into its row (the owner's choice, through Impeccable); flick the minute wheel hard on APK `d61ed136`. #828 (P8+). Not marked yet: Settings
   at the largest font, the tutorials, the push (#581).
   **#788:** both platforms sign in and sync (iOS build 30, Android `9eee6389`). Left: confirm
   no `eyJ…` key in the EAS dashboard (the CLI hides it) and tell testers on 21–22 to update.
   #792 has only its log review left. #789
   (over-the-air updates, SSD §8.4) and #791 (the incident runbook, SSD §12.2) are P7.
1. **#717, the paywall: its no-build part is built, switched off** (2026-10-19; the owner's
   `shape` decisions are on #717 and in DESIGN.md › Plans and offers). The entitlements are read
   and cached (`src/entitlements*.ts`), Settings › Plans exists, and offers appear at a third
   account, a roster past the limit, the radar and free time. **Nothing locks unless
   `EXPO_PUBLIC_PAYWALL=on`**, and an unknown plan locks nothing. **Left on #717:** buy, restore
   and manage, with #713 (RevenueCat, a build) and #714 (Stripe), both Dev B's. Then switch the
   flag on; the API's `KAIROS_PLAN_LIMITS` already is (#712). #712's refusals
   are `403`s whose `code` is `plan_limit_<limit>`; a refused Google or Outlook connect redirects
   with `?status=failed&code=plan_limit_connected_accounts`. Free's one-job offer can read
   `plan_limit_active_jobs`.
   **#812 is merged:** the link page's share sends its answer's `respondent_token` (#716's
   funnel). `0028` is live, so its manual check can run: answer a test link in a private
   window, share with a new account, and `funnel_weekly()`'s `answers_to_accounts` goes up one
   (skipped on pass 7: it needs an account new to Kairos).
2. **Device pass 5's findings (2026-10-29).** **Merged:** #815 (the editor's time figures capped
   at 1.4× and shrunk to fit; **passed on Android**), #816 (Schedule's action goes under `Back`),
   #817 (a plan-refused connect names the plan) and #700 (the count on the name's baseline). The
   last three **passed on Android** (pass 7), as did #831. None of them is on an iOS build yet.
   #700 alone holds #507 open until an iPhone sees it (#507's other fixes passed on Android
   too). #722 closes once these and #831 pass there.
   Calendar's "type a sentence" tutorial slide can be made now that #720 is merged.
3. **The extensions' sightings, on Dev B's interactive build:** **#718's widgets are built** (2026-10-19; DESIGN.md ›
   The Today widget): seen on Android (#825 and #826 passed, #827 reopened), not yet seen on iOS. **#719's Live Activity is built** (2026-10-21; DESIGN.md
   › The Live Activity), unseen on a phone: the issue's check, an event 20 minutes ahead with
   Kairos open, then a lock to see it count down, read `NOW` at the start and go after the end;
   also the switch on Settings › Notifications. No `app.json` change: the widget extension
   already carries ActivityKit. **#721 is built** (2026-10-21; DESIGN.md ›
   Share-sheet capture): share "Dinner at Pod Gričem Friday 8pm" from Notes and a link from the
   browser, and see each draft before saving (passed on Android). FR-11 is then complete. #720
   (Siri, and Android's shortcut), #765 (the parser's locale) and #782 passed. #594: its Google sign-in works on the web app (pass 7, 2026-10-31); its web sync is P7's (`@powersync/web`, SSD §10); the device pass saw the web app show no synced events, as expected.

**Platform (Dev B)**

0. **#788's iOS build, first** (only Dev B holds the Apple account): the interactive run in
   Builds, above, once Apple's 2FA works; build 30 covers everything but the extensions.
1. **#712 is closed** (2026-10-29): its limits are on live (Free's two accounts, one job solved
   at a time (`queued` or `running`; drafts don't count, since a job can't be deleted) and ten
   people; Personal's 25). Every check passed, the account limit on iOS build 30 in device pass 5.
   **Groups and publishing aren't enforced**
   until the owner answers the open decision below.
2. **#713 RevenueCat and #714 Stripe**, once the owner's accounts exist: each writes
   `subscription` as the service role (ADR-034).
3. **#715, the organisation console** (its pages are Dev A's). **#716, the funnel, is merged**
   (2026-10-29, ADR-036): `0028`'s `funnel_answer` keeps each link answer's hashed token, the
   share joins it to the account (#812, merged, is Dev A's half: the link page sends the token),
   and `select * from funnel_weekly();` reports by week. `0028` is applied live (2026-10-31).
   Left: #716's and #812's manual checks; #716's payment step waits on #714.
   **#724's priority queue is merged** (2026-10-29, no migration): the worker claims a job whose
   creator has `priority_queue` (Organisation, Institution: own or a group's, as
   `my_subscriptions()` reads them) ahead of the rest, and any job queued over 2 minutes goes
   ahead too; otherwise oldest first. The plans are read only when two or more jobs wait, so idle
   costs nothing new. **Known limit:** the wait counts from `created_at`, so a job solved again
   counts as long waited (a `queued_at` column would be a migration). Its manual check (three
   Free jobs, then an Organisation one) needs a `manual` `subscription` row on a test account.

**Scheduling (Dev C)**

1. **#723: the Railway runs are done; review and close it** (2026-10-19, numbers on #723). Both
   schools, 25 and 60 sessions: first feasible 1.0 s at most, optimised 40.3 s, on a container
   that reports 8 CPUs. NFR-4 holds with margin, so `SEARCH_WORKERS` stays. Every job logs its
   first-feasible time (`solve job=… first_feasible_s=…`). #603 and #511 were fixed by #639.
2. **#724, the priority queue, is Dev B's PR** (merged 2026-10-29; see Platform). Dev C: review
   its mixed-tier test (`services/api/test/schedule-jobs.test.ts`) and close #724 once it's seen
   live.
3. **Nothing else is filed for Dev C in P6.** #725 gave `parseEventText` its golden file
   (`test/golden/nl-parser-cases.json`); add cases there when #720 or #721 needs a phrase read.
   FR-12's model fallback is P8+ (#766). #549 is fixed: free time's travel starts each local
   day afresh, while the radar's tight-travel check still crosses midnight.

**Known limits, kept until they're acted on:**

- **The signed-in web app doesn't sync** (`calendar-events.web.ts`, ADR-021). P7 adds it with
  `@powersync/web` (#594, the owner, 2026-10-23).
- **Free time and the radar** count every timed event as busy and no all-day one (`StoredEvent`
  has no `busy_status`); their settings are per device. Working hours too (#704, P8+).
- **Tasks (ADR-022):** moving or shortening a whole series doesn't release the tasks on its
  occurrences. A linked task made offline is refused if its event was deleted meanwhile.
- **The widgets (#718)** keep their last reading past the second midnight until Kairos opens.
  Android's moves on at each start and end by an alarm (#827); on Android 12 and 12L, if the
  owner refuses exact alarms, Android may hold it a few minutes.
- **The Live Activity (#719)** starts only with Kairos open (push-to-start waits on the APNs key).
  Once running, it's moved on by Kairos or the background task, and otherwise holds `NOW` at 0:00
  after its event until one of them runs or iOS's eight-hour cap ends it.
- **Add an event by voice (#720)** is two steps on iOS (the phrase, then Siri's "What's the
  event?") and nothing on Android but a launcher shortcut: App Actions has no create-event
  intent, Assistant left Android phones in September 2026, and AppFunctions is a private preview.
- **A shared link (#721) goes into Notes**, as the editor has no URL field and the app doesn't
  write `event.url` (`sync/event-store.ts`). A URL field would be its own issue.
- **#486's replies go to a whole series only.** iCloud replies and Google counter-proposals are
  written to `participant.reply_error`. COUNTER's accept/decline UI isn't built (#357).
- Not built from #360: `schedule_job.group_id`, editing or removing a member or room, filling a
  job from a group.
- Solver: `/validate` says _Feasible_ when no room seats a session (the job comes back
  `infeasible`). `min_gap_between_sessions` ignores `applies_to`.
- #161: removing every invitee within ~30 s of inviting them is undone. #250: two same-named
  calendars in one Google account look alike. #352 is closed, not fixed: reopen if it recurs.
- Brand marks stay words: mirrored calendars end with `(Google)`, `(Outlook)` or `(Apple)`. A
  `calendar` row has no address; naming its account needs `/v1/connections` (#250).
- Asked of the owner: is a saved job reopening on Sessions rather than When wanted?

**Design notes worth knowing before touching the sync code:**

- A push never writes back what the same sync's pull just wrote (`pulledIds`).
- Graph has no incremental feed for series masters: each Outlook sync lists and diffs by
  `@odata.etag`, and finds cancelled occurrences by expanding the RRULE with `packages/core`
  (90 days back, 400 ahead).
- The server fetches user-chosen URLs only for ICS feeds, behind an SSRF guard; CalDAV is
  iCloud-only for the same reason. CalDAV credentials are `ProviderTokens` (password in
  `accessToken`); the username is `account_email`.

---

## Open decisions needing all three

- **⚠️ Do Free and Personal lose groups and publishing?** §9.2 lists both under Organisation, and
  `PLANS` follows it (ADR-034), but both are open to every user today. #712 enforces the
  limits only; these two wait on the owner.
- **⚠️ Enforce the frozen-surface rule or drop it.** Merges have skipped the all-three check
  (`0002`, #17, #63, #70, #446; `0026`'s was waived by the owner). Branch protection needs a paid
  GitHub plan; the other fix is recording every sign-off on the PR itself.
- **⚠️ Ratify or reverse `.claude/settings.json`** (Dev A alone): it enables the
  `pbakaus/impeccable` plugin, so B and C are prompted to trust its hooks and agents.
- **Which phase takes FR-6's other three clauses** (#42–#44), and who owns them.
- **Whether iOS applies for Apple's critical-alert entitlement.** Until then iOS has no alarm.
- **Reconcile the two working-hours models** (the DB's per-weekday arrays against the device's
  single range) before `working_hours` returns to the `User` schema.
- **Ratify ADR-001, ADR-002 and ADR-004**; ADR-002's amendment (#69) is proposed, not signed.
- **Was SDK 57 chosen, or what the scaffold produced?** Either answer deserves an ADR. Record the
  part-time effort multiplier against the SSD's ~23 weeks; keep the `Intl` layer or adopt
  Temporal / Luxon.

---

## Contract changes since last phase boundary

**P6:** `0027_subscription` and `GET /v1/me/entitlements` with its `Entitlements` schema;
`User.tier` deprecated (#711, ADR-034; all three signed, relayed by Dev B). Additive. #712's
`PlanLimit` `403` and its three `plan_limit_*` codes on the job and connection writes (all three
signed, relayed by Dev B). Additive. #716: `0028_funnel` and `shareFreeBusy`'s optional
`respondent_token` body (ADR-036; all three signed, relayed by Dev B). Additive. #713–#716
and #723 may each touch the frozen surfaces (#723 didn't: its timings are a log line); all three sign each.

P5's were pruned at its close and live in git: migrations `0015`–`0026` (tasks, feeds, links,
shared free/busy, task groups, draft jobs, avoid-times, email, push notifications, replies,
overlays), their `openapi.yaml` surfaces, and `solver.schema.json` `1.3.0` (#463). All additive;
`0026`'s sign-off was waived by the owner (ADR-033).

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

- **A saved schedule job's names live on one device (#469).** The server's request holds keys
  only (SSD §12.2), so the wizard's draft and the coordinator's answer matches are kept in this
  device's storage (`schedule-draft-store.ts`). Another device, or cleared site data, has the
  job but cannot reopen it. Fixing it needs somewhere on the server to keep names, which is a
  contract change. Also: an answer sent before the job's dates changed is shown as `Other dates`
  and not read, and a link's daily hours bound the whole job (core closes unoffered time for
  everyone, #462).

- **#457's rate limit is in one process's memory** (120 requests per address per 10 minutes on
  `/v1/availability/*`, keyed by the last `x-forwarded-for` entry). Fine for one API instance; a
  second needs a shared store. Nothing stops one person answering a link twice (no email, by
  design); the coordinator sees both labels.

- **The plans list's numbers are written twice (#717).** `packages/ui/src/plans/plans.ts`
  describes plans the caller isn't on, which the server doesn't send, so it repeats
  `services/api/src/entitlements.ts`'s `PLANS` in words. Change both together. Free's
  one-active-job limit has no offer yet; #712 refuses it with `plan_limit_active_jobs`.

- **#722's web pass left the 2.4.11 check open (2026-10-16).** The New button can sit over an event the board's own scroll brings into view. #733 keeps it off the masthead's stops only. (Its three screen-reader-only items were dropped with ADR-035.)

- **Overprint loose ends, found writing `DESIGN.md` (2026-10-06, #507).** The New button's
  shadow is the paper's on black stock too (the comp's is deeper). The clash badge and RuleList's
  priority print in pink, outside today and now. The text caret is pink (recorded as a reading of
  "now"). Comments in `Sheet.tsx`, JobProgress, EventTaskList and AvailabilityGrid still use
  Tension's words (cord, rigid member); the styles are right. The year has none of the world's
  richer devices (halftone, overprint).

- **`apps/mobile` tests flake under load: one cause found and fixed (#746, 2026-10-17).** Across
  the last 100 CI runs, every `schedule-screen` failure (10) pressed Make the schedule, and
  `tasks-screen`'s (New group) and `settings-screen`'s (Clear calendar) pressed a button the
  store's read had just enabled: **a click straight after a wait reached the button as it was a
  render ago.** `react-native-web` configures a Pressable in a passive effect; after an update
  from a promise, React's scheduler can yield before running it, and Testing Library's one
  `setTimeout(0)` after `findBy` came due first on a loaded runner. `test/setup.ts` now also
  waits for a low-priority scheduler callback after every wait, and `press-after-wait.test.tsx`
  draws the gap (it failed 5/5 without the fix). **Still open:** `synced-calendar` fails now and
  then in a full run and passes alone; it waits on a SQLite read, not a press. **CI does not
  gate merging** (no branch protection) and a push to `main` runs no CI, so read a PR's checks
  before `gh pr merge`.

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
    stated stand-in for SSD §12.2's "managed KMS key" — no KMS exists in `infra/` yet. One key
    and no rotation path: on 2026-10-22 it was rotated only because the outage stopped all writes
    (#790, P7).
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
  #164's first criterion (a colour changed on one phone appears on the other) passed on the
  2026-10-10 device pass.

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
- **#69's criteria 3 and 4 passed on the 2026-10-10 device pass** (an airplane-mode edit
  synced later, and the same event edited on both phones offline converged to one title). The
  paragraph below is the history of why they were open.
- **#69's sync client had never talked to a PowerSync instance (until the device passes).** `connect()` is now called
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
  storage of its own. Verified through a real browser reload against an opposite phone setting,
  and **on both phones by a force-quit** on the 2026-10-10 device pass.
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
- **~~An open picker buries Ends / Location / Notes~~ — fixed (#30), and witnessed by a finger
  on both phones on the 2026-10-10 device pass**, including Android's system Back with a picker
  open, which leaves the picker and not the sheet. **An open PR belongs in the stream table**:
  #25 sat four days unrecorded against the top item and the work was done twice.
- **The month view's press state** was seen on both phones on the 2026-10-10 device pass.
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
- **Alternative looks before the beta (owner, 2026-10-04):** five Impeccable direction comps
  (Ruled, Overprint, Mosaic, Divider, Native) on Week, Month, the editor and Tasks, previews only,
  in one gallery: https://claude.ai/artifact/7suV7pWd5rdj3sQuxGi8tz (ask Dev A for access). **New
  directions are added to that page, never a new one.** Nothing chosen; Tension stays binding
  until a pick lands with an ADR.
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
- **P4** Schedule Job creation wizard, constraint editor, solution comparison view. (Publishing moved to P5, ADR-018.)
- **P5** Tasks on the calendar surface first (FR-14, ADR-006); account-free availability grid (D-2, mobile-web-first, sub-60s, no login); schedule overlay UI (D-3); the publishing flow (#365, ADR-018).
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
- **P5** The public API behind the link pages (ADR-021), published ICS feeds with versioning (D-3), notification service, invitation emails.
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
- **P4 exit** (met 2026-10-03): the gimnazija fixture solves conflict-free within NFR-4 timing, judged usable by the team acting as coordinator (ADR-020); the real school/club moves to P7.
- Total ≈ 23 focused weeks. Multiply by an honest part-time factor and record it above.

## Definitions of done that never move

- **NFR-1** Cold start → usable month view < 2s on a Pixel 6a; 60fps scroll; >100ms interactions show optimistic UI.
- **NFR-2** Every read/write works offline; writes queue and reconcile on reconnect.
- **NFR-3** RFC 5545 correctness — 200+ golden-file recurrence/DST cases green in CI.
- **NFR-4** 60 events / 200 participants → first feasible < 10s, optimised < 60s, async with progress.
- **NFR-8** Domain logic is pure, platform-independent, 90%+ covered.

## Must never be paywalled (SSD §9.3)

Responding to an availability link · subscribing to a published schedule · data export · basic reliability (no ads, ever). These are the network effect — gating them kills adoption.
