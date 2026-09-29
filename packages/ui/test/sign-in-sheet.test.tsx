// @vitest-environment jsdom
/**
 * The sign-in sheet (FR-1).
 *
 * What is checked here is the component's own argument: **one loaded action per side**, Google a
 * quiet peer on both, and the things the strip above the footer can be saying. The wiring — which
 * route a press actually reaches, and where the address is held — is tested where it lives, in
 * `apps/mobile/test/account-settings.test.tsx`.
 *
 * The states matter more than they look. A sheet that shows a stale "check your mail" beside a
 * failure, or that loads Google as though it were the answer, would be wrong in ways no type or
 * lint catches.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { SignInSheet, type SignInSheetProps } from '../src/components/SignInSheet';
import { PasswordSheet } from '../src/components/PasswordSheet';

afterEach(cleanup);

/** The sheet with every callback a spy, on the sign-in side with nothing sent. */
function renderSheet(overrides: Partial<SignInSheetProps> = {}) {
  const props: SignInSheetProps = {
    visible: true,
    route: 'signin',
    onRouteChange: vi.fn(),
    email: '',
    onEmailChange: vi.fn(),
    password: '',
    onPasswordChange: vi.fn(),
    code: '',
    onCodeChange: vi.fn(),
    sent: null,
    busy: false,
    error: null,
    onSignIn: vi.fn(),
    onCreateAccount: vi.fn(),
    onForgotPassword: vi.fn(),
    onResetPassword: vi.fn(),
    onBackToSignIn: vi.fn(),
    onSendLink: vi.fn(),
    onGoogle: vi.fn(),
    onVerifyCode: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<SignInSheet {...props} />);
  return props;
}

const button = (name: string) => screen.getByRole('button', { name });
const disabled = (name: string) => button(name).getAttribute('aria-disabled') === 'true';

