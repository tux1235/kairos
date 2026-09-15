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
  code?: string;
  sent?: boolean;
  busy?: boolean;
  error?: string | null;
  onSendLink?: () => void;
  onGoogle?: () => void;
  onVerifyCode?: () => void;
  onDismiss?: () => void;
}

function renderSheet(overrides: Overrides = {}) {
  const props = {
    email: '',
    code: '',
    sent: false,
    busy: false,
    error: null,
    onSendLink: vi.fn(),
    onGoogle: vi.fn(),
    onVerifyCode: vi.fn(),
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
      code={props.code}
      onCodeChange={() => {}}
      onVerifyCode={props.onVerifyCode}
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

  it('says where a sent link went, and that the same mail carries a code', () => {
    // The address, because the commonest failure of a magic link is that it went somewhere the
    // reader did not mean and only they can see that. The code, because a reader who never learns
    // the mail has one will sit waiting for a link that a scanner may already have spent.
    renderSheet({ email: 'dev@kairos.app', sent: true });

    expect(screen.getByText(/on its way to dev@kairos\.app/)).toBeTruthy();
    expect(screen.getByText(/code in the same mail/)).toBeTruthy();
  });

  it('leaves resending to the button above the strip, rather than a second copy on it', () => {
    // The same rule the failure strip has always followed. Two controls for one action, twenty
    // pixels apart and differently worded, is a reader working out whether they do the same thing.
    const props = renderSheet({ email: 'dev@kairos.app', sent: true });

    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull();
    fireEvent.click(button('Send another link'));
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

/**
 * The code out of the mail (#80).
 *
 * The link and the code arrive together and only one of them had anywhere to go. A link is
 * several things agreeing — the mail client opening the right browser, the browser holding the
 * PKCE verifier, the scheme reaching this app — and some providers spend it on a scanner before
 * the reader sees it. These pin the row that makes the other half reachable.
 */
describe('SignInSheet, the code', () => {
  it('is not there until there is a mail to take it from', () => {
    // A row asking for a code nobody has been sent is a form asking a question with no answer.
    renderSheet({ email: 'dev@kairos.app' });

    expect(screen.queryByLabelText('Sign-in code')).toBeNull();
  });

  it('appears the moment one goes out, without taking the routes away', () => {
    // Not a second step: hiding Google mid-task would undo the sheet's whole argument that the
    // two routes are peers, and it would put a mistyped address behind a Back.
    renderSheet({ email: 'dev@kairos.app', sent: true });

    expect(screen.getByLabelText('Sign-in code')).toBeTruthy();
    expect(button('Continue with Google')).toBeTruthy();
    expect(button('Send another link')).toBeTruthy();
  });

  it('redeems what was typed', () => {
    const props = renderSheet({ email: 'dev@kairos.app', sent: true, code: '12345678' });

    fireEvent.click(button('Continue with this code'));

    expect(props.onVerifyCode).toHaveBeenCalledTimes(1);
  });

  it('will not redeem an empty one', () => {
    renderSheet({ email: 'dev@kairos.app', sent: true, code: '' });

    expect(button('Continue with this code').getAttribute('aria-disabled')).toBe('true');
  });

  it('will not redeem a code with slots still open', () => {
    renderSheet({ email: 'dev@kairos.app', sent: true, code: '1234567' });

    expect(button('Continue with this code').getAttribute('aria-disabled')).toBe('true');
  });

  it('stands down while something else is in flight', () => {
    renderSheet({ email: 'dev@kairos.app', sent: true, code: '12345678', busy: true });

    expect(button('Continue with this code').getAttribute('aria-disabled')).toBe('true');
  });

  it('asks for digits, as one field the phone can fill from the mail', () => {
    renderSheet({ email: 'dev@kairos.app', sent: true });

    const input = screen.getByLabelText('Sign-in code');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
  });

  it('marks out eight slots, so it is plain where the code goes and how long it is', () => {
    // Dogfooding (2026-09-15): a bare row with no placeholder did not read as somewhere to type.
    // The owner's call is eight drawn slots, the length this project mails.
    renderSheet({ email: 'dev@kairos.app', sent: true });

    expect(screen.getByTestId('sign-in-code-slots').textContent).toBe('________');
  });

  it('fills the slots left to right as the code is typed', () => {
    renderSheet({ email: 'dev@kairos.app', sent: true, code: '4810' });

    expect(screen.getByTestId('sign-in-code-slots').textContent).toBe('4810____');
  });

  it('keeps only the digits, and no more than eight of them', () => {
    // `1234 5678` and `1234-5678` are what a paste out of a mail brings with it.
    const onCodeChange = vi.fn();
    renderBoard(
      <SignInSheet
        visible
        onDismiss={() => {}}
        email="dev@kairos.app"
        onEmailChange={() => {}}
        onSendLink={() => {}}
        onGoogle={() => {}}
        code=""
        onCodeChange={onCodeChange}
        onVerifyCode={() => {}}
        sent
        busy={false}
      />,
    );

    fireEvent.change(screen.getByLabelText('Sign-in code'), {
      target: { value: '1234-5678 90' },
    });

    expect(onCodeChange).toHaveBeenLastCalledWith('12345678');
  });
});
