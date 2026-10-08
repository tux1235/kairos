# ADR-029 — Draft, re-solvable schedule jobs

- **Status:** Accepted — signed by Dev A, Dev B and Dev C on 2026-10-08 (on #469, relayed by the owner)
- **Date:** 2026-10-08
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.2 (D-1, D-2), §6.4, ADR-023, ADR-025, ADR-026, issue #469

## Context

Availability links, their responses and shared free/busy hang off a job id (ADR-025, ADR-026).
But a job existed only once **Make the schedule** was pressed, and that queued a solve at once.
Making the schedule again made a new job, so the links and their responses stayed behind with the
old one (Dev A's finding on #469). The owner decided (2026-10-07): a job stays editable after it
is solved, responses update its people's busy time, and it is solved again.

## Decision

1. **`draft` is a job status.** `POST /v1/schedule-jobs?solve=false` saves a job without solving
   it (`201`). The worker never claims a draft. The solver's own `JobStatus` is unchanged.
2. **`PATCH /v1/schedule-jobs/{id}`** with `{ spec }` replaces the request whole and makes the
   job a `draft` again. Its last solve's solutions stay readable until it is solved again.
3. **`POST /v1/schedule-jobs/{id}/solve`** queues the same job again (`202`): `revision` goes up
   by one and the last outcome is cleared.
4. Both are refused with **`409`** while the job is `queued` or `running`, so the worker never
   sees a job change under it.
5. **Solutions keep their revision** (`schedule_solution.revision`, unique per job, revision and
   rank). A job reads only its current revision's. Older ones are kept, because a published
   version names its solution: a feed goes on serving what was published until the coordinator
   publishes again (ADR-023). `publish_schedule` chooses among the current revision.
6. Migration `0021`. Existing jobs and their solutions are revision 1.

## Why

One job across re-solves is what D-2's "responses feed straight into a Schedule Job" reads as.
Links take their horizon from the job, and answers belong to the job they were asked for. The
alternative (a throwaway solve to get an id, then a new job each time) split them apart.

## Trade-offs accepted

- Old revisions' solutions are never deleted. Rows grow with re-solves; a solve has few solutions.
- No history of earlier specs: an edit replaces the request.
- A link made before an edit keeps the horizon it was made with.

## Revisit condition

Revisit if a coordinator needs to compare a re-solve with an earlier one, which would need the
earlier spec kept, or if solution rows grow enough to matter.

## Consequences

- SSD §6.4 is amended in the same PR; `openapi.yaml` gains the routes and `revision`.
- Dev B: apply `0021`, then deploy the API.
- Dev A: the Schedule tab saves a draft to make links on, edits it, and solves it in place (#469,
  #383, #525).
