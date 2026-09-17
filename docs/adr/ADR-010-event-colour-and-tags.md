# ADR-010 — Per-event colour and tags

- **Status:** Accepted — proposed by Dev A on #164 (2026-09-16); Dev B and Dev C signed off
  2026-09-17, relayed by Dev A rather than given on GitHub
- **Date:** 2026-09-17
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §6.4, §10 P3; FR-13, FR-2, FR-10, NFR-6; ADR-006, ADR-008; #164

## Context

FR-13 asks for per-calendar and per-event colours, plus tags, and says colour "must survive sync
to external providers where possible". Per-calendar colour and visibility needed no schema change
(`calendar.colour` and `calendar.visible` already replicate) and are built. The per-event half
has nowhere to live: `event` has no colour column and there is no tag storage, and both sit on
frozen surfaces (`packages/db/migrations`, `openapi.yaml`).

The providers do not agree on either:

|                     | Event colour                                                           | Tags                                                                   |
| ------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Google**          | `colorId`: one of 11 fixed event colours, no arbitrary hex             | none; `extendedProperties.private` can carry them, invisible in its UI |
| **Microsoft Graph** | none of its own; an event takes the colour of its first category       | `categories: string[]`, mailbox-level categories with preset colours   |
| **CalDAV / iCloud** | RFC 7986 `COLOR` (a CSS colour name); Apple Calendar mostly ignores it | `CATEGORIES`                                                           |
| **ICS (FR-10)**     | RFC 7986 `COLOR`                                                       | `CATEGORIES`                                                           |

## Decision

1. **`event.colour text`, nullable, with the `^#[0-9a-fA-F]{6}$` check `calendar.colour` has.**
   `null` means the event is drawn in its calendar's colour. **The app offers a fixed palette, not
   a free colour picker** (answer 1 on #164); the palette is a design decision and goes through
   Impeccable.
2. **`event.tags text[] not null default '{}'`, not a `tag` table** (answer 2). The client keeps
   tags trimmed, non-empty and unique ignoring case; the server refuses only a null or empty tag.
   **Tags have no colour of their own** — an event's colour is the colour.
3. **Neither is in `override_payload`.** Colour and tags belong to the series; ADR-008's field
   list is unchanged.
4. **On Google, tags travel in `extendedProperties.private`** so they survive a round trip
   (answer 3); writing a colour to Google picks the nearest `colorId`, and a colour read from
   Google is stored as the palette's hex. On Outlook, an event with no Kairos colour takes its
   first category's colour when read.
5. **Colour is never the only signal (NFR-6).** Tags are drawn as words, and an event's
   accessibility label names its calendar and its tags.

## Why

1. **`null` is what every row means today.** No backfill, and changing a calendar's colour still
   reaches every event that has not chosen its own. Hex matches `calendar.colour` and does not tie
   the schema to one provider's palette; a small palette is what keeps the Google mapping honest.
2. **A list of names is what Outlook and ICS/CalDAV already are.** No new table means no new RLS
   policy, no new sync stream and no new PowerSync table — `sync-streams.yaml`'s `SELECT *` carries
   the column. A `tag` table would buy renaming in one place and coloured tags, and FR-13 asks for
   neither.
3. **A single occurrence with its own colour is rare**, and adding it later is an additive
   amendment to ADR-008's field list.
4. **Tags that vanish on a Google round trip are data loss** the user never agreed to; a private
   extended property costs nothing and is invisible in Google's UI.

## Trade-offs accepted

- Renaming a tag means rewriting every event that carries it; a tag cannot have a colour.
- A colour set in Kairos lands on Google as the nearest of 11 colours, so Google may show a
  slightly different hue than Kairos does.
- Tags are invisible in Google Calendar's own UI.
- One occurrence of a series cannot have its own colour or tags.

## Revisit condition

- Users ask to rename a tag everywhere at once, or to colour tags → a `tag` table (a new ADR
  superseding decision 2).
- The dogfood shows people wanting one week of a series in a different colour → add `colour` to
  ADR-008's override fields.

## Consequences

- **Dev C:** `openapi.yaml` gains `colour` (nullable hex) and `tags` (string array, default `[]`)
  on `Event`, `EventInput` and `EventPatch`; `EventOverride` is unchanged.
- **Dev B:** a migration adds the two columns (additive); provider mapping in #157/#158 per
  decision 4; ICS `COLOR` and `CATEGORIES` in the codecs alongside #159.
- **Dev A:** `schema.ts` and `mapping.ts` (and the connector, since `tags` replicates as JSON text
  like `alerts`), the palette and tags in the editor, colour and tags in every view, search
  matching tags — the visual layer through Impeccable.
- SSD §6.4 lists the new columns. Each change above needs all three signatures on its PR as usual.
