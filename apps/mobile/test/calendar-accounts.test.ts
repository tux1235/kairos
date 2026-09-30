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
import { calendarAccount, calendarProvider, canInvite } from '../src/calendar-accounts';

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
