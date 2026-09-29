# ADR-017 — Railway is Dev A's

- **Status:** Accepted — the owner's decision, 2026-09-28; Dev B and Dev C to be told
- **Date:** 2026-09-28
- **Deciders:** Dev A (owner)
- **Related:** SSD §7.2, CLAUDE.md §1, `infra/README.md`, issues #318, #367

## Context

SSD §7.2 gives `infra` to Dev B. The API's move to Railway (#318, 2026-09-27) was set up by
Dev A, the owner, who holds the Railway account, its variables and its deploys. The next Railway
job, deploying the solver so `/v1/schedule-jobs/validate` answers (#367), was filed for Dev B,
and it blocks Dev A's own P4 work (#362's check, then #364).

## Decision

**Railway is Dev A's:** the hosted services, their variables, deploys and restarts, each
service's Railway settings, and the Railway section of `infra/README.md`. #367 moves to Dev A.

Everything else in `infra` stays Dev B's: CI, Supabase, PowerSync, `docker-compose.yml`, and the
P4 job queue. So do the services' code and Dockerfiles: `services/api`'s is Dev B's, and a
`services/solver` Dockerfile would be Dev C's. **The solver has none yet** (this ADR first said it
did, which was wrong), so #367 needs one written before there is anything to deploy.

**Amended 2026-09-29 (#373):** Railway deprecated `railway.json` (Config as Code), so each
service's settings live in the Railway dashboard, recorded in `infra/README.md`. No Railway file
sits in another stream's directory any more.

## Why

1. **The person with the account runs it.** A stream owner who can't reach the dashboard would
   hand every change back to the owner anyway.
2. **It unblocks Dev A's own work** without waiting on another stream.

## Trade-offs accepted

Dev A now carries production operations: the API's variables, including the token encryption
key, the single-instance rule for the sync loop, and restarts. Dev B keeps the code the service
runs but not the switch that deploys it. A deploy problem that is really a code problem has to
cross the seam as an issue.

## Revisit condition

Dev B needing Railway access for its own P4 work (the job queue's worker as a Railway service),
or a production incident that sat waiting because the stream that could fix it wasn't the one
that could deploy.

## Consequences

SSD §7.2 carries an amendment note pointing here. CLAUDE.md §1 adds Railway to Dev A's list and
excepts it from Dev B's `infra`. `infra/README.md` marks its Railway section Dev A's. #367 is
reassigned, and PROJECT.md lists it under the client.
