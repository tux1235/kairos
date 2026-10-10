# ADR-031 — Who a feed's subscribers are, and how they are told

- **Status:** Accepted — Dev B's decision on #460, approved by the owner with Dev A and Dev C's
  sign-off on the contract and migration relayed (2026-10-10)
- **Date:** 2026-10-10
- **Deciders:** Dev B (the notification service), all three (the `openapi.yaml` and `0024` change)
- **Related:** SSD §6.6, §10 P5 (D-3), NFR-9, ADR-023, ADR-030, issues #460, #459, #470

## Context

SSD §6.6: "changing a published schedule creates version n+1 and notifies subscribers". #460
left open who a subscriber is. A calendar app subscribed to the feed URL (Google Calendar, Apple
Calendar) fetches it anonymously, so we can't name or reach that person. That app also picks up
version n+1 by itself, which is what the feed's stable UIDs and SEQUENCE are for (ADR-023).

## Decision

1. **A subscriber is someone we can name:**
   - an address the feed was emailed to through #459 (`email_invitation`, kind
     `published_feed`, sent or delivered, not on the suppression list): **told by email**;
   - a Kairos user whose calendar subscribes to the feed's URL (an `ics` calendar, #470):
     **told by a push** to each of their devices, through Expo's push service.
     This is #460's own proposal.
2. **The message says what changed**: each session moved (time or room), added or cancelled,
   in the job's zone; a push carries the one-line count. Email is plain text (ADR-030).
3. **A sweep, not the publish request.** `published_schedule.notified_at` marks a version whose
   subscribers were told. The API's service role claims unmarked versions every 30 s, marking
   them first, so a restart never tells anyone twice (at most once). Versions published before
   `0024` are marked told by the migration.
4. **Only a change is told.** Version 1, and a first version behind a new token after a
   withdrawal, have no previous version to compare and no subscribers yet.
5. **Every email and push is recorded** (`publish_notification`, sent or failed with the
   reason) and listed to the job's owner (NFR-9). A token Expo reports as `DeviceNotRegistered`
   is forgotten.
6. **Devices register their own token** (`PUT /v1/me/push-tokens`), signed in. A token moves
   to whoever registers it last.

## Why

These are the only subscribers we can reach without tracking who fetches a public feed, which
the feed's no-account promise (SSD §9.3) rules out. Expo's push service is already what the app's
build uses for notifications, and it needs no Apple or Google credentials in the API.

## Trade-offs accepted

- At most once: a crash between claiming and sending tells nobody about that version. The
  claim is logged, and the next version is told.
- An outside calendar app's subscriber is never told directly; their app updates on its own
  schedule (Google's can take hours).
- Push receipts (Expo's second step) aren't read: a ticket accepted by Expo counts as sent.

## Revisit condition

If a coordinator reports a subscriber who missed a change they needed, or Expo receipts show
more than 5% of accepted pushes failing: read receipts, and consider at-least-once sending.

## Consequences

- Dev A: register the device's Expo push token after sign-in and remove it on sign-out; open
  the right place when a `published_schedule` push is pressed; optionally show the owner
  `GET /v1/schedule-jobs/{id}/notifications`.
- `EXPO_ACCESS_TOKEN` on the API is needed only if push security is turned on in Expo.
- #466's server-side "invalidated sessions" alerts can reuse `push_token` and the Expo sender.
