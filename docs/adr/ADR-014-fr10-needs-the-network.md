# ADR-014 — ICS import, export and feeds need the network; NFR-2 says so

- **Status:** Accepted 2026-09-24
- **Date:** 2026-09-24
- **Deciders:** all three — Dev A (`matija-tusek`) proposed option 1 on #241; Dev B and Dev C
  agreed, relayed by the owner in the assistant session that wrote this
- **Related:** FR-10 (import/export), NFR-2 (offline-first), ADR-001, ADR-004, ADR-005; #72,
  #159, #160, #205, #223, #241; SSD §4, §6

## Context

NFR-2 reads "Every read and write works with the network disabled." FR-10's ICS import and
export do not. Both codecs live in `services/integrations` (`ics-export.ts`, `ics-import.ts`)
behind `GET /v1/calendars/:id/ics` and `POST /v1/calendars/:id/import`, and
`apps/mobile/src/ics-transfer.ts` only calls them. An imported event reaches the phone by
replicating back. With no network the app says _"Kairos can't reach your account right now, so
nothing was exported."_ (or _imported_), which is honest, but the SSD never states the exception.

This was found during #72's device pass on 2026-09-21. SSD §7.2 puts "ICS import/export & feeds"
in Dev B's column, so the codecs went to the server and the client followed. Feed subscription
(#160) needs the network by nature.

Three options were put on #241: carve FR-10 out of NFR-2, move the codecs into `packages/core`,
or export offline from local rows and keep import on the server.

## Decision

1. **FR-10's ICS import, export and feed subscription are exempt from NFR-2**, and SSD §4's
   NFR-2 row says so. Each fails with a message that names the network and changes nothing.
2. **The codecs stay in `services/integrations`, and only there.** There is one ICS
   implementation, shared by import, export, feeds and provider sync.
3. **Full data export (FR-10's last clause) is not decided here.** It is not built. Whoever builds
   it decides whether it runs offline, and records that against this ADR.

## Why

- **One codec to keep RFC 5545-correct.** Export only recently learned to carry moved and
  cancelled occurrences (#205, #223, #159). A second writer on the client would have to repeat
  that work and could drift from the server's during P3's two-week soak, where "no lost or
  duplicate events" is the exit test.
- **The client-side options don't cover the web client.** It has no PowerSync-backed SQLite to
  export from (ADR-001, ADR-004), so the gap would come back there.
- **Nothing in P3's exit needs it**, and no user has asked to export offline.

## Trade-offs accepted

- A user with no network cannot get an `.ics` of their own calendar out of Kairos, and cannot
  import one. The data is still on the device and still readable in the app. Only the file
  transfer waits for the network.
- SSD §6's "the local SQLite database is the source of truth for the UI" does not hold for
  these three actions. They are file transfers, not UI reads or writes.

## Revisit condition

Any one of these:

- the responsive web client ships (ADR-004) and needs its own export story anyway;
- a real user reports needing to export or import with no network;
- full data export is built and is made to run offline, which would give export a client-side
  writer.

Option 3 (export offline, import on the server) is the first thing to reach for. It is filed as
`phase:P8+` work, not P3.

## Consequences

- SSD §4, NFR-2 amended, with a pointer here.
- #241 closes against this ADR. No code changes: the offline messages already shipped with #72.
- #163's build 15 pass gains one check. With the API stopped, `Export a calendar` and
  `Import a calendar` each say Kairos can't reach the account, and nothing changes.
