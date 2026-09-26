# ADR-015 — A local delete reaches the provider through a tombstone

- **Status:** Accepted 2026-09-26
- **Date:** 2026-09-26
- **Deciders:** all three — Dev B proposed on #285; Dev A and Dev C agreed, relayed by the owner
  in the assistant session that wrote this
- **Related:** FR-2, FR-8, SSD §6.4, §6.6; ADR-002, ADR-009, ADR-012; #285, #161; migration `0012`

## Context

A mirrored event deleted in Kairos was never deleted at Google, Outlook or iCloud. The client
deletes over PowerSync, straight into Postgres, so no request passes through `services/api`, and
once the row is gone nothing records that it existed. The event came back: at the next full sync
for Google and iCloud, and at the very next sync for Outlook, which lists a calendar whole every
time. The same held for putting one occurrence back to its series (deleting an
`event_exception`). P3's exit requires a soak with "no lost or duplicate events", so this cannot
stay open.

## Decision

1. **Delete triggers on `event` and `event_exception` write a `provider_tombstone`** when the
   deleted row (or, for an occurrence, its series) has a `provider_event_id` and its calendar has
   an account. The tombstone carries what the provider needs: the calendar, the provider's id,
   the etag, and for an occurrence its series, `recurrence_id` and instance id.
2. **The sync's own deletes leave none.** A pull deletes a row because the provider already
   deleted it; it calls `delete_mirrored_event`/`delete_mirrored_exception`, which set a
   transaction-local `kairos.mirrored_delete` that the triggers check. A calendar's cascade
   (disconnect, a calendar gone at the provider) leaves none because the calendar is already gone
   when the triggers run.
3. **The sync drains a calendar's tombstones before it pulls it.** A delete is sent as a delete;
   an occurrence put back is sent as that instance reset to the series (Google, Outlook) or the
   series written whole (CalDAV). Gone already is success. A lasting refusal (`4xx`, a moved
   copy's `412`) drops the tombstone and the provider's copy stands (SSD §6.6). A transient
   failure keeps it, and that calendar skips this sync, so the pull cannot re-import what was
   deleted meanwhile.
4. **Tombstones are server-only.** Not replicated; the client never reads them.

## Why

- **A trigger is the only place every delete passes through.** PowerSync writes, REST deletes and
  whatever comes next all end in Postgres; a delete endpoint would miss the first.
- **A transaction-local flag rather than a column or a role check.** `Sync now` runs with the
  caller's own token, so the role cannot tell a sync from a user. Setting a column before deleting
  would take two requests per delete and leave a window.
- **Draining before the pull** is what keeps Outlook's full listing from undoing the delete.

## Trade-offs accepted

- **Outlook cannot restore an occurrence it cancelled.** Graph deletes the instance, and there is
  nothing to put back. That tombstone is dropped and logged; the occurrence stays cancelled there.
- **Putting an occurrence back in Outlook, or deleting a meeting, sends attendees an update**, as
  any organiser's change does.
- **A calendar with a tombstone the provider can't take yet stops syncing until it can.** A
  provider outage already stops that calendar's sync, so this adds no new failure mode.
- **Two functions sit in `public`, callable by any signed-in user.** They are `security invoker`
  and delete only what RLS already lets the caller delete; the only thing they add is skipping the
  tombstone, which only affects the caller's own provider.

## Revisit condition

A soak duplicate or loss traced to a delete (a tombstone missing, or a pull deleting a row the
user still had) → revisit decision 2. If the sync moves out of `services/api` into a worker
(PROJECT.md debt), the drain goes with it unchanged.

## Consequences

- **Dev B:** migration `0012`; `EventStore` gains `deleteMirroredEvent`, `deleteMirroredException`,
  `listTombstones`, `deleteTombstone`; every provider module's own deletes use the mirrored ones;
  `syncConnection` drains before it pulls.
- **Dev A:** nothing to change for deletes — a delete in the app now reaches the provider.
- **Dev C:** none.
- SSD §6.4 lists `provider_tombstone`.
