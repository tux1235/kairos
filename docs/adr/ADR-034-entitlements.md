# ADR-034 — Entitlements: one plan table on the server, cached on the device

- **Status:** Accepted. Signed off for all three developers on #711 (relayed by Dev B,
  2026-10-17), covering `0027` and the `openapi.yaml` change.
- **Date:** 2026-10-17
- **Deciders:** Dev A, Dev B, Dev C (relayed)
- **Related:** SSD §6.4, §9.2, §9.3, §9.4, D-4, D-5, issues #711, #712, #713, #714, #717, #724

## Context

P6 sells plans. §9.4 says entitlements are evaluated on the server against `subscription` and
cached on the client, and that no feature is gated in client code alone. Three things stood in
the way:

- `app_user.tier` (`0001`) was meant to drive entitlement checks, but `app_user_update_own`
  (`0002`) lets a person update their own row, tier included.
- §6.4's `subscription` has one `subject_id` for a user or a group, so neither can be a foreign
  key, and an `entitlements` column that would duplicate whatever the code decides a plan grants.
- D-4 (true free time) and D-5 (the radar) are Personal features, but both run on the device over
  the local database (#471, #548). The server never sees them run.

## Decision

1. **`subscription` (`0027`)** has `user_id` and `group_id`, exactly one set, each a foreign key;
   a group's plan is Organisation or Institution. `plan`, `source` (`app_store`, `play_store`,
   `stripe`, `manual`), `renews_at` (null: won't renew), `ends_at` (null: never). Free is no row.
   No `entitlements` column. RLS is on with no policy: the service role writes (the webhooks of
   #713 and #714), and a caller reads what covers them through `my_subscriptions()`.
2. **A group's subscription covers its members and its creator** (§9.2's Organisation).
3. **One plan table in code**, `services/api/src/entitlements.ts`'s `PLANS`, maps each tier to its
   limits and features. Several subscriptions: the best plan wins (Institution, Organisation,
   Lifetime, Personal), then the one that lasts longer.
4. **`GET /v1/me/entitlements`** answers the caller's tier, its limits and features, and when it
   renews or ends.
5. **`app_user.tier` is unread for entitlements**, and `User.tier` is deprecated in the contract.
   The column goes at a phase boundary (destructive).
6. **D-4 and D-5 are gated on the device, by the server's answer.** The device caches
   `GET /v1/me/entitlements` and shows free time and the radar only when it says so. A modified
   client can bypass this; that is accepted, because both compute over the person's own local data
   and cost the server nothing. **Everything the server does is checked on the server** (#712's
   limits, #724's queue, publishing, groups), whatever the device's cache says.

This amends §9.4: "never gate a feature purely in client code" holds for every feature the server
runs; a feature that runs only on the device over the person's own data is gated by the server's
entitlement, cached there.

## Why

- A tier the user can write is not an entitlement. Moving the truth to a table only the service
  role writes closes that without a destructive change mid-phase.
- Two keys are what lets Postgres keep a subscription's subject real and cascade a deleted user
  or group. An `entitlements` column would be a second source next to the code's table.
- Enforcing D-4 and D-5 on the server would mean moving them there, against offline-first (NFR-2)
  and against the reason they were built on the device.

## Consequences

- #712 enforces the limits against `PLANS`. **Before it does, the owner decides** whether §9.2's
  literal reading holds for what Free does today: groups and published feeds are Organisation
  features in `PLANS`, so enforcing them takes publishing away from Free and Personal users.
- #713 and #714 write `subscription` as the service role, and may add their own columns (the
  store's or Stripe's ids) additively.
- #717 (the paywall) reads `GET /v1/me/entitlements` and caches it.

## Revisit when

A modified client is found unlocking D-4 or D-5 at a scale that shows in Personal's conversion
(#716's funnel), or either feature starts reading anything from the server.
