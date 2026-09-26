/**
 * The people an event invites (FR-8, #308): who they are, and what the list does as it is edited.
 *
 * An invitee is an address and a reply. The address is the person's own words, but not a name —
 * it is where an invitation goes — so it is kept the way mail treats it: trimmed, one of each
 * ignoring case. The reply is the provider's to set (#161); the editor only ever adds someone as
 * awaiting one.
 */
import { describe, expect, it } from 'vitest';
import {
  addInvitee,
  describeInvitees,
  inviteesIn,
  invitingRows,
  removeInvitee,
  replyWord,
  summariseInvitees,
} from '../src/calendar/invitees';
import type { Invitee } from '../src/calendar/invitees';

const ana: Invitee = { email: 'ana@example.com', rsvp: 'accepted' };

describe('adding someone', () => {
  it('adds a new address as awaiting a reply, trimmed and lower-cased', () => {
    expect(addInvitee([ana], '  Ben@Example.COM ')).toEqual({
      invitees: [ana, { email: 'ben@example.com', rsvp: 'needs_action' }],
    });
  });

  it('adds nothing, and says nothing, for an empty field', () => {
    expect(addInvitee([ana], '   ')).toEqual({ invitees: [ana] });
  });

  it('adds nothing for an address already on the list, whatever its case, and keeps its reply', () => {
    const result = addInvitee([ana], 'ANA@example.com');

    expect(result).toEqual({ invitees: [ana] });
  });

  it('refuses what is not an address, and says why in a sentence', () => {
    expect(addInvitee([ana], 'ben@example')).toEqual({
      refused: '“ben@example” isn’t a complete email address.',
    });
    expect(addInvitee([ana], 'ben example.com')).toEqual({
      refused: '“ben example.com” isn’t a complete email address.',
    });
  });

  it('hands back the same list when nothing changed, so a render is not spent on it', () => {
    const invitees = [ana];

    const result = addInvitee(invitees, 'ana@example.com');

    expect('invitees' in result && result.invitees).toBe(invitees);
  });
});

describe('removing someone', () => {
  it('removes them by address, ignoring case', () => {
    const ben: Invitee = { email: 'ben@example.com', rsvp: 'needs_action' };

    expect(removeInvitee([ana, ben], 'ANA@example.com')).toEqual([ben]);
  });
});

describe('what a reply is called', () => {
  it('says each of the four in the words the organiser sees at Google and Outlook', () => {
    expect(replyWord('needs_action')).toBe('Awaiting');
    expect(replyWord('accepted')).toBe('Accepted');
    expect(replyWord('declined')).toBe('Declined');
    expect(replyWord('tentative')).toBe('Maybe');
  });
});

describe('the Invitees row, closed', () => {
  const ben: Invitee = { email: 'ben@example.com', rsvp: 'needs_action' };
  const cy: Invitee = { email: 'cy@example.com', rsvp: 'declined' };

  it('reads None, then a count, then how many accepted, in one line whatever the length', () => {
    expect(summariseInvitees([])).toBe('None');
    expect(summariseInvitees([ben])).toBe('1 person');
    expect(summariseInvitees([ben, cy])).toBe('2 people');
    expect(summariseInvitees([ana, ben, cy])).toBe('3 people · 1 accepted');
  });

  it('says every address and its reply to a screen reader, which a count leaves out', () => {
    expect(describeInvitees([])).toBe('None');
    expect(describeInvitees([ana, ben])).toBe(
      'ana@example.com, accepted; ben@example.com, awaiting',
    );
  });
});

describe('the addresses the plane offers', () => {
  it('collects every address other events invite, once each, in alphabetical order', () => {
    const events = [
      { invitees: [{ email: 'cy@example.com', rsvp: 'accepted' as const }] },
      {},
      { invitees: [ana, { email: 'cy@example.com', rsvp: 'declined' as const }] },
    ];

    expect(inviteesIn(events)).toEqual(['ana@example.com', 'cy@example.com']);
  });

  it('lists this event’s people first, as added, then the rest it could invite', () => {
    const ben: Invitee = { email: 'ben@example.com', rsvp: 'needs_action' };

    expect(
      invitingRows([ben, ana], ['ana@example.com', 'cy@example.com', 'dora@example.com']),
    ).toEqual([
      { email: 'ben@example.com', invitee: ben },
      { email: 'ana@example.com', invitee: ana },
      { email: 'cy@example.com', invitee: null },
      { email: 'dora@example.com', invitee: null },
    ]);
  });
});
