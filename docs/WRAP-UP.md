# Wrapping up Kairos

Development stopped in December 2026. This is the runbook for pausing the project so it can be
picked up again later, and shown on a CV in the meantime. It was prepared ahead of the decision
(#846), so **nothing here has been run yet**: nothing is shut down, published or deleted.

**How to use it.** When the team decides to go ahead, open a session with an assistant and say
_"run docs/WRAP-UP.md"_. It does every step marked **[assistant]**. The steps marked with a dev
need that person's own login, and they are kept to the minimum.

**Already done (2026-12-10, #846):**

- **Secret scan of the git history: clean.** Every commit on every branch was searched for
  Supabase, Stripe, Resend, Google OAuth, GitHub, Expo and Slack keys, webhook secrets, JWTs,
  private keys, database URLs with passwords, and committed `.env`, `.p8`, `.p12`, `.jks` or
  key files. The only hits are expected: the local Docker Postgres password
  (`kairos:kairos@localhost`) and the Firebase Android API key in
  `apps/mobile/google-services.json`, which Firebase treats as public. **Making the repo public
  does not need any secret rotated.** Re-run it with gitleaks before going public (step 9).
- **The visitor README and an MIT license are drafted** in `docs/wrap-up/`, ready to move to the
  root.
- **`services/solver/README.md` is written** (Dev C to read it over).
- **The Railway variable names are already recorded** in `infra/README.md`, so deleting the
  services loses nothing that can't be set up again.

---

## 1. Decide one thing first: keep a demo online, or shut it down

All three agree before anything below runs.

|                    | **Keep a demo online**                                               | **Shut down** (recommended)                               |
| ------------------ | -------------------------------------------------------------------- | --------------------------------------------------------- |
| CV link            | `app.justkairos.com`, plus GitHub                                    | GitHub and the demo video                                 |
| Monthly cost       | Railway Hobby + usage, the domain, Workspace mail                    | Nothing (the domain until it expires)                     |
| Supabase           | Back to Free. It pauses a project nobody uses; restore it on demand. | Export, then pause or delete                              |
| Upkeep             | Google sign-in tokens expire every 7 days (OAuth stays in Testing)   | None                                                      |
| Secrets to revoke  | None                                                                 | All of them (step 7), since nothing should use them again |
| Restart cost later | Nothing                                                              | About a day: `infra/README.md` lists every setting        |

A recruiter rarely signs up to a calendar app. **The demo video plus a readable repo does the
work, so shut down** unless someone wants the live link.

---

## 2. The steps

### Before anything is switched off

1. **[Dev A] Record the demo** while everything still works: a 1–2 minute screen recording on a
   phone (create an event, a recurring one across DST, the Schedule tab solving a group's
   week, a published feed in Google Calendar), plus 4–6 screenshots in light and dark.
   Save them in `docs/wrap-up/media/` (keep each file under 10 MB; put a longer video on YouTube
   as unlisted and link it).
2. **[assistant] Close out open work.**
   - **#763** (task notes, Dev A's, from October): rebase it, and merge it if CI passes;
     otherwise close it with a comment pointing at its issue.
   - **#835** (#723's close-out, Dev C's): merge it.
   - **Label every open issue `status:paused`:**
     ```sh
     gh label create status:paused --color BFBFBF --description "Development paused, December 2026 (docs/WRAP-UP.md)"
     gh issue list --state open --limit 500 --json number -q '.[].number' |
       xargs -I{} gh issue edit {} --add-label status:paused
     ```
3. **[assistant] Check that `main` is green:** `pnpm verify` and `pnpm --filter @kairos/solver test`
   locally, and the last `CI` run on `main`. A known-red suite goes into `PROJECT.md` as debt, not
   fixed now.

### The final state (one PR)

4. **[assistant] Rewrite `PROJECT.md`'s top section into the paused state**, replacing
   "Current phase" with:
   - **Paused, <date>.** P0–P5 closed, P6 partway: entitlements, tier limits and the paywall
     built; store purchases (#713, #714) not started.
   - **What runs where now:** the choice from section 1, and what was switched off.
   - **To restart:** the three issues to pick up first, each stream's oldest blocker (the iOS
     build needs Dev B's interactive EAS run with the Apple account), and `infra/README.md` for
     hosting.
   - Leave everything below "Where each stream stands" as it is: it is the record for whoever
     comes back.
5. **[assistant] Put the visitor README and license in place:**
   ```sh
   git mv -f docs/wrap-up/README.public.md README.md
   git mv docs/wrap-up/LICENSE LICENSE
   ```
   Then fill in the README's demo section from step 1, and its "Status" line with the date and
   the choice from section 1. The current README's developer content (running, verifying, layout)
   is already carried over in the draft.
6. **[assistant] Commit, PR, squash-merge**, then tag and release:
   ```sh
   git tag -a v0.6-paused -m "Development paused" && git push origin v0.6-paused
   gh release create v0.6-paused --title "Kairos v0.6 (paused)" --notes-file <notes> <apk>
   ```
   The APK is the last preview build (`eas build:list --platform android` from `apps/mobile`;
   at the time of writing `d61ed136`). The notes say what works and link the demo.

### Accounts (only if shutting down)

7. **Each account's holder** does these. The assistant can walk them through each one, but they
   need that person's login.

   | Account                                 | Holder                | Do                                                                                                                                  |
   | --------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
   | **Supabase** (Pro)                      | Dev A (owner)         | Download a backup (Database → Backups) if the data matters. Then downgrade to Free and pause, or delete the project.                |
   | **Railway** (Hobby)                     | Dev A                 | Delete the `api`, `solver` and `web` services, then the project. Cancel Hobby.                                                      |
   | **Google Cloud** (OAuth client)         | Dev A                 | Delete the OAuth client. In Firebase `kairos-a7107`, restrict the Android API key to the app's package, or delete the project.      |
   | **Microsoft Entra** (app registration)  | Dev A                 | Delete its client secret, or the whole registration.                                                                                |
   | **Resend**                              | Dev A                 | Delete the API key and the webhook.                                                                                                 |
   | **Expo / EAS**                          | Dev A                 | Revoke `EXPO_ACCESS_TOKEN`. Leave the project: its builds are the record.                                                           |
   | **Apple Developer** + App Store Connect | **Dev B**             | Remove the TestFlight build from testing. Don't renew the membership. Cancel the Paid Apps agreement if it was signed (#713).       |
   | **Google Play Console**                 | whoever registered it | Unpublish the app, or stop the testing track.                                                                                       |
   | **Stripe / RevenueCat**                 | whoever opened them   | Close the accounts, if they were ever opened (#713, #714).                                                                          |
   | **justkairos.com** (Squarespace)        | Dev A                 | Turn off auto-renew. If it is let go, delete the Resend and Railway DNS records first, and move Workspace mail off it or cancel it. |

   Tell anyone using the app (beta testers, friends) before Supabase goes, so they can export
   their calendars as `.ics` from Settings.

### Going public (needs all three to agree)

8. **[Dev B, Dev C] Read the new README's credits line** and confirm your name and role, and the
   spelling (the draft uses the ASCII names from git).
9. **[assistant] Re-run the secret scan with gitleaks** (Docker Desktop running):
   ```sh
   docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.21.2 git /repo --redact -v
   ```
   Anything real that it finds gets rotated at its source, and the repo is published as a fresh
   single-commit snapshot instead of with its history.
10. **[assistant] Publish and archive:**
    ```sh
    gh repo edit --visibility public --accept-visibility-change-consequences
    gh repo edit --description "Cross-platform calendar with a constraint-solving scheduler (React Native, TypeScript, Python + OR-Tools)" \
      --add-topic react-native --add-topic expo --add-topic typescript --add-topic or-tools --add-topic calendar --add-topic scheduling
    gh repo archive --yes
    ```
    Archiving makes it read-only, stops CI's weekly benchmark run, and shows the project as
    finished. Unarchive it to continue.
11. **[Dev A, Dev B, Dev C] Pin it** on your GitHub profile (Customize your pins).
    Dev B and Dev C can also fork it, so it shows under their own account.

---

## 3. Putting it on a CV

List it under **Projects**, not Experience. Use one line on what it is and 2–3 bullets on what
_you_ built, with the same title and link on all three CVs.

> **Kairos — cross-platform calendar with a constraint-solving scheduler** · 2026 · team of 3 ·
> github.com/tux1235/kairos

- **Dev A (Client):** Built the React Native/Expo app for iOS, Android and web: offline-first
  calendar views, recurrence editing, home-screen widgets, and a design system with light and
  dark themes. Ran production hosting on Railway (API, solver, web) with custom domains.
- **Dev B (Platform):** Designed the Postgres/Supabase schema (28 additive migrations, row-level
  security), the Fastify REST API from an OpenAPI contract, and two-way Google/Microsoft Calendar
  sync with encrypted token storage and cross-provider event identity, so events aren't
  duplicated or lost.
- **Dev C (Scheduling):** Built the scheduling engine in Python with OR-Tools CP-SAT (5 hard and
  5 soft constraint types, ranked alternatives, a first schedule for 200 people in under 10 s),
  and the pure-TypeScript time core: RFC 5545 recurrence and DST maths, 400+ golden test cases,
  90%+ coverage.

**Tips:**

- Edit the bullets to what you personally did. The numbers come from the repo: 589 commits, 253
  issues closed, 36 ADRs, 6 of 8 phases shipped.
- Name the hard problems: time zones and DST, two-way sync without duplicates, constraint
  solving, and a spec written before the code (`docs/SSD.md`).
- Good interview stories: the Railway credential incident (#792, keys rotated within a day),
  the Supabase cost fix (#779, #798, #807: no rewrites of unchanged events, idle polling down
  from 60 requests a minute to 4), and splitting a team by architectural seam with frozen
  contracts (SSD §7).
- On LinkedIn, add it under **Projects** with the same text, and link the demo video.
