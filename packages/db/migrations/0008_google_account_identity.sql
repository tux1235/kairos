-- 0008_google_account_identity — #211: key a connection by the provider account it belongs to,
-- not just "the caller's one row for this provider", and give it a display address.
--
-- 0001_init.sql's `unique (user_id, provider)` assumed one connection per provider per user.
-- #211 found the bug that assumption causes: connecting a second Google account (a work and a
-- personal calendar, say) finds *any* existing `provider = 'google'` row for the caller and
-- overwrites its tokens — the first account's mirrored calendars stay attached to a connection
-- that now holds the second account's tokens. `AccountConnection` also carried no address, so
-- even without the overwrite bug, two Google connections couldn't be told apart in the client.
--
-- `account_email` is the provider account's own address — for Google, the primary calendar's
-- `id`, which the Calendar API documents as the authenticated user's email address
-- (`services/integrations/src/google-client.ts`'s `listGoogleCalendars` already fetches this on
-- every connect; no new scope or API call needed). Nullable: a future caldav/Outlook connection
-- may key differently when its turn comes (#158).
--
-- The old `(user_id, provider)` uniqueness is replaced with `(user_id, provider, account_email)`:
-- a second Google account for the same user is now a second row; reconnecting the *same* account
-- (same address) still finds and updates its existing row instead of creating a duplicate.
--
-- Additive: no column or row is dropped, only a uniqueness constraint is replaced with a looser
-- one that still prevents the one duplicate case that matters (the same account connected
-- twice) — `drop constraint` isn't `drop column`/`drop table` (test/migrations.test.ts's
-- destructive-statement check doesn't flag it, and no data is lost). Signed off by all three
-- developers (relayed by the owner in the assistant session that wrote this migration, same
-- pattern PROJECT.md already records for #188/#194 — see PROJECT.md's Open decisions).

alter table account_connection
  add column account_email text;

alter table account_connection
  drop constraint account_connection_user_id_provider_key;

alter table account_connection
  add constraint account_connection_user_provider_email_key
  unique (user_id, provider, account_email);
