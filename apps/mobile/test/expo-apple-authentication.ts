/**
 * A stand-in for `expo-apple-authentication`, aliased in by `vitest.config.ts`.
 *
 * On a device `signInAsync` shows Apple's own sheet, which the OS owns; there is nothing under
 * jsdom for it to show. `appleState.answer` is what that sheet would have come back with, so a
 * test can play the person who signed in, the one who cancelled, and a device with no Apple
 * sign-in at all (`available`), without any of them needing an iPhone.
 */
import { createElement } from 'react';
export enum AppleAuthenticationScope {
  FULL_NAME = 0,
  EMAIL = 1,
}

export interface AppleAuthenticationCredential {
  user: string;
  identityToken: string | null;
  email: string | null;
}

/** The error the sheet throws when it is dismissed, as the real module spells it. */
export class CancelledError extends Error {
  code = 'ERR_REQUEST_CANCELED';
}

export const appleState = {
  /** Whether this device offers Sign in with Apple: iOS 13+ only. */
  available: true,
  /** What the next `signInAsync` resolves with, or throws. */
  answer: {
    user: 'apple-user',
    identityToken: 'apple-id-token',
    email: null,
  } as AppleAuthenticationCredential | Error,
  /** Every request the app made, so a test can check the nonce and scopes it handed Apple. */
  requests: [] as { requestedScopes?: AppleAuthenticationScope[]; nonce?: string }[],
  reset() {
    this.available = true;
    this.answer = { user: 'apple-user', identityToken: 'apple-id-token', email: null };
    this.requests = [];
  },
};

export enum AppleAuthenticationButtonType {
  SIGN_IN = 0,
  CONTINUE = 1,
  SIGN_UP = 2,
}

export enum AppleAuthenticationButtonStyle {
  WHITE = 0,
  WHITE_OUTLINE = 1,
  BLACK = 2,
}

/**
 * Apple's native button, as a plain `button` naming what the real one draws — and carrying the
 * style it was asked for, so a test can check which bench it matches.
 */
export function AppleAuthenticationButton(props: {
  buttonType: AppleAuthenticationButtonType;
  buttonStyle: AppleAuthenticationButtonStyle;
  onPress: () => void;
}) {
  return createElement(
    'button',
    {
      type: 'button',
      'data-style': AppleAuthenticationButtonStyle[props.buttonStyle],
      onClick: props.onPress,
    },
    props.buttonType === AppleAuthenticationButtonType.SIGN_IN
      ? 'Sign in with Apple'
      : props.buttonType === AppleAuthenticationButtonType.SIGN_UP
        ? 'Sign up with Apple'
        : 'Continue with Apple',
  );
}

export async function isAvailableAsync(): Promise<boolean> {
  return appleState.available;
}

export async function signInAsync(options: {
  requestedScopes?: AppleAuthenticationScope[];
  nonce?: string;
}): Promise<AppleAuthenticationCredential> {
  appleState.requests.push(options);
  if (appleState.answer instanceof Error) throw appleState.answer;
  return appleState.answer;
}
