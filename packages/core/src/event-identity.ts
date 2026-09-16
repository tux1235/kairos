/**
 * Cross-provider event identity (ADR-009, SSD §7 Dev C P3: "cross-provider deduplication and
 * the event-identity rules that stop the same meeting appearing three times").
 *
 * The iCalendar `UID` (RFC 5545 §3.8.4.7) is the identity key: two candidate events sharing a
 * non-null `uid` are the same real-world meeting, whether one arrived as a provider's native
 * event, an iTip invite, or an ICS import (FR-8, FR-10). A `null` `uid` has no identity and is
 * never deduplicated against anything, including another `null` — guessing one here would bake
 * in a match nobody asked for, the same restraint `availability.ts` applies to all-day conflict
 * detection.
 *
 * This module only groups; it does not pick a winner within a group. That needs
 * account/calendar ownership context (which connection owns which calendar) that a pure
 * `packages/core` function is deliberately not given — it belongs to the sync layer (#157).
 */

export interface IdentifiableEvent {
  id: string;
  uid: string | null;
}

/**
 * Partitions `events` into groups that share a `uid`. A `null`-`uid` event is always its own
 * singleton group. Groups are ordered by each uid's (or null instance's) first occurrence in
 * `events`; members within a group keep their relative input order.
 */
export function groupByUid<T extends IdentifiableEvent>(events: readonly T[]): T[][] {
  const groups: T[][] = [];
  const byUid = new Map<string, T[]>();

  for (const event of events) {
    if (event.uid === null) {
      groups.push([event]);
      continue;
    }

    const existing = byUid.get(event.uid);
    if (existing) {
      existing.push(event);
    } else {
      const group: T[] = [event];
      byUid.set(event.uid, group);
      groups.push(group);
    }
  }

  return groups;
}
