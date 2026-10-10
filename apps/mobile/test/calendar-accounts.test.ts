/**
 * Where a calendar came from, in words (#250, FR-2, NFR-6).
 *
 * The client never sees `account_connection` — it carries OAuth tokens and is deliberately left
 * out of every sync stream (`infra/powersync/sync-streams.yaml`). All a replicated calendar row
 * carries is `account_connection_id`, which is a uuid and not something to put on screen. The
 * addresses come from `/v1/connections`, which is why this is a join the client has to make.
 */
import { describe, expect, it } from 'vitest';
import type { AccountListItem } from '@kairos/ui';
import {
  calendarAccount,
  calendarProvider,
  canInvite,
  invitationFor,
} from '../src/calendar-accounts';

const ACCOUNTS: AccountListItem[] = [
  { id: 'a1', provider: 'google', status: 'active', email: 'maya@gmail.com', calendars: [] },
  {
    id: 'a2',
    provider: 'google',
    status: 'active',
    email: 'maya.work@company.com',
    calendars: [],
  },
  { id: 'a3', provider: 'caldav', status: 'active', email: null, calendars: [] },
  { id: 'a4', provider: 'microsoft', status: 'active', email: 'maya@outlook.com', calendars: [] },
];

describe('calendarAccount', () => {
  it('names a mirrored calendar by the address its account is signed in as', () => {
    expect(calendarAccount({ connectionId: 'a2' }, ACCOUNTS)).toBe('maya.work@company.com');
  });

  it('calls the account’s own calendar Kairos, which is where it lives and nowhere else', () => {
    expect(calendarAccount({}, ACCOUNTS)).toBe('Kairos');
  });

  // The same fallback `AccountList` takes: a connection made before `0008` carries no address,
  // and a provider like iCloud has none of its own to give (#158).
  it('falls back to the provider for an account with no address', () => {
    expect(calendarAccount({ connectionId: 'a3' }, ACCOUNTS)).toBe('iCloud');
  });

  // Signed out, or before `/v1/connections` has answered. Saying `Kairos` would be a lie — the
  // calendar plainly belongs to an account — and inventing a provider would be a guess. Nothing
  // is drawn until the answer arrives, and then it is.
  it('says nothing about a connection it has not been told about yet', () => {
    expect(calendarAccount({ connectionId: 'a9' }, ACCOUNTS)).toBeNull();
    expect(calendarAccount({ connectionId: 'a1' }, [])).toBeNull();
  });
});

describe('calendarProvider (#385)', () => {
  it('names the provider a mirrored calendar comes from, Apple for iCloud', () => {
    expect(calendarProvider({ connectionId: 'a1' }, ACCOUNTS)).toBe('Google');
    expect(calendarProvider({ connectionId: 'a3' }, ACCOUNTS)).toBe('Apple');
  });

  it('says nothing for a calendar Kairos holds, or an account it has not been told about', () => {
    expect(calendarProvider({}, ACCOUNTS)).toBeNull();
    expect(calendarProvider({ connectionId: 'a9' }, ACCOUNTS)).toBeNull();
  });
});

describe('canInvite (FR-8, #308)', () => {
  const google = { connectionId: 'a1', writable: true };

  it('is true for a writable calendar mirrored from a Google account, which sends the invitation', () => {
    expect(canInvite(google, ACCOUNTS, undefined)).toBe(true);
  });

  it('is true when the organiser is that account itself, whatever the case of its address', () => {
    expect(canInvite(google, ACCOUNTS, 'Maya@Gmail.com')).toBe(true);
  });

  it('is false on somebody else’s meeting, which only its organiser can invite to', () => {
    expect(canInvite(google, ACCOUNTS, 'boss@company.com')).toBe(false);
  });

  it('is false for the account’s own calendar and for iCloud, which have nothing to send it (#161)', () => {
    expect(canInvite({ writable: true }, ACCOUNTS, undefined)).toBe(false);
    expect(canInvite({ connectionId: 'a3', writable: true }, ACCOUNTS, undefined)).toBe(false);
  });

  it('is false for a calendar the provider only lets us read', () => {
    expect(canInvite({ ...google, writable: false }, ACCOUNTS, undefined)).toBe(false);
  });

  it('is false while the accounts have not answered, rather than a guess', () => {
    expect(canInvite(google, [], undefined)).toBe(false);
  });

  it('is false with no calendar known at all', () => {
    expect(canInvite(undefined, ACCOUNTS, undefined)).toBe(false);
  });
});

describe('invitationFor (#583)', () => {
  const google = { connectionId: 'a1', writable: true };
  const meeting = {
    organiser: 'boss@company.com',
    invitees: [
      { email: 'ana@example.com', rsvp: 'accepted' as const },
      { email: 'maya@gmail.com', rsvp: 'needs_action' as const },
    ],
  };

  it('is this account’s own row on somebody else’s meeting, whatever the case', () => {
    expect(invitationFor(google, ACCOUNTS, meeting)).toEqual({
      email: 'maya@gmail.com',
      rsvp: 'needs_action',
      canPropose: false,
    });
    expect(
      invitationFor(google, ACCOUNTS, { ...meeting, organiser: 'Boss@Company.com' })?.email,
    ).toBe('maya@gmail.com');
  });

  it('carries the last reply’s error and proposal', () => {
    const replied = {
      ...meeting,
      invitees: [
        {
          email: 'maya@gmail.com',
          rsvp: 'tentative' as const,
          error: 'Not sent.',
          proposed: { startMs: 1, endMs: 2 },
        },
      ],
    };
    expect(invitationFor(google, ACCOUNTS, replied)).toMatchObject({
      error: 'Not sent.',
      proposed: { startMs: 1, endMs: 2 },
    });
  });

  it('can propose a new time only through Outlook, the one provider that takes it', () => {
    const outlook = {
      ...meeting,
      invitees: [{ email: 'maya@outlook.com', rsvp: 'needs_action' as const }],
    };
    expect(
      invitationFor({ connectionId: 'a4', writable: true }, ACCOUNTS, outlook)?.canPropose,
    ).toBe(true);
  });

  it('is none on an event this account organises, or made in Kairos', () => {
    expect(invitationFor(google, ACCOUNTS, { ...meeting, organiser: 'maya@gmail.com' })).toBeNull();
    expect(invitationFor(google, ACCOUNTS, { invitees: meeting.invitees })).toBeNull();
  });

  it('is none where this account is not on the list, or the accounts have not answered', () => {
    expect(
      invitationFor(google, ACCOUNTS, { ...meeting, invitees: [meeting.invitees[0]!] }),
    ).toBeNull();
    expect(invitationFor(google, [], meeting)).toBeNull();
  });

  it('is none on a calendar Kairos can only read, or one with nobody to send the reply', () => {
    expect(invitationFor({ ...google, writable: false }, ACCOUNTS, meeting)).toBeNull();
    expect(invitationFor({ writable: true }, ACCOUNTS, meeting)).toBeNull();
    expect(invitationFor({ connectionId: 'a3', writable: true }, ACCOUNTS, meeting)).toBeNull();
  });
});
