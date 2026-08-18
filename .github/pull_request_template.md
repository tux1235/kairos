## What and why

<!-- One or two sentences. Link the issue: Closes #NNN -->

Closes #

## Stream

<!-- Exactly one. A PR that spans two streams should be two PRs (SSD §7.1). -->

- [ ] `stream:client` (Dev A)
- [ ] `stream:platform` (Dev B)
- [ ] `stream:scheduling` (Dev C)

## Contracts touched

- [ ] None
- [ ] `packages/contracts` — **needs all three reviewers**
- [ ] `packages/db/migrations` — **needs all three reviewers**, additive-only within the phase

## How to verify manually

<!-- The steps a reviewer follows to see this working. Not "run the tests". -->

1.

## Checklist

- [ ] CI green (format, lint, typecheck, test)
- [ ] `PROJECT.md` updated in this PR — a session that changes code but not `PROJECT.md` is incomplete
- [ ] Any divergence from the SSD is amended in `docs/SSD.md` here, with an ADR
- [ ] Times handled as UTC instants + IANA zone id, never naive local
