# Kairos

A cross-platform calendar with a constraint-solving scheduling engine.

A personal calendar that can also solve schedules: as fast and pleasant as a modern personal
calendar for daily use, with an engine that turns many individual availability patterns into one
workable group schedule — exam weeks, rotas, tournaments, rehearsals, lesson timetables.

- **The plan** — [`docs/SSD.md`](docs/SSD.md) (spec, architecture, roadmap, definitions of done)
- **The state** — [`PROJECT.md`](PROJECT.md) (read this first, every session)
- **The working agreement** — [`CLAUDE.md`](CLAUDE.md)
- **Decisions** — [`docs/adr/`](docs/adr/)

## Getting started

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

`apps/mobile` and `apps/web` are placeholders in P0 — see
[ADR-003](docs/adr/ADR-003-p0-defers-client-scaffolding.md).

## Verifying

```bash
pnpm verify                              # format, lint, typecheck, test — what CI runs
pnpm --filter @kairos/core test          # time-zone/DST golden files (NFR-3), 90% coverage gate
pnpm --filter @kairos/solver test        # solver contract and placement rules
```

## Layout

| Path                 | Owner | Contains                                          |
| -------------------- | ----- | ------------------------------------------------- |
| `apps/mobile`        | Dev A | Expo app (iOS + Android)                          |
| `apps/web`           | Dev A | react-native-web app                              |
| `packages/ui`        | Dev A | Design system — nobody else creates a `Button`    |
| `services/api`       | Dev B | Fastify, generated from `openapi.yaml`            |
| `packages/db`        | Dev B | Schema and migrations — Dev B's alone             |
| `infra`              | Dev B | IaC, environments                                 |
| `services/solver`    | Dev C | Python + OR-Tools                                 |
| `packages/core`      | Dev C | Pure domain logic, zero I/O, 90%+ covered         |
| `packages/contracts` | all   | OpenAPI + solver schema — **PR-gated, all three** |

Split by architectural seam, not by feature (SSD §7.1): each developer owns directories nobody
else edits. If a change needs another stream's directories, open an issue — do not cross the seam.

## Two rules that are not negotiable

1. **Times are UTC instants plus an IANA time-zone id.** Never a naive local time. This is the
   single most common source of calendar bugs, and `packages/core` exists to contain it.
2. **`packages/contracts` and `packages/db/migrations` are frozen mid-phase.** Changing them
   needs sign-off from all three developers; client types and solver I/O are generated from them.
