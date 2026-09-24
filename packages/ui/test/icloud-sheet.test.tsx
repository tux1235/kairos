// @vitest-environment jsdom
/**
 * Connecting iCloud (#158, FR-2): an Apple ID and an app-specific password, since iCloud has no
 * sign-in page an app can send someone to.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { ICloudSheet } from '../src/components/ICloudSheet';

afterEach(cleanup);

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    appleId: null,
    busy: false,
    error: null,
    onConnect: vi.fn(),
    onGetPassword: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<ICloudSheet {...props} />);
  return props;
}

const connect = () => screen.getByRole('button', { name: 'Connect iCloud' });

describe('the iCloud sheet', () => {
  it('says the password is not the Apple ID’s own, and offers Apple’s page to make one', () => {
    const props = open();

    expect(screen.getByText(/not your Apple ID password/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make one at account.apple.com' }));
    expect(props.onGetPassword).toHaveBeenCalled();
  });

  it('holds Connect until there is both an Apple ID and a password', () => {
    open();
    expect(connect().getAttribute('aria-disabled')).toBe('true');

    fireEvent.change(screen.getByLabelText('Apple ID'), { target: { value: 'maya@icloud.com' } });
    expect(connect().getAttribute('aria-disabled')).toBe('true');

    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'abcd-efgh-ijkl-mnop' },
    });
    expect(connect().getAttribute('aria-disabled')).not.toBe('true');
  });

  it('hands back the Apple ID, less the space around it, and the password as typed', () => {
    const props = open();

    fireEvent.change(screen.getByLabelText('Apple ID'), {
      target: { value: '  maya@icloud.com ' },
    });
    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'abcd-efgh-ijkl-mnop' },
    });
    fireEvent.click(connect());

    expect(props.onConnect).toHaveBeenCalledWith('maya@icloud.com', 'abcd-efgh-ijkl-mnop');
  });

  it('reconnects the account it was opened for, with its Apple ID already filled in', () => {
    const props = open({ appleId: 'maya@icloud.com' });

    expect((screen.getByLabelText('Apple ID') as HTMLInputElement).value).toBe('maya@icloud.com');
    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'abcd-efgh-ijkl-mnop' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect iCloud' }));

    expect(props.onConnect).toHaveBeenCalledWith('maya@icloud.com', 'abcd-efgh-ijkl-mnop');
  });

  it('states a refusal in the sheet, where the fields that fix it are', () => {
    open({ error: 'iCloud didn’t accept that password.' });

    expect(screen.getByText('iCloud didn’t accept that password.')).toBeTruthy();
  });

  it('is not pressed twice while it is connecting', () => {
    open({ busy: true, appleId: 'maya@icloud.com' });
    fireEvent.change(screen.getByLabelText('App-specific password'), {
      target: { value: 'abcd-efgh-ijkl-mnop' },
    });

    expect(
      screen.getByRole('button', { name: 'Reconnect iCloud' }).getAttribute('aria-disabled'),
    ).toBe('true');
  });
});
