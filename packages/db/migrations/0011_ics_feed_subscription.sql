-- 0011_ics_feed_subscription — a calendar mirrored from a remote ICS feed (#160, FR-10, ADR-005).
--
-- "Subscription to remote ICS feeds (how most schools already publish timetables)." A subscribed
-- feed is a read-only mirrored calendar, refreshed on a schedule — the mirror model #157 set up
-- for Google (SSD §6.6), with a URL where Google has an account.
--
-- `source` gains 'ics'. Widening a check means dropping and re-adding it; every existing row
-- already satisfies the wider one, so nothing is lost (0008 did the same with a unique key).
--
-- `feed_url` is what the calendar mirrors; `feed_etag`/`feed_last_modified` make a refresh a
-- conditional GET, so an unchanged feed costs a `304`. `feed_last_modified` is text, not
-- timestamptz: it is the server's own `Last-Modified` header, sent back verbatim as
-- `If-Modified-Since`, never compared or displayed as an instant.
--
-- `feed_refreshed_at` is the last attempt, successful or not, and what the refresh loop
-- schedules from (a DB column, not process memory, for the reason 0007 gives for `pushed_at`).
-- `feed_error` is the last attempt's failure, `null` after a success. A failed refresh keeps the
-- last good events (#160 criterion 3) and records why here; `calendar` replicates with
-- `SELECT *` (infra/powersync/sync-streams.yaml), so the client can surface it without a new
-- endpoint (#165's "a failed account or feed is surfaced").
--
-- The last check keeps the two in step: a feed calendar always has a URL, nothing else has one.
--
-- No RLS change: `calendar`'s policy (0002) scopes by `owner_id` and covers new columns.
--
-- Additive. Signed off by all three developers (relayed by the owner, 2026-09-24).

alter table calendar
  drop constraint calendar_source_check;

alter table calendar
  add constraint calendar_source_check
  check (source in ('local', 'google', 'microsoft', 'caldav', 'ics'));

alter table calendar
  add column feed_url           text,
  add column feed_etag          text,
  add column feed_last_modified text,
  add column feed_refreshed_at  timestamptz,
  add column feed_error         text;

alter table calendar
  add constraint calendar_feed_url_iff_ics
  check ((source = 'ics') = (feed_url is not null));