describe('SignInSheet', () => {
  it('switches between signing in and creating an account', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));

    expect(props.onRouteChange).toHaveBeenCalledWith('create');
  });

  it('loads one action per side, and leaves Google a quiet peer', () => {
    // Dogfooding (2026-09-15): three equal outlines under one form read as a puzzle. The plate says
    // what the form is for; Google stays unloaded because it is another way in, not the answer.
    renderSheet({ email: 'dev@kairos.app', password: 'hunter22' });

    const primary = button('Sign in with password');
    const google = button('Continue with Google');
    expect(getComputedStyle(primary).backgroundColor).not.toBe(
      getComputedStyle(google).backgroundColor,
    );
  });

  it('keeps Google on both sides, and does not hold it back for an address', () => {
    renderSheet({ route: 'create', email: '   ' });

    expect(disabled('Continue with Google')).toBe(false);
    expect(disabled('Create account')).toBe(true);
  });

  it('stands every route down while one of them is in flight', () => {
    renderSheet({ email: 'dev@kairos.app', password: 'hunter22', busy: true });

    expect(disabled('Sign in with password')).toBe(true);
    expect(disabled('Email me a code')).toBe(true);
    expect(disabled('Continue with Google')).toBe(true);
  });

  it('states a failure as a failure, with no Retry of its own', () => {
    renderSheet({ email: 'dev@kairos.app', error: 'Email rate limit exceeded' });

    expect(screen.getByRole('alert').textContent).toContain('Email rate limit exceeded');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('shows the failure instead of a stale sent line, never both', () => {
    renderSheet({ email: 'dev@kairos.app', sent: 'link', error: 'Email rate limit exceeded' });

    expect(screen.getByText('Email rate limit exceeded')).toBeTruthy();
    expect(screen.queryByText(/on its way to/)).toBeNull();
  });

  it('leaves without an account, from the footer as well as from the scrim', () => {
    const props = renderSheet();

    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Close'));

    expect(props.onDismiss).toHaveBeenCalledTimes(2);
  });

  // #163. Apple's button is Apple's — a native control the app draws and `packages/ui` never
  // imports — so the sheet takes it as a slot and owns only where it goes: first among the
  // providers, on both sides, and nowhere at all when the caller has none to give.
  it('puts Apple first among the providers, on both sides, when the app hands it one', () => {
    const apple = <button type="button">Continue with Apple</button>;
    for (const route of ['signin', 'create'] as const) {
      renderSheet({ route, apple });

      const names = screen.getAllByRole('button').map((it) => it.textContent ?? '');
      const at = names.indexOf('Continue with Apple');
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(names.findIndex((it) => it.includes('Continue with Google')));
      cleanup();
    }
  });

  it('draws Google alone where there is no Apple — Android, the web, an old iPhone', () => {
    renderSheet();

    expect(button('Continue with Google')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
  });

  it('sets the address as an address, not as a sentence', () => {
    renderSheet();

    const input = screen.getByLabelText('Email address');
    expect(input.getAttribute('autocapitalize')).toBe('none');
    expect(input.getAttribute('autocomplete')).toBe('email');
  });
});

describe('SignInSheet, signing in', () => {
  it('hides the password until the eye, and names what the next press will do', () => {
    renderSheet({ password: 'hunter22' });

    const input = screen.getByLabelText('Password');
    expect(input.getAttribute('type')).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('current-password');

    fireEvent.click(button('Show password'));
    expect(screen.getByLabelText('Password').getAttribute('type')).not.toBe('password');
    expect(button('Hide password')).toBeTruthy();
  });

  it('draws the eye inside the password box, not beside it', () => {
    // Owner, P2 dogfood: a `Show` pill beside the box left it shorter than the address above it.
    renderSheet();

    const box = screen.getByLabelText('Password').parentElement;
    expect(box?.contains(button('Show password'))).toBe(true);
  });

  it('signs in only with an address and a password; the ways round need only the address', () => {
    renderSheet({ email: 'dev@kairos.app' });

    expect(disabled('Sign in with password')).toBe(true);
    expect(disabled('Forgot password?')).toBe(false);
    expect(disabled('Email me a code')).toBe(false);
  });

  it('reaches each of its three actions', () => {
    const props = renderSheet({ email: 'dev@kairos.app', password: 'hunter22' });

    fireEvent.click(button('Sign in with password'));
    fireEvent.click(button('Forgot password?'));
    fireEvent.click(button('Email me a code'));

    expect(props.onSignIn).toHaveBeenCalledTimes(1);
    expect(props.onForgotPassword).toHaveBeenCalledTimes(1);
    expect(props.onSendLink).toHaveBeenCalledTimes(1);
  });

  it('does not offer to make an account from the sign-in side', () => {
    renderSheet({ email: 'dev@kairos.app', password: 'hunter22' });

    expect(screen.queryByRole('button', { name: 'Create account' })).toBeNull();
  });
});

/**
 * The code out of the mail (#80). Asked for with `Email me a code`, it takes the password row's
 * place, with a way back to the password.
 */
describe('SignInSheet, the code', () => {
  const mailed = { email: 'dev@kairos.app', sent: 'link' } as const;

  it('is not there until there is a mail to take it from', () => {
    renderSheet({ email: 'dev@kairos.app' });

    expect(screen.queryByLabelText('Sign-in code')).toBeNull();
  });

  it('says where the mail went, and that it carries a link too', () => {
    renderSheet(mailed);

    expect(screen.getByText(/on its way to dev@kairos\.app/)).toBeTruthy();
    expect(screen.getByText(/open the link in the same mail/)).toBeTruthy();
  });

  it('takes the password row away, and keeps Google and a way back', () => {
    const props = renderSheet(mailed);

    expect(screen.getByLabelText('Sign-in code')).toBeTruthy();
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(button('Continue with Google')).toBeTruthy();

    fireEvent.click(button('Send another code'));
    fireEvent.click(button('Use a password'));
    expect(props.onSendLink).toHaveBeenCalledTimes(1);
    expect(props.onBackToSignIn).toHaveBeenCalledTimes(1);
  });

  it('redeems what was typed', () => {
    const props = renderSheet({ ...mailed, code: '12345678' });

    fireEvent.click(button('Continue with this code'));

    expect(props.onVerifyCode).toHaveBeenCalledTimes(1);
  });

  it('will not redeem a code with slots still open', () => {
    renderSheet({ ...mailed, code: '1234567' });

    expect(disabled('Continue with this code')).toBe(true);
  });

  it('will not redeem one while something else is in flight', () => {
    renderSheet({ ...mailed, code: '12345678', busy: true });

    expect(disabled('Continue with this code')).toBe(true);
  });

  it('asks for digits, as one field the phone can fill from the mail', () => {
    renderSheet(mailed);

    const input = screen.getByLabelText('Sign-in code');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
  });

  it('marks out eight slots, so it is plain where the code goes and how long it is', () => {
    renderSheet(mailed);

    expect(screen.getByTestId('sign-in-code-slots').textContent).toBe('________');
  });

  it('fills the slots left to right as the code is typed', () => {
    renderSheet({ ...mailed, code: '4810' });

    expect(screen.getByTestId('sign-in-code-slots').textContent).toBe('4810____');
  });

  it('keeps only the digits, and no more than eight of them', () => {
    const props = renderSheet(mailed);

    fireEvent.change(screen.getByLabelText('Sign-in code'), {
      target: { value: '1234-5678 90' },
    });

    expect(props.onCodeChange).toHaveBeenLastCalledWith('12345678');
  });

  it('does not say a sign-in mail is on its way on the create side', () => {
    renderSheet({ ...mailed, route: 'create' });

    expect(screen.queryByText(/on its way to/)).toBeNull();
    expect(screen.queryByLabelText('Sign-in code')).toBeNull();
  });
});

describe('SignInSheet, the reset', () => {
  const resetting = {
    email: 'dev@kairos.app',
    password: 'hunter22',
    sent: 'recovery',
    code: '12345678',
  } as const;

  it('asks for the code, then the new password, and signs in with them', () => {
    const props = renderSheet(resetting);

    expect(screen.getByLabelText('New password').getAttribute('autocomplete')).toBe('new-password');
    // It would read the row as the old password, which it no longer is.
    expect(screen.queryByRole('button', { name: 'Sign in with password' })).toBeNull();

    fireEvent.click(button('Set password and sign in'));
    fireEvent.click(button('Back to sign in'));
    expect(props.onResetPassword).toHaveBeenCalledTimes(1);
    expect(props.onBackToSignIn).toHaveBeenCalledTimes(1);
  });

  it('will not set a password before the code is whole', () => {
    renderSheet({ ...resetting, code: '1234' });

    expect(disabled('Set password and sign in')).toBe(true);
  });
});

describe('SignInSheet, creating an account', () => {
  const create = { route: 'create', email: 'dev@kairos.app' } as const;

  it('asks for a password being chosen, and makes the account with it', () => {
    const props = renderSheet({ ...create, password: 'hunter22' });

    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('new-password');
    fireEvent.click(button('Create account'));
    expect(props.onCreateAccount).toHaveBeenCalledTimes(1);
  });

  it('will not make an account without a password', () => {
    renderSheet(create);

    expect(disabled('Create account')).toBe(true);
  });

  it('grows the code row once a confirmation mail is out, and redeems it', () => {
    const props = renderSheet({
      ...create,
      password: 'hunter22',
      sent: 'signup',
      code: '12345678',
    });

    expect(
      screen.getByText(/code to confirm your account is on its way to dev@kairos\.app/),
    ).toBeTruthy();
    fireEvent.click(button('Send another code'));
    fireEvent.click(button('Continue with this code'));
    expect(props.onCreateAccount).toHaveBeenCalledTimes(1);
    expect(props.onVerifyCode).toHaveBeenCalledTimes(1);
  });
});

describe('PasswordSheet', () => {
  function renderPasswordSheet(value: string, error: string | null = null) {
    const onSave = vi.fn();
    renderBoard(
      <PasswordSheet
        visible
        onDismiss={() => {}}
        email="dev@kairos.app"
        password={value}
        onPasswordChange={() => {}}
        onSave={onSave}
        busy={false}
        error={error}
      />,
    );
    return onSave;
  }

  it('saves a password for the account it names', () => {
    const onSave = renderPasswordSheet('hunter22');

    expect(screen.getByText(/For dev@kairos\.app/)).toBeTruthy();
    fireEvent.click(button('Save password'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('will not save nothing', () => {
    renderPasswordSheet('');

    expect(button('Save password').getAttribute('aria-disabled')).toBe('true');
  });

  it('states a refusal as a failure', () => {
    renderPasswordSheet('hunter22', 'Use at least 8 characters for the password.');

    expect(screen.getByRole('alert').textContent).toContain('at least 8 characters');
  });
});
