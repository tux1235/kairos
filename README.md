# Kairos

**A cross-platform calendar that can also solve schedules.** It aims to be as fast and pleasant as
a modern personal calendar for everyday use. Its engine also turns many people's availability
into one workable group schedule: exam weeks, rotas, tournaments, rehearsals, lesson timetables.

iOS, Android and web from one React Native codebase, with a TypeScript API and a Python
constraint solver behind it.

> **Status: development paused (2026-12-12).** Six of eight planned phases shipped; the seventh
> (purchases and polish) was partway done. Nothing is hosted any more: the demo below shows it
> running on a phone, and the last Android build is attached to the
> [`v0.6-paused` release](../../releases/tag/v0.6-paused). The spec, the decisions and the state
> at the pause are all in the repo, so the work can be picked up again.

**[Watch the demo (video, 7 MB)](docs/wrap-up/media/demo.mp4)**

| Week                                            | Month                                             | Group scheduling                                         | Tasks                                        |
| ----------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------- |
| ![Week view](docs/wrap-up/media/week-dark.jpeg) | ![Month view](docs/wrap-up/media/month-dark.jpeg) | ![A schedule job](docs/wrap-up/media/schedule-dark.jpeg) | ![Tasks](docs/wrap-up/media/tasks-dark.jpeg) |

## What it does

- **A full calendar:** day, 3-day, week, month, agenda and year views; recurring events (RFC 5545) that stay
  correct across time zones and DST; reminders; search; tasks; colours and tags; import and
  export as `.ics`; home-screen widgets; natural-language entry ("lunch with Ana Friday 1pm").
- **Works offline:** every change is local first and syncs when the network returns.
- **Two-way Google and Microsoft calendar sync**, without duplicating or losing events.
- **Group scheduling:** send people an availability link, collect their answers, and the solver
  returns up to three ranked schedules that satisfy every hard rule and optimise the soft ones.
- **Coordination:** publish a schedule as a feed anyone can subscribe to, overlay other people's
  calendars, share free/busy, and find true free time across all of it.

## How it is built

```mermaid
flowchart LR
  app["apps/mobile<br/>Expo: iOS, Android, web"] -- "REST (OpenAPI)" --> api["services/api<br/>Fastify, TypeScript"]
  app -- "offline sync" --> ps["PowerSync"]
  ps --> db[("Supabase<br/>Postgres + auth")]
  api --> db
  api -- "JSON contract" --> solver["services/solver<br/>Python, OR-Tools CP-SAT"]
  api --> ext["Google / Microsoft<br/>calendars"]
  core["packages/core<br/>recurrence, time zones,<br/>availability"] -.-> app
  core -.-> api
```

| Layer      | Technology                                                               |
| ---------- | ------------------------------------------------------------------------ |
| Client     | React Native, Expo (Router, EAS), react-native-web, TypeScript           |
| Sync       | PowerSync (offline-first replication of Postgres)                        |
| API        | Node, Fastify, generated from an OpenAPI contract                        |
| Data       | Supabase: Postgres with row-level security, auth                         |
| Scheduling | Python, FastAPI, Google OR-Tools CP-SAT                                  |
| Domain     | `packages/core`: pure TypeScript, zero I/O                               |
| Hosting    | Railway (API, solver, web); Resend for email; Expo and Firebase for push |
| Quality    | Vitest, pytest, golden-file suites, GitHub Actions, Conventional Commits |

**Engineering highlights:**

- **Time is the hard part, so it is isolated.** Every time is a UTC instant plus an IANA zone id,
  never a naive local time. `packages/core` holds recurrence, DST and availability maths with
  90%+ coverage and 443 golden cases (201 recurrence, 227 natural-language phrases, 15 time-zone).
- **The solver models a real timetable.** Five hard constraint types (no double-booking,
  resource capacity, session windows, minimum gaps, opening hours) and five soft ones
  (compactness, preferred times, daily load, fairness, span). It finds a first feasible schedule
  for 200 participants in under 10 s, and explains what it couldn't satisfy.
- **Contracts first.** The OpenAPI spec and the solver's JSON schema were written before either
  side and frozen within a phase, so three people could build against mocks in parallel.
- **Written down.** A software specification (`docs/SSD.md`), 36 architecture decision records
  (`docs/adr/`), and a living state file (`PROJECT.md`). 589 commits and 253 closed issues across
  six phases.

## Running it locally

Requires **Node 22+**, **pnpm 10+** and **Python 3.11+**.

```bash
pnpm install          # workspace dependencies
pnpm solver:setup     # Python virtualenv for services/solver (one-off)
pnpm dev              # API + solver, with seeded data
```

Then:

```bash
curl http://127.0.0.1:3001/health
curl 'http://127.0.0.1:3001/v1/events?from=2026-09-01T00:00:00Z&to=2026-09-30T00:00:00Z'
curl -X POST http://127.0.0.1:8000/validate \
  -H 'content-type: application/json' \
  -d @packages/contracts/fixtures/solve-request.valid.json
```

The app runs as a local-only calendar with no configuration; `apps/mobile/.env.example` lists
what connects it to a backend. Hosting is described in `infra/README.md`.

```bash
pnpm verify                              # format, lint, typecheck, test: what CI runs
pnpm --filter @kairos/core test          # time-zone/DST golden files, 90% coverage gate
pnpm --filter @kairos/solver test        # solver contract and placement rules
```

## Layout

| Path                    | Owner | Contains                                   |
| ----------------------- | ----- | ------------------------------------------ |
| `apps/mobile`           | Dev A | Expo app (iOS, Android, web)               |
| `packages/ui`           | Dev A | Design system                              |
| `services/api`          | Dev B | Fastify API, generated from `openapi.yaml` |
| `services/integrations` | Dev B | Google and Microsoft calendar sync         |
| `packages/db`           | Dev B | Schema and migrations                      |
| `infra`                 | Dev B | Environments, local Postgres, PowerSync    |
| `services/solver`       | Dev C | Python + OR-Tools                          |
| `packages/core`         | Dev C | Pure domain logic, zero I/O                |
| `packages/contracts`    | all   | OpenAPI + solver schema                    |

## Continuing the work

Start with [`PROJECT.md`](PROJECT.md): where each part stood at the pause, and what to pick up
first. Then the spec ([`docs/SSD.md`](docs/SSD.md)) and the working agreement
([`CLAUDE.md`](CLAUDE.md)). Open issues are labelled `status:paused`.

## Team

Built by three developers, split by architectural seam rather than by feature (SSD §7):

- **Matija Tusek** ([@tux1235](https://github.com/tux1235)): client, design system, hosting.
- **Marko Majstorovic** ([@marko-majstorovic](https://github.com/marko-majstorovic)): API,
  database, calendar sync, auth.
- **Patrik Erceg** ([@ercegbojega](https://github.com/ercegbojega)): scheduling engine and
  domain core.

## License

[MIT](LICENSE).
