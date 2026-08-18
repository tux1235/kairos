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

## Verifying

```
pnpm --filter @kairos/contracts test    # schema compiles, fixtures validate, openapi parses
pnpm --filter @kairos/solver test       # the same fixtures validated from Python
```
