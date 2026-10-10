-- 0025_participant_reply — an invitee's reply, sent from Kairos (#486, FR-8, D-5, NFR-9).
--
-- A user invited to an event replies by writing their own `participant` row on the device:
-- `rsvp_status` (accepted, declined, tentative) and, for a new time, `proposed_start_utc` and
-- `proposed_end_utc` (0012's columns, until now read only from Outlook). Their row is the one
-- whose address is their connection's account. The write syncs up like any other (offline it
-- waits in the device's queue), and the sync sweep sends it to the provider as the user's reply.
--
-- `updated_at` is how the sweep finds a reply it has not sent: newer than the calendar's
-- `pushed_at`, the watermark `event` (0007) and `event_exception` (0010) already use, bumped by
-- 0007's `set_updated_at()` on every update. A row made before this column takes its
-- `created_at`, so no reply given before Kairos could send one is sent again now.
--
-- `reply_error` says why the provider did not take the last reply, or `null` when it did (NFR-9:
-- a refused reply is stated, not silent). The sweep writes it; the device shows it.
--
-- RLS is unchanged: the calendar's owner may already update the row (0002), and 0003's trigger
-- lets the sweep change only the reply columns.
--
-- Additive.

alter table participant
  add column updated_at   timestamptz,
  add column reply_error  text;

update participant set updated_at = created_at;

alter table participant
  alter column updated_at set default now(),
  alter column updated_at set not null;

create trigger participant_set_updated_at
  before update on participant
  for each row
  execute function set_updated_at();
