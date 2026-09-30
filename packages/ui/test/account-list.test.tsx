// @vitest-environment jsdom
/**
 * The connected calendar accounts (#165, FR-2): what each one brings, and a failed one stated.
 *
 * What is asserted is the part NFR-9 makes non-negotiable — a failed account says so in words and
 * offers the way out — and that every action names its account, so a screen reader hearing two
 * `Disconnect` buttons can tell them apart. The wiring to `/v1/connections` is
 * `apps/mobile/test/accounts-screen.test.tsx`'s.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { AccountList, accountsReading } from '../src/components/AccountList';
import type { AccountListItem, AccountListProps } from '../src/components/AccountList';
import { DisconnectSheet } from '../src/components/DisconnectSheet';

afterEach(cleanup);

const GOOGLE: AccountListItem = {
  id: 'a1',
  provider: 'google',
  status: 'active',
  email: 'maya@gmail.com',
  calendars: ['Work', 'Birthdays'],
};

function renderList(overrides: Partial<AccountListProps> = {}) {
  const props: AccountListProps = {
    accounts: [GOOGLE],
    busy: null,
    onSync: vi.fn(),
    onReconnect: vi.fn(),
    onDisconnect: vi.fn(),
    ...overrides,
  };
  renderBoard(<AccountList {...props} />);
  return props;
}

describe('AccountList', () => {
  it('leads with the address it is signed in as, then what it brings', () => {
    renderList();

    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
    expect(screen.getByText('Google · Work · Birthdays')).toBeTruthy();
  });

  it('falls back to the provider when the connection carries no address', () => {
    renderList({ accounts: [{ ...GOOGLE, email: null }] });

    expect(screen.getByText('Google')).toBeTruthy();
    expect(screen.getByText('Work · Birthdays')).toBeTruthy();
  });

  it('tells two accounts on one provider apart, on the row and on every control', () => {
    renderList({
      accounts: [
        GOOGLE,
        { ...GOOGLE, id: 'a2', email: 'maya.work@company.com', calendars: ['Rota'] },
      ],
    });

    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
    expect(screen.getByText('maya.work@company.com')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disconnect maya@gmail.com' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disconnect maya.work@company.com' })).toBeTruthy();
  });

  it('names the provider on the controls of accounts that share one address (#295)', () => {
    // One address signed in to Google, Outlook and iCloud: the rows differ on screen by their
    // `Google ·` reading, and to a screen reader only if the controls say so too.
    renderList({
      accounts: [
        GOOGLE,
        { ...GOOGLE, id: 'a2', provider: 'microsoft', calendars: ['Calendar'] },
        { ...GOOGLE, id: 'a3', provider: 'caldav', status: 'reauth_required', calendars: [] },
        { ...GOOGLE, id: 'a4', email: 'maya.work@company.com' },
      ],
    });

    expect(screen.getByRole('button', { name: 'Sync Google maya@gmail.com now' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disconnect Outlook maya@gmail.com' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reconnect iCloud maya@gmail.com' })).toBeTruthy();
    // An address used once keeps the name it had.
    expect(screen.getByRole('button', { name: 'Sync maya.work@company.com now' })).toBeTruthy();
  });

  it('says so when an account has brought no calendars yet', () => {
    renderList({ accounts: [{ ...GOOGLE, calendars: [] }] });

    expect(screen.getByText('Google · No calendars yet')).toBeTruthy();
  });

  it('syncs and disconnects the account it names', () => {
    const props = renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Sync maya@gmail.com now' }));
    expect(props.onSync).toHaveBeenCalledWith('a1');

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect maya@gmail.com' }));
    expect(props.onDisconnect).toHaveBeenCalledWith('a1');
  });

  it('draws sync and disconnect as marks, and keeps Reconnect a word (the icons pass)', () => {
    renderList({
      accounts: [GOOGLE, { ...GOOGLE, id: 'a2', email: 'b@x.com', status: 'reauth_required' }],
    });
    expect(screen.getByRole('button', { name: 'Sync maya@gmail.com now' }).textContent).toBe('');
    expect(screen.getByRole('button', { name: 'Disconnect maya@gmail.com' }).textContent).toBe('');
    expect(screen.getByRole('button', { name: 'Reconnect b@x.com' }).textContent).toBe('Reconnect');
  });

  it('states an account that needs signing in again, in words and in danger ink, and offers it', () => {
    const props = renderList({ accounts: [{ ...GOOGLE, status: 'reauth_required' }] });

    const reading = screen.getByText('Sign in again to keep syncing');
    expect(getComputedStyle(reading).color).toBe(rgb(day.danger));
    expect(screen.queryByRole('button', { name: 'Sync maya@gmail.com now' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reconnect maya@gmail.com' }));
    expect(props.onReconnect).toHaveBeenCalledWith('a1');
  });

  it('states an account whose sync failed, and offers to try again', () => {
    const props = renderList({ accounts: [{ ...GOOGLE, status: 'error' }] });

    expect(screen.getByText('Last sync failed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sync maya@gmail.com now' }));
    expect(props.onSync).toHaveBeenCalledWith('a1');
  });

  it('holds the account being worked on still, so it is not pressed twice', () => {
    renderList({ busy: 'a1' });

    const sync = screen.getByRole('button', { name: 'Sync maya@gmail.com now' });
    expect(sync.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('accountsReading', () => {
  it('reads none, the providers, or the one that needs attention', () => {
    expect(accountsReading([])).toBe('None connected');
    expect(accountsReading([GOOGLE])).toBe('Google');
    expect(accountsReading([GOOGLE, { ...GOOGLE, id: 'a2', status: 'error' }])).toBe(
      'Google needs attention',
    );
  });
});

describe('DisconnectSheet', () => {
  it('says what disconnecting does, and does it only on its own press', () => {
    const onConfirm = vi.fn();
    const onDismiss = vi.fn();
    renderBoard(
      <DisconnectSheet
        provider="google"
        email="maya@gmail.com"
        onConfirm={onConfirm}
        onDismiss={onDismiss}
        visible
      />,
    );

    // #212 deletes the mirrored calendars; the sentence that promised they would stay was
    // written before the server stopped keeping them.
    expect(
      screen.getByText(
        /maya@gmail\.com stops syncing with Kairos, and the calendars it brought are removed/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Nothing is deleted from Google/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();

    const action = screen.getByRole('button', { name: 'Disconnect Google' });
    expect(getComputedStyle(action).borderTopColor).toBe(rgb(day.danger));
    fireEvent.click(action);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
