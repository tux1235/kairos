# ADR-007 — FR-1 gains email + password sign-in

- **Status:** Accepted — owner decided 2026-09-15
- **Date:** 2026-09-15
- **Deciders:** the owner (who holds Dev A, Dev B and Dev C)
- **Related:** SSD §5.1 FR-1; PROJECT.md; ADR-002 (the session PowerSync authenticates with)

## Context

FR-1 names a passwordless magic link, Sign in with Apple and Google. The dogfood build showed that
the team wants to sign in with an account and a password, the way they sign in everywhere else,
rather than going through their mail on every new device.

Supabase Auth, which already holds every account, supports **email + password** natively. It
has **no username login**. Three shapes were considered:

1. **Email + password.** No migration, no server code, no contract change.
2. **A real username** — a unique `app_user.username` (a migration needing all three sign-offs)
   plus a server endpoint that turns a username into an email before signing in. That endpoint
   lets anyone probe whether a username exists and needs its own rate limiting.
3. **A synthetic email per username** (`name@users.kairos.app`). No real inbox means no password
   reset, no magic link and no joining with Google: a forgotten password is a lost account.

## Decision

**FR-1 gains email + password. The email is the username.** Magic link and Google stay.

- The sign-in sheet switches between **Password** (default) and **Email link**; Google is on both.
- **Create an account** calls `signUp`. This project confirms addresses, so the account's
  confirmation code goes into the same eight-slot row as a link's code.
- **Forgot or never set a password?** mails a recovery code. Redeeming it together with a new
  password signs in and sets the password. The same mail gives a password to accounts made by
  link or Google, because Supabase's `signUp` for an existing address sends nothing.
- Settings gains a **Password** row that sets or changes the signed-in account's password.
- The client refuses passwords under **8 characters** and checks the address (shape + MX) before
  a sign-up or reset mail, the same as a link.

Real usernames are **not** built. If sharing or participants (P5) need a handle, it arrives
then as a display name, not a login.

## Trade-offs accepted

- A second way to lose access (a forgotten password) and a second thing to rate-limit, both
  handled by Supabase rather than by us.
- The client mirrors a server setting (`MIN_PASSWORD_LENGTH` in `session.tsx`), like it already
  mirrors the OTP length (`CODE_LENGTH`).

## Consequences — dashboard steps (not code)

1. **Auth → Providers → Email: minimum password length = 8.** If it stays at 6, the client is
   stricter than the server, which is harmless. If it goes above 8, `MIN_PASSWORD_LENGTH` must follow.
2. **Email templates: `{{ .Token }}` in "Confirm signup" and "Reset password"**, as #80 did for
   Magic Link. Without it the mails carry only a link and the code rows have nothing to redeem.
3. "Secure password change" should stay **off**. With it on, `updateUser` from the Settings row
   is refused unless the sign-in is recent.

SSD §5.1 FR-1 carries an amendment note pointing here.
