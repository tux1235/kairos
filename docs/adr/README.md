# Architecture decision records

One file per decision, numbered, never deleted. A superseded ADR stays and gains a
`Superseded by ADR-0NN` line — the reasoning that turned out to be wrong is the most useful
part of the record.

`PROJECT.md` links here; decisions do not live in `PROJECT.md` itself (SSD §11.1).

| ADR                                              | Decision                                                 | Status   |
| ------------------------------------------------ | -------------------------------------------------------- | -------- |
| [001](ADR-001-react-native-expo.md)              | React Native + Expo for the client                       | Accepted |
| [002](ADR-002-powersync-offline-sync.md)         | PowerSync over Postgres for offline-first sync           | Accepted |
| [003](ADR-003-p0-defers-client-scaffolding.md)   | P0 defers `expo init` to P1; P0 exit only partly met     | Closed   |
| [004](ADR-004-web-is-the-expo-router-target.md)  | `apps/web` is the Expo Router web target, not an app     | Accepted |
| [005](ADR-005-fr10-moves-to-p3.md)               | FR-10 import/export moves from P2 to P3                  | Accepted |
| [006](ADR-006-fr11-13-14-phases.md)              | FR-13 in P3, FR-14 in P5, FR-11 in P6                    | Accepted |
| [007](ADR-007-email-password-sign-in.md)         | FR-1 gains email + password sign-in                      | Accepted |
| [008](ADR-008-event-wire-semantics.md)           | All-day, overrides and reminders on the event row        | Accepted |
| [009](ADR-009-cross-provider-event-identity.md)  | iCalendar UID is the cross-provider identity key         | Accepted |
| [010](ADR-010-event-colour-and-tags.md)          | Per-event colour and tags as columns on `event`          | Accepted |
| [011](ADR-011-ci-minutes.md)                     | CI skips Markdown-only PRs; `main` re-verified weekly    | Accepted |
| [012](ADR-012-sync-conflict-record.md)           | `sync_conflict` table, replicated, for a provider win    | Accepted |
| [013](ADR-013-calendar-membership.md)            | Calendars are made in the app; an event names its own    | Accepted |
| [014](ADR-014-fr10-needs-the-network.md)         | ICS import, export and feeds are exempt from NFR-2       | Accepted |
| [015](ADR-015-provider-tombstones.md)            | A local delete reaches the provider via a tombstone      | Accepted |
| [016](ADR-016-p3-closes-without-the-soak.md)     | P3 closes without its two-week soak; P4 opens            | Accepted |
| [017](ADR-017-railway-is-dev-a.md)               | Railway is Dev A's                                       | Accepted |
| [018](ADR-018-publishing-moves-to-p5.md)         | The publishing flow moves from P4 to P5                  | Accepted |
| [019](ADR-019-renaming-a-calendar.md)            | FR-2 includes renaming a calendar the user made          | Accepted |
| [020](ADR-020-p4-exit-on-public-data.md)         | P4's exit is judged on a school from public data         | Accepted |
| [021](ADR-021-link-pages-are-expo-web-routes.md) | Public link pages are routes in the Expo web target      | Accepted |
| [022](ADR-022-task-fields-and-event-link.md)     | A task's fields, and a task on one occurrence            | Accepted |
| [023](ADR-023-published-schedule-feeds.md)       | A published schedule: one feed per job, named            | Accepted |
| [025](ADR-025-availability-links.md)             | Availability links: a link row, a slot bitmap            | Accepted |
| [026](ADR-026-free-busy-sharing.md)              | Sharing free/busy: consent by link, times only           | Accepted |
| [027](ADR-027-optional-attendance.md)            | Optional attendance, never traded for a preference       | Accepted |
| [028](ADR-028-task-groups.md)                    | Task groups: one per task, delete keeps the tasks        | Accepted |
| [029](ADR-029-draft-re-solvable-jobs.md)         | Draft jobs, edited and solved again in place             | Accepted |
| [030](ADR-030-invitation-email.md)               | Invitation email: Resend, plain text, a suppression list | Accepted |
| [031](ADR-031-feed-subscribers.md)               | Who a feed's subscribers are, and how they are told      | Accepted |
| [032](ADR-032-import-folds-obvious-repeats.md)   | Import folds obvious weekly and monthly repeats          | Accepted |
| [033](ADR-033-any-calendar-an-overlay.md)        | Any calendar can be an overlay, and back                 | Accepted |
| [034](ADR-034-entitlements.md)                   | Entitlements: one plan table, cached on the device       | Accepted |
| [035](ADR-035-no-screen-reader-support.md)       | No screen-reader support in v1.0                         | Accepted |
| [036](ADR-036-funnel-in-postgres.md)             | The conversion funnel is measured in Postgres            | Accepted |

## Writing one

Context → Decision → Why → Trade-offs accepted → Revisit condition → Consequences.

The **revisit condition** is the part people skip and the part that matters: name the
measurement or event that would make you change your mind, while you still have no stake in the
answer. ADR-001's is a frame rate on a named device.
