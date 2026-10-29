# ADR-036 — The conversion funnel is measured in Postgres

- **Status:** Accepted. Signed off by all three developers (relayed by Dev B, 2026-10-29).
- **Date:** 2026-10-29
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §9.4, §6.4, NFR-5, NFR-10; ADR-025, ADR-034; issues #716, #525, #458

## Context

§9.4 asks for the funnel (link answer → account → first Schedule Job → paid) to be measurable
before launch. #716 asked where it lives: a table in Postgres, or a privacy-respecting product
analytics service. Three of the four steps are already rows that stay (`app_user`,
`schedule_job`, `subscription`). The fourth isn't: a link answer is deleted an hour after its
link expires (NFR-5, ADR-025), and nothing joins an answer to the account its person later made.

## Decision

1. **Postgres, no tracker.** `0028_funnel` adds `funnel_answer`: one row per answer, written by
   a trigger as the answer is made, holding the SHA-256 of its random respondent token, when it
   was made, and the account that later joined it. Never the label, the slots, the job or the
   link.
2. **The join is the token handed back.** The link page's only sign-in is the share sheet
   (#525), so `PUT /v1/availability/{token}/free-busy` takes an optional `respondent_token`
   (additive in `openapi.yaml`) and calls `join_funnel_answer`. The first account keeps it.
3. **The report is a function.** `funnel_weekly()`, the service role's alone, counts answers by
   week (and those whose account was made after the answer), and accounts as a weekly cohort:
   how many made a Schedule Job, how many paid.

## Why

Three steps need no new record at all, so a service would only duplicate them and add a
processor to the privacy policy. A hash of a random token says nothing about a person, and it
outlives the answer, as the funnel must. The cost is one small row per answer (NFR-10).

## Trade-offs accepted

- **A sharer who never answered the grid is not a link answer.** Sharing is the account path;
  counting it as step 1 would need its own row.
- **The join needs the client.** Until the link page sends the token (Dev A's issue), no answer
  converts, though every answer is counted.
- **An account made elsewhere after answering, with no share, is not joined.** Only the link
  page knows both.
- **Dev mode keeps no funnel**: the in-memory store's join does nothing.

## Revisit condition

If the funnel needs steps the database can't see (page views, a sign-up abandoned before its
`app_user` row), or the weekly report is too coarse to act on, revisit a product analytics
service against NFR-5 and NFR-10.

## Consequences

`0028` must be applied live before the API that calls `join_funnel_answer` is deployed (a
join failure is logged and never fails the share, so the order only delays the first joins).
The owner reads the report with `select * from funnel_weekly();` in Supabase's SQL editor.
