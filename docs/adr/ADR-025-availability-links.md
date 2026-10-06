# ADR-025 — Availability links: a link row, a slot bitmap, expiry with the link

- **Status:** Accepted — signed by Dev A, Dev B and Dev C on 2026-10-06 (relayed by the owner)
- **Date:** 2026-10-06
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.2 (D-2), §6.4, §9.3, §12.2, NFR-5, ADR-021, issues #457, #462, #468

## Context

D-2 says anyone with a link, and no account, marks when they are busy, and the responses feed
a Schedule Job. §6.4 gives `availability_response` six columns: `id, job_id, respondent_token,
respondent_label, slots (bitmap), expires_at`. It has nowhere to keep the link itself: the token
a link URL carries, the name respondents see, the coordinator's daily window, or when the link
closes. #457 agreed the grid (Dev A's proposal; Dev C and Dev B agreed): 30-minute slots from
`horizon.start`, an MSB-first padded base64 bitmap with 1 = busy, and a daily `HH:MM` window in
the horizon's zone that never wraps midnight.

## Decision

`0018_availability_link.sql` adds:

1. **`availability_link`**: `job_id`, `token` (244 random bits, made in Postgres), `job_name`
   (the job holds only keys, as for ADR-023's feeds), `window_start`, `window_end`,
   `slot_minutes` (30), `expires_at`. A job may have several links.
2. **`availability_response`** with the SSD's columns plus `link_id`, `created_at` and
   `updated_at`. `slots` is the base64 text as sent. The API checks it against the grid with
   core's `decodeSlotBitmap` before writing.
3. **A response expires with its link.** The API's service role deletes expired responses every
   hour (`delete_expired_availability`). A link row holds nothing personal and stays, so an
   expired link answers 410 ("closed"), not 404. A link's `expires_at` defaults to the horizon's
   end and is at most 90 days ahead.
4. **Signed out, everything goes through `security definer` functions keyed by token.** No policy
   lets anon see either table. The owner reads their jobs' links and responses through RLS, never
   the respondent token.
5. **The public routes are rate-limited per address, inside the API process.**

## Why

A link row is the smallest place to keep what a respondent needs before they have answered.
Keeping the bitmap as text means the database never interprets the grid, so core stays the only
place that reads it (#462).

## Trade-offs accepted

- **The rate limit lives in one process's memory.** That is fine for one API instance (today).
  A second instance would need a shared store. The debt register carries it.
- **No email, and nothing ties two answers to one person.** One person can answer twice. The
  coordinator sees both labels and decides.
- **A link cannot be withdrawn early.** #457 doesn't ask for it, and the expiry bounds it.

## Revisit condition

Revisit when the API runs more than one instance (the rate limit), or when a coordinator in P7's
closed beta needs to close a link before it expires.

## Consequences

- SSD §6.4 lists `availability_link` and amends `availability_response`.
- `openapi.yaml` gains `POST`/`GET /v1/schedule-jobs/{id}/availability-links`,
  `GET /v1/schedule-jobs/{id}/availability-responses`, and the public
  `/v1/availability/{token}` routes.
- `KAIROS_LINK_BASE_URL` (the `web` service's origin) is a new API variable. Railway is Dev A's
  (ADR-017).
