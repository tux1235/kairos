# ADR-016 — P3 closes without its two-week soak

- **Status:** Accepted — team agreed 2026-09-28 (relayed by the owner)
- **Date:** 2026-09-28
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §10 (P3, P4), §10.1, issue #318

## Context

SSD §10's P3 exit has three parts: a user with Google, Outlook and iCloud accounts sees one
coherent merged calendar; edits propagate both ways within 60 seconds; and a two-week soak test
shows no duplicate or lost events.

The first two are met: timed on iOS build 16 against the Railway API with no `Sync now`
(Google 10 s in / 15 s out, Outlook 6 s / 29 s, iCloud 11 s / 18 s). The soak was due to run
2026-09-28 → 2026-10-12. Before it, every provider passed a live pass (edits each way, moved and
cancelled occurrences, tombstoned deletes, colour and tags, ICS round-trips), and build 16's
device pass was clean.

## Decision

**P3 is closed on 2026-09-28 without the soak, and P4 opens the same day.** The team judged the
testing already done sufficient. P3's exit criterion in §10 is otherwise unchanged.

## Why

1. **The merged calendar and the 60 s propagation are measured, not assumed.**
2. **Every sync path the soak would exercise has already passed live** on all three providers.
3. **Two weeks of waiting holds up Dev A and Dev B's P4 work** for a test that watches rather
   than builds; Dev C was already overlapping into P4 under §10.1.

## Trade-offs accepted

A duplicate or lost event that only shows over weeks of real use — a slow drift in sync state,
an expired token handled badly, a rare provider response — is found in use during P4 rather than
before it. The Google OAuth app is still in Testing, so its tokens expire after 7 days and need
a Reconnect regardless.

## Revisit condition

A duplicate or lost event in real use on the merged calendar. It is then a bug that comes ahead
of P4 work in the stream that owns it (event identity, ADR-009, is Dev C's first).

## Consequences

SSD §10's P3 exit carries an amendment note pointing here. PROJECT.md records P3 closed and P4
open, drops the Dev C-only overlap conditions, and carries P3's still-open issues (#161, #318,
#335, #352) forward.
