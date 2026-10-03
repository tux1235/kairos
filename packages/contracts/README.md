# @kairos/contracts

The seam between the three streams (SSD §7.3). **Owned jointly; PR-gated.**

| File                 | Governs                                        | Consumed by                              |
| -------------------- | ---------------------------------------------- | ---------------------------------------- |
| `openapi.yaml`       | Every HTTP endpoint on `services/api`          | Dev A (generated client types), Dev B    |
| `solver.schema.json` | Solver request/response I/O (SSD §6.5)         | Dev B (`services/api`), Dev C (`solver`) |
| `fixtures/`          | Shared examples validated by TS **and** Python | Everyone's tests                         |

## The rules

1. **Changing anything here needs sign-off from all three developers.** Client types and
   solver I/O are generated from these files — a silent change breaks builds downstream.
2. **Frozen mid-phase.** Batch changes to a phase boundary and record them in `PROJECT.md`
   under "Contract changes since last phase boundary".
3. **Anything the solver cannot express must fail loudly** at `POST /validate`. That is why
   `HardConstraintType` and `SoftConstraintType` are closed enums: an unrecognised constraint
   is a schema error, never a silently dropped rule.
4. **Times are UTC instants plus an IANA zone id.** The schema rejects naive local times;
   there is a test for it.

## Constraint params (#361)

Each constraint type's `params` has its own schema in `solver.schema.json` (`*Params`), so a
missing, misspelt or extra key fails `POST /validate` naming the key. `solve.py` reads these
keys, and `services/solver/tests/test_contract.py` checks the defaults match.

| Type                              | Key           | Type                        | Default   | Required |
| --------------------------------- | ------------- | --------------------------- | --------- | -------- |
| `opening_hours` (hard)            | `start`       | `HH:MM`, horizon's tz       | —         | yes      |
|                                   | `end`         | `HH:MM`, after `start`      | —         | yes      |
|                                   | `days`        | `mon`…`sun`, ≥ 1, no repeat | all seven | no       |
| `min_gap_between_sessions` (hard) | `min_gap_min` | integer minutes ≥ 0         | `0`       | no       |
| `max_sessions_per_day` (soft)     | `max`         | integer ≥ 0                 | `1`       | no       |
| every other type (hard and soft)  | none          | omit, or `{}`               | —         | —        |

`opening_hours` itself needs `params`. `min_gap_between_sessions` covers every participant and
does not read `applies_to`; with several, the largest gap wins.

## Participant limits (#446)

Hard, per participant, on `Participant` itself rather than a constraint. Days and weeks are
local calendar ones in the horizon's tz, so they follow DST.

| Key            | Type        | Counts                                                            | Omitted  |
| -------------- | ----------- | ----------------------------------------------------------------- | -------- |
| `max_per_day`  | integer ≥ 0 | sessions starting on one local day                                | no limit |
| `max_per_week` | integer ≥ 0 | sessions starting Monday 00:00 to Sunday 24:00; a cut week counts | no limit |

`/validate` refuses a weekly limit it can prove impossible (more sessions than the limit × the
weeks the horizon touches) as `participant_over_limit`, naming the participant.

## Verifying

```
pnpm --filter @kairos/contracts test    # schema compiles, fixtures validate, openapi parses
pnpm --filter @kairos/solver test       # the same fixtures validated from Python
```
