# ADR-030 — Invitation email: Resend, plain text, a suppression list

- **Status:** Accepted — Dev B's decision on #459, approved by the owner with Dev A and Dev C's
  sign-off on the contract and migration relayed (2026-10-10)
- **Date:** 2026-10-10
- **Deciders:** Dev B (provider and sending), all three (the `openapi.yaml` and `0023` change)
- **Related:** SSD §5.2 (D-2, D-3), §10 P5, NFR-5, NFR-9, ADR-025, ADR-023, issue #459

## Context

P5 promises invitation emails: a coordinator sends the people on a roster a job's availability
link (#457) or its published feed (#456). #459 left two decisions open: the email provider (a
service and a cost) and the sending domain. Recipients have no account, so every email must
carry a way to stop them (GDPR, NFR-5), and a failure must be visible, never silent (NFR-9).

## Decision

1. **Resend, over its HTTP API** (`POST /emails/batch`, one call per send of up to 100). No SDK:
   one `fetch`. Configured by `RESEND_API_KEY` and `KAIROS_EMAIL_FROM` on the API; without both,
   the send route answers 503 and nothing else changes.
2. **The sending domain is the owner's to verify** in Resend (SPF and DKIM records at the DNS
   host). Until a domain is verified, Resend sends only to the account's own address, so the
   manual check on #459 waits on it. `KAIROS_EMAIL_FROM` names an address on that domain.
3. **Plain text.** An email is a sentence, the link and an unsubscribe line. An HTML template is
   a design, and designs go through Dev A and Impeccable (CLAUDE.md §5).
4. **One `email_invitation` row per email** (`0023`), written `queued` before the call and then
   `sent` with the provider's id or `failed` with its reason. Resend's webhook (Svix-signed,
   `RESEND_WEBHOOK_SECRET`) moves it to `delivered`, `bounced` or `complained`. The coordinator
   lists them per group.
5. **A suppression list across all coordinators.** An address that unsubscribed, bounced or
   complained is never emailed again by anyone; its row comes back `suppressed`. Unsubscribing is
   RFC 8058's one-click POST (`List-Unsubscribe` headers, so a mail app's own button works) and a
   visible link to the web app's `/unsubscribe/{token}` page, which Dev A builds.
6. **Rate limits:** 100 people per request (the batch size) and 100 emails per coordinator per
   rolling day, matching Resend's free tier.

## Why

Resend's free tier (3,000 a month, 100 a day) covers P5 and the closed beta at no cost; its API is
one JSON call with per-email ids, custom headers and signed webhooks for bounces. Postmark and
SES were the alternatives: Postmark has no free tier past a trial, and SES needs AWS account
setup and production access approval, more than P5 needs.

## Trade-offs accepted

- The send is synchronous inside the request; 100 emails is one provider call, so a queue is not
  worth it yet.
- A batch the provider refuses fails every email in it, each with the same reason.
- The daily limit counts per coordinator in the database, but the provider's daily cap is
  account-wide: two busy coordinators can meet Resend's cap before their own.

## Revisit condition

When a month's invitations pass 2,500 (Resend's free tier is 3,000), or a coordinator needs more
than 100 people in one send: move to a paid plan or a queue.

## Consequences

- New API variables: `RESEND_API_KEY`, `KAIROS_EMAIL_FROM`, `RESEND_WEBHOOK_SECRET`, and
  optionally `KAIROS_API_BASE_URL` (the API's public origin for the feed and unsubscribe URLs;
  otherwise the request's own).
- Dev A: the invite control and the per-person outcome list, and the `/unsubscribe/{token}`
  page that calls `POST /v1/email/unsubscribe/{token}`.
- #460 reads `published_feed` invitations to know whom to tell about version n+1.
