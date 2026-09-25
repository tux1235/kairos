/**
 * A calendar removed at its provider (#275, FR-2, NFR-9).
 *
 * The server deletes a mirrored calendar, and its events with it, once the provider no longer
 * lists it (#235, `pruneProviderCalendars`). On the phone that arrives as rows PowerSync takes
 * away, which on their own say nothing about why. What is pinned down here: which of the
 * vanished calendars went at the provider, and the sentence that says so.
 */
import { describe, expect, it } from 'vitest';
import type { AccountConnection } from '../src/connections';
import { removedAtProvider, removedAtProviderNotice } from '../src/provider-calendars-gone';

const GOOGLE: AccountConnection = {
  id: 'a1',
  provider: 'google',
  status: 'active',
  account_email: 'maya@gmail.com',
  created_at: '2026-09-18T10:00:00Z',
};
const ICLOUD: AccountConnection = { ...GOOGLE, id: 'a2', provider: 'caldav' };

const work = { id: 'c1', name: 'Work', connectionId: 'a1' };
const family = { id: 'c2', name: 'Family', connectionId: 'a1' };
const home = { id: 'c3', name: 'Home', connectionId: 'a2' };

describe('removedAtProvider', () => {
  it('finds a calendar that went while its account is still connected', () => {
    expect(removedAtProvider([work, family], [family], [GOOGLE])).toEqual([work]);
  });

  it('finds nothing when every calendar is still there, or one arrived', () => {
    expect(removedAtProvider([work], [work, family], [GOOGLE])).toEqual([]);
  });

  it('leaves out a disconnected account’s calendars, which went on purpose', () => {
    // Disconnecting marks the connection revoked before it deletes the calendars, so a list read
    // after the delete names it revoked — from this phone or any other.
    const revoked: AccountConnection = { ...GOOGLE, status: 'revoked' };
    expect(removedAtProvider([work, family], [], [revoked])).toEqual([]);
  });

  it('leaves out an account the list no longer has at all', () => {
    expect(removedAtProvider([work], [], [])).toEqual([]);
  });

  it('leaves out an account that needs reconnecting, whose sync did not run', () => {
    expect(removedAtProvider([work], [], [{ ...GOOGLE, status: 'reauth_required' }])).toEqual([]);
  });
});

describe('removedAtProviderNotice', () => {
  it('names the calendar and the provider, and what went with it', () => {
    expect(removedAtProviderNotice([work], [GOOGLE])).toBe(
      'Work is no longer in your Google account, so Kairos removed it and its events.',
    );
  });

  it('names several from one account together', () => {
    expect(removedAtProviderNotice([work, family], [GOOGLE])).toBe(
      'Work and Family are no longer in your Google account, so Kairos removed them and their events.',
    );
  });

  it('says each account’s in its own sentence', () => {
    expect(removedAtProviderNotice([work, home], [GOOGLE, ICLOUD])).toBe(
      'Work is no longer in your Google account, so Kairos removed it and its events. ' +
        'Home is no longer in your iCloud account, so Kairos removed it and its events.',
    );
  });

  it('lists three or more the way a sentence does', () => {
    const extra = { id: 'c4', name: 'Gym', connectionId: 'a1' };
    expect(removedAtProviderNotice([work, family, extra], [GOOGLE])).toMatch(
      /^Work, Family and Gym are no longer/,
    );
  });
});
