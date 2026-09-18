-- 0006_event_uid_colour_tags — ADR-009 decision 2 and ADR-010 decisions 1-2 on the event row.
--
-- Three columns, one migration (#189's own call, per ADR-009's and ADR-010's "Dev B" consequences
-- naming the same lineage): none of the three interact, and each is independently additive.
--
-- ADR-009 (cross-provider event identity): `uid text`, nullable. The iCalendar UID is the
-- cross-provider identity key `packages/core`'s `groupByUid` (#174, merged) groups candidate
-- events by. A provider sync (#157/#158) writes the provider's own UID; ICS import
-- (`services/integrations/src/ics-import.ts`) writes the VEVENT's UID instead of discarding it; a
-- locally-created event stays `null` until something exports or invites it. Not user-facing (ADR-
-- 009's own "Dev A: no client change") — no openapi.yaml change accompanies this column.
--
-- ADR-010 (per-event colour and tags): `colour text`, nullable, the same hex check
-- `calendar.colour` already has (0001_init.sql) — `null` means the event is drawn in its
-- calendar's colour. `tags text[] not null default '{}'`, ADR-010 decision 2 ("not a `tag`
-- table"). Both are already on the contract (`openapi.yaml`'s Event/EventInput/EventPatch, #188,
-- merged) and unblock #164's per-event sync once this migration signs off and applies live.
--
-- No element of `tags` may be null or the empty string (ADR-010: "the server refuses only a null
-- or empty tag") — the same array_position(..., null) technique 0005 used for `alerts`, plus one
-- more check for the empty-string case a plain not-null array constraint would still let through.
--
-- PowerSync's owned_calendar stream (infra/powersync/sync-streams.yaml) selects `event` with
-- `SELECT *`, so all three columns replicate without a sync-streams change — verified against the
-- same reasoning 0005's header comment already recorded for `alerts`/`alarm`.
--
-- Additive. Needs all three developers' sign-off on the PR before merge (CLAUDE.md §2) and is not
-- applied live until then — see PROJECT.md.

alter table event
  add column uid    text,
  add column colour text check (colour ~ '^#[0-9a-fA-F]{6}$'),
  add column tags    text[] not null default '{}',
  add constraint event_tags_no_null_or_empty check (
    array_position(tags, null) is null
    and array_position(tags, '') is null
  );
