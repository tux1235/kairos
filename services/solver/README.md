# services/solver: [Dev C]

The Kairos scheduling engine (SSD §6.5): a FastAPI service around a Google OR-Tools CP-SAT
model. Given sessions, participants, resources and constraints, it returns up to three ranked
schedules, each with an explanation of what it couldn't satisfy.

**Versions:** solver `0.7.0` (`SERVICE_VERSION` in `app/contract.py`; `pyproject.toml`'s
`version` is not kept in step) on contract `1.3.0`. Every job is pinned with
`solver_version` (`0.7.0+contract.1.3.0`), so an old job can be re-run against the solver that
made it.

## Running it

Requires Python 3.11+. From the repository root:

```bash
pnpm solver:setup                      # one-off: virtualenv in services/solver/.venv
pnpm --filter @kairos/solver dev       # uvicorn on http://127.0.0.1:8000
pnpm --filter @kairos/solver test      # pytest, without the wall-clock benchmarks
pnpm --filter @kairos/solver bench     # only the benchmarks (NFR-4); CI runs them weekly
pnpm --filter @kairos/solver lint      # ruff
```

`pnpm dev` at the root starts it alongside the API. There is no JavaScript here: `package.json`
exists only so Turborepo can run the scripts in `scripts/venv.mjs`.

## The contract

The request and response shapes are `packages/contracts/solver.schema.json`, read from there at
run time (`app/contract.py`), never copied. **A deploy must carry both this service and that
file**, and changing the schema needs all three developers' sign-off (CLAUDE.md §2).

| Endpoint          | Does                                                                   |
| ----------------- | ---------------------------------------------------------------------- |
| `GET /health`     | Service and contract version                                           |
| `POST /validate`  | Checks a request and its feasibility quickly; `200` even if infeasible |
| `POST /solve`     | Solves and answers `202` with a `job_id`                               |
| `GET /solve/{id}` | The job: status, ranked solutions, explanation                         |

- **Hard constraints** (always satisfied, or no schedule): `no_double_booking`,
  `resource_capacity`, `session_window`, `min_gap_between_sessions`, `opening_hours`.
- **Soft constraints** (weighted and minimised): `compactness`, `preferred_time_of_day`,
  `max_sessions_per_day`, `fair_load`, `minimise_span`.
- The job's `objective` breaks the ties they leave; up to three ranks, each differing from the
  earlier ones by day. Optional participants are left out only when no schedule has everybody
  (`max_attendance`, contract `1.3.0`).

`packages/contracts/fixtures/` has valid and invalid example requests.

## Layout

| Path              | Contains                                                             |
| ----------------- | -------------------------------------------------------------------- |
| `app/main.py`     | The HTTP surface                                                     |
| `app/validate.py` | Schema and feasibility checks                                        |
| `app/solve.py`    | The CP-SAT model, objective, ranked alternatives, explanation        |
| `app/contract.py` | Loads the shared schema; the service version                         |
| `tests/`          | One file per rule or objective, plus the contract and API            |
| `benchmarks/`     | NFR-4 fixtures (a 200-student school, a 6-coach club, a real Matura) |

## Performance (NFR-4)

A 60-session, 200-participant schedule must give a first feasible solution within 10 s and an
optimised one within 60 s. The wall-clock tests are marked `benchmark` and run only in CI's
weekly job (#639), since a shared PR runner's timings mean nothing. To measure on a real host
(the Docker image carries the fixtures):

```bash
python benchmarks/measure.py --runs 4
```

## Known limits

- **One instance only.** Finished jobs live in a process-local dict, so a second replica answers
  `GET /solve/{id}` for jobs it never saw, and a restart forgets them. The API's job queue
  (`schedule_job` in Postgres) is what keeps results.
- **`POST /solve` solves inside the request** before answering `202`. A cap in `app/solve.py`
  keeps it from hanging, but the work isn't backgrounded.
- **Private only.** In production it had no public domain; only the API called it, over
  Railway's private network (`infra/README.md`).
