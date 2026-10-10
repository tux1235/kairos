import type { EventStore, StoredEvent, StoredParticipant } from '@kairos/db';

/**
 * #486 (FR-8): a reply the user gave on the device to an event they were invited to, and the
 * provider has not had yet. The user's row is the one whose address is the connection's account
 * (`selfEmail`); a reply is its `rsvp_status`, and a new time its `proposed_*_utc`. Their row
 * changed after the calendar's last push (`updated_at` against `pushed_at`, 0025) means a reply
 * not yet sent; a row the same sync's pull wrote never counts.
 */
export interface PendingReply {
  event: StoredEvent;
  self: StoredParticipant;
  /** Every invitee of the event, the user among them. */
  participants: StoredParticipant[];
}

export function pendingReplies(
  events: StoredEvent[],
  participants: StoredParticipant[],
  pushedAt: string | null,
  pulledIds: Set<string>,
  selfEmail: string | null | undefined,
): PendingReply[] {
  if (!selfEmail) return [];
  const me = selfEmail.toLowerCase();
  const pending: PendingReply[] = [];
  for (const event of events) {
    if (pulledIds.has(event.id) || event.provider_event_id == null) continue;
    const invitees = participants.filter((p) => p.event_id === event.id);
    const self = invitees.find((p) => p.email.toLowerCase() === me);
    // Only an invitation: someone else organises it, and the user has said something.
    if (self === undefined || self.role === 'organiser' || self.rsvp_status === 'needs_action') {
      continue;
    }
    if (!invitees.some((p) => p.role === 'organiser')) continue;
    if (self.updated_at === undefined) continue;
    if (pushedAt !== null && Date.parse(self.updated_at) <= Date.parse(pushedAt)) continue;
    pending.push({ event, self, participants: invitees });
  }
  return pending;
}

/** Writes the outcome onto the user's row when it differs from what is there. */
export async function settleReply(
  eventStore: EventStore,
  self: StoredParticipant,
  error: string | null,
): Promise<void> {
  if ((self.reply_error ?? null) === error) return;
  await eventStore.recordReply(self.id, error);
}

/** Said plainly (FR-8): Google's API has no counter-proposal. */
export const GOOGLE_NO_PROPOSAL =
  'Google Calendar takes no proposed time from other apps; your reply was sent without it';

/** Said plainly (FR-8): iCloud replies aren't sent yet. */
export const CALDAV_NO_REPLY = 'Kairos can’t send a reply to an iCloud invitation yet';
