// @vitest-environment jsdom
/**
 * The sign-in sheet (FR-1).
 *
 * What is checked here is the component's own argument: **two peer routes, neither of them the
 * plate**, and the three things the strip above the footer can be saying. The wiring — which
 * route a press actually reaches, and where the address is held — is tested where it lives, in
 * `apps/mobile/test/account-settings.test.tsx`.
 *
 * The states matter more than they look. A sheet that shows a stale "check your mail" beside a
 * failure, or that offers a loaded member as the recommended way in, would be wrong in ways no
 * type or lint catches.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { SignInSheet } from '../src/components/SignInSheet';

afterEach(cleanup);

interface Overrides {
  email?: string;
  sent?: boolean;
  busy?: boolean;
  error?: string | null;
  onSendLink?: () => void;
  onGoogle?: () => void;
  onDismiss?: () => void;
}

function renderSheet(overrides: Overrides = {}) {
  const props = {
    email: '',
    sent: false,
    busy: false,
    error: null,
    onSendLink: vi.fn(),
    onGoogle: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(
    <SignInSheet
      visible
      onDismiss={props.onDismiss}
      email={props.email}
      onEmailChange={() => {}}
      onSendLink={props.onSendLink}
      onGoogle={props.onGoogle}
      sent={props.sent}
      busy={props.busy}
      error={props.error}
    />,
  );
  return props;
}

const button = (name: string) => screen.getByRole('button', { name });

describe('SignInSheet', () => {
  it('offers both routes, and neither of them as the recommended one', () => {
    renderSheet({ email: 'dev@kairos.app' });

    const link = button('Send a sign-in link');
    const google = button('Continue with Google');
    // A loaded member would claim one route is the answer. Both are quiet, so neither does —
    // and the check is the ground, because that is the only thing telling the two apart.
    expect(getComputedStyle(link).backgroundColor).toBe(getComputedStyle(google).backgroundColor);
  });

  it('sends to the address it was given', () => {
    const props = renderSheet({ email: 'dev@kairos.app' });

    fireEvent.click(button('Send a sign-in link'));

    expect(props.onSendLink).toHaveBeenCalledTimes(1);
  });

  it('will not send a link with no address, and does not hold Google back for it', () => {
    renderSheet({ email: '   ' });

    expect(button('Send a sign-in link').getAttribute('aria-disabled')).toBe('true');
    expect(button('Continue with Google').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('stands both routes down while one of them is in flight', () => {
    renderSheet({ email: 'dev@kairos.app', busy: true });

    expect(button('Send a sign-in link').getAttribute('aria-disabled')).toBe('true');
    expect(button('Continue with Google').getAttribute('aria-disabled')).toBe('true');
  });

  it('says where a sent link went, and offers to send it again', () => {
    const props = renderSheet({ email: 'dev@kairos.app', sent: true });

    expect(screen.getByText(/on its way to dev@kairos\.app/)).toBeTruthy();

    fireEvent.click(button('Send again'));
    expect(props.onSendLink).toHaveBeenCalledTimes(1);
  });

  it('states a failure as a failure, and leaves the recovery to the two buttons above it', () => {
    renderSheet({ email: 'dev@kairos.app', error: 'Email rate limit exceeded' });

    const strip = screen.getByRole('alert');
    expect(strip.textContent).toContain('Email rate limit exceeded');
    // No Retry on the strip: both ways to try again are already on screen, and a third copy of
    // one of them would not say which.
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('shows the failure instead of a stale sent line, never both', () => {
    renderSheet({ email: 'dev@kairos.app', sent: true, error: 'Email rate limit exceeded' });

    expect(screen.getByText('Email rate limit exceeded')).toBeTruthy();
    expect(screen.queryByText(/on its way to/)).toBeNull();
  });

  it('leaves without an account, from the footer as well as from the scrim', () => {
    const props = renderSheet();

    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Close'));

    // Two ways out and the same one destination: the local calendar, which never needed this.
    expect(props.onDismiss).toHaveBeenCalledTimes(2);
  });

  it('sets the address as an address, not as a sentence', () => {
    renderSheet();

    const input = screen.getByLabelText('Email address');
    // A phone capitalising the first letter of an email produces a sign-in that fails with no
    // visible reason, which is the whole point of the field knowing what it holds.
    expect(input.getAttribute('autocapitalize')).toBe('none');
    expect(input.getAttribute('autocomplete')).toBe('email');
  });
});
