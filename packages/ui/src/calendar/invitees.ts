/**
 * The people an event invites (FR-8, #308), as the editor holds them.
 *
 * An invitee is an address and a reply. The reply is the provider's (#161): Google sends the
 * invitation and reports each answer back through sync, so the editor only ever adds someone as
 * awaiting one and never changes an answer it was given.
 */

/** A reply as `participant.rsvp_status` spells it (`0001`). */
export type Rsvp = 'needs_action' | 'accepted' | 'declined' | 'tentative';

export interface Invitee {
  /** Where the invitation goes: trimmed and lower-cased, as `addInvitee` keeps it. */
  email: string;
  rsvp: Rsvp;
  /** On this account's own row (#583): the new time its reply proposed. */
  proposed?: { startMs: number; endMs: number };
  /** On this account's own row (#583): why its last reply didn't fully go (NFR-9). */
  error?: string;
}

/** This account's own row on an invitation it can answer (#583). */
export interface Invitation extends Invitee {
  /** Only Outlook takes a proposed time (#486); Google's API has no counter-proposal. */
  canPropose: boolean;
}

/** An answer this account can give: anything but awaiting one. */
export type Reply = Exclude<Rsvp, 'needs_action'>;

/**
 * The shape an address has to have before an invitation is worth sending to it — the same check
 * the sign-in sheet makes (`apps/mobile`'s `email-address.ts`). No lookup: a typo in a domain is
 * the provider's to bounce, and an offline phone must still be able to invite.
 */
const SHAPE = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/;

/**
 * Add what was typed to the list, or say why not.
 *
 * An empty field and an address already there change nothing and say nothing — the list the
 * caller holds comes back by identity. Anything not shaped like an address is refused with a
 * sentence rather than dropped, because a person who typed it meant somebody (NFR-9).
 */
export function addInvitee(
  invitees: readonly Invitee[],
  typed: string,
): { invitees: readonly Invitee[] } | { refused: string } {
  const address = typed.trim();
  if (address === '') return { invitees };
  if (!SHAPE.test(address)) return { refused: `“${address}” isn’t a complete email address.` };
  const email = address.toLowerCase();
  if (invitees.some((it) => it.email === email)) return { invitees };
  return { invitees: [...invitees, { email, rsvp: 'needs_action' }] };
}

/** The list without this address, ignoring case. */
export function removeInvitee(invitees: readonly Invitee[], email: string): Invitee[] {
  const key = email.toLowerCase();
  return invitees.filter((it) => it.email !== key);
}

/** A reply in the words the organiser sees at Google and Outlook. */
const REPLY: Record<Rsvp, string> = {
  needs_action: 'Awaiting',
  accepted: 'Accepted',
  declined: 'Declined',
  tentative: 'Maybe',
};

export function replyWord(rsvp: Rsvp): string {
  return REPLY[rsvp];
}

/**
 * The Invitees row's reading: `None`, `1 person`, `3 people · 1 accepted`.
 *
 * A count rather than the addresses, so it stays one line at 390dp however many are invited — an
 * address list would truncate after the first and never show a reply. How many accepted is the
 * one thing an organiser opens the event to find out, so it is on the row itself.
 */
export function summariseInvitees(invitees: readonly Invitee[]): string {
  if (invitees.length === 0) return 'None';
  const count = invitees.length === 1 ? '1 person' : `${invitees.length} people`;
  const accepted = invitees.filter((it) => it.rsvp === 'accepted').length;
  return accepted === 0 ? count : `${count} · ${accepted} accepted`;
}

/** What a screen reader hears for the row: every address with its reply, which the count omits. */
export function describeInvitees(invitees: readonly Invitee[]): string {
  if (invitees.length === 0) return 'None';
  return invitees.map((it) => `${it.email}, ${replyWord(it.rsvp).toLowerCase()}`).join('; ');
}

/** Every address the events invite, once each, alphabetically — what the plane offers. */
export function inviteesIn(events: readonly { invitees?: readonly Invitee[] }[]): string[] {
  const emails = new Set(events.flatMap((event) => event.invitees ?? []).map((it) => it.email));
  return [...emails].sort((a, b) => a.localeCompare(b));
}

/**
 * The plane's rows: this event's people first, in the order they were added, then every other
 * address it could invite. `invitee` is `null` for one it does not invite.
 */
export function invitingRows(
  invitees: readonly Invitee[],
  known: readonly string[],
): { email: string; invitee: Invitee | null }[] {
  const invited = new Set(invitees.map((it) => it.email));
  return [
    ...invitees.map((invitee) => ({ email: invitee.email, invitee })),
    ...known.filter((email) => !invited.has(email)).map((email) => ({ email, invitee: null })),
  ];
}
