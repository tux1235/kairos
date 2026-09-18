# ADR-011 — CI skips Markdown-only pull requests and re-verifies `main` weekly

- **Status:** Accepted — owner decided 2026-09-18
- **Date:** 2026-09-18
- **Deciders:** Dev A (owner); Dev B and Dev C to note
- **Related:** SSD §8.4, `.github/workflows/ci.yml`, `.github/workflows/docs.yml`

## Context

`tux1235/kairos` is a private repo on a free personal plan: 2,000 GitHub Actions minutes a month.
Every change ran the full CI workflow twice — once on the pull request and again on the push to
`main` after the squash merge — at about 5–6 minutes a run across three jobs, each billed and
rounded up separately. That is roughly 12–15 billed minutes per merged PR. On 2026-09-18 about 15
PRs merged (~200 minutes), and a third of them changed only `PROJECT.md`, which still ran the
typecheck, the test suite and the web bundle. At that pace the month's allowance lasts about ten
working days.

## Decision

1. **A pull request that changes only `.md` files skips `ci.yml`** (`paths-ignore`). A new
   `docs.yml` runs on those PRs and checks Markdown formatting with Prettier alone — no install.
2. **`main` is no longer re-verified on every merge.** `ci.yml` runs weekly on `main` (Monday
   06:00 UTC) and on demand (`workflow_dispatch`); the migration-drift job moves with it.

## Why

- A Markdown-only change cannot break a typecheck, a test or a bundle. It can break formatting,
  which has happened (a Prettier table drift reached `main`, 01e8efd), so that one check stays.
- Squash merge puts exactly the tree the PR tested onto `main`. The re-run only ever caught two
  PRs that pass alone and conflict together — the weekly run still catches that, a few days later.

## Trade-offs accepted

- A semantic conflict between two back-to-back merges is found up to a week late rather than
  minutes late.
- A PR touching both code and Markdown now runs both workflows (about one extra billed minute).
- SSD §8.4's "on every pull request" becomes "on every pull request that changes more than
  Markdown". SSD §8.4's "on merge to `main`" work (preview deploy, end-to-end suites, preview
  build) was never built, so it isn't dropped by this.

## Revisit condition

- `main` goes red on a weekly run because of a merge-skew conflict **twice** — then restore the
  push-to-`main` run.
- The plan changes (GitHub Pro, a spending budget, or the repo going public) so minutes stop being
  scarce — then restore it too, since it was cheap safety.
- SSD §8.4's merge-to-`main` pipeline is built; it needs a push trigger anyway.

## Consequences

- **Everyone:** a docs-only PR shows a `markdown format` check instead of the full CI.
- **Dev B:** the drift check runs weekly instead of on every merge. It still only prints a warning
  until `STAGING_DATABASE_URL` exists (#75).
