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
  it('names an account by its provider and the calendars it brings', () => {
    renderList();

    expect(screen.getByText('Google')).toBeTruthy();
    expect(screen.getByText('Work · Birthdays')).toBeTruthy();
  });

  it('says so when an account has brought no calendars yet', () => {
    renderList({ accounts: [{ ...GOOGLE, calendars: [] }] });

    expect(screen.getByText('No calendars yet')).toBeTruthy();
  });

  it('syncs and disconnects the account it names', () => {
    const props = renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Sync Google now' }));
    expect(props.onSync).toHaveBeenCalledWith('a1');

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    expect(props.onDisconnect).toHaveBeenCalledWith('a1');
  });

  it('states an account that needs signing in again, in words and in danger ink, and offers it', () => {
    const props = renderList({ accounts: [{ ...GOOGLE, status: 'reauth_required' }] });

    const reading = screen.getByText('Sign in again to keep syncing');
    expect(getComputedStyle(reading).color).toBe(rgb(day.danger));
    expect(screen.queryByRole('button', { name: 'Sync Google now' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reconnect Google' }));
    expect(props.onReconnect).toHaveBeenCalledWith('a1');
  });

  it('states an account whose sync failed, and offers to try again', () => {
    const props = renderList({ accounts: [{ ...GOOGLE, status: 'error' }] });

    expect(screen.getByText('Last sync failed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sync Google now' }));
    expect(props.onSync).toHaveBeenCalledWith('a1');
  });

  it('holds the account being worked on still, so it is not pressed twice', () => {
    renderList({ busy: 'a1' });

    const sync = screen.getByRole('button', { name: 'Sync Google now' });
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
      <DisconnectSheet provider="google" onConfirm={onConfirm} onDismiss={onDismiss} visible />,
    );

    expect(screen.getByText(/stops syncing with this Google account/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();

    const action = screen.getByRole('button', { name: 'Disconnect Google' });
    expect(getComputedStyle(action).borderTopColor).toBe(rgb(day.danger));
    fireEvent.click(action);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
