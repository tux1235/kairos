// @vitest-environment jsdom
/**
 * A sheet over an open keyboard (#96).
 *
 * The sign-in sheet was the first modal in Kairos with a text field in it, and on a phone the
 * keyboard covered the field, its action and the Google route together. What is checked here is
 * that the fix is the **sheet's**: the arithmetic that decides how far it rises and how much it
 * may fill, and that a rendered sheet actually rises when the platform reports a keyboard.
 *
 * What jsdom cannot show is the keyboard itself, a window that resizes for it, or whether the
 * focused row is on screen at 390dp — those are the device pass's.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Keyboard } from 'react-native';
import type { KeyboardEvent } from 'react-native';
import { renderBoard } from './board';
import { keyboardLift, tallHeight } from '../src/components/Sheet';
import { SignInSheet } from '../src/components/SignInSheet';
import { spacing } from '../src/tokens';

describe('keyboardLift', () => {
  it('leaves the sheet alone while the keyboard is down', () => {
    expect(keyboardLift({ keyboard: 0, restHeight: 780, height: 780, topInset: 24 })).toEqual({
      lift: 0,
      maxHeight: undefined,
    });
  });

  it('rises by the whole keyboard where the window did not make room for it', () => {
    const { lift, maxHeight } = keyboardLift({
      keyboard: 300,
      restHeight: 780,
      height: 780,
      topInset: 24,
    });
    expect(lift).toBe(300);
    // The 85% cap gives way: everything above the keyboard, less the status bar and a step.
    expect(maxHeight).toBe(780 - 300 - 24 - spacing.md);
  });

  it('does not rise twice where the window already shrank for the keyboard', () => {
    const { lift, maxHeight } = keyboardLift({
      keyboard: 300,
      restHeight: 780,
      height: 480,
      topInset: 24,
    });
    expect(lift).toBe(0);
    expect(maxHeight).toBe(480 - 24 - spacing.md);
  });

  it('still rises before anything has been measured', () => {
    expect(keyboardLift({ keyboard: 300, restHeight: 0, height: 0, topInset: 0 })).toEqual({
      lift: 300,
      maxHeight: undefined,
    });
  });
});

describe('a sheet with the keyboard up', () => {
  const listeners = new Map<string, (event: KeyboardEvent) => void>();

  beforeEach(() => {
    listeners.clear();
    vi.spyOn(Keyboard, 'addListener').mockImplementation(((
      name: string,
      listener: (event: KeyboardEvent) => void,
    ) => {
      listeners.set(name, listener);
      return { remove: () => listeners.delete(name) };
    }) as unknown as typeof Keyboard.addListener);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function keyboard(name: 'keyboardDidShow' | 'keyboardDidHide', height: number) {
    act(() => {
      listeners.get(name)?.({
        duration: 0,
        easing: 'keyboard',
        endCoordinates: { height, screenX: 0, screenY: 0, width: 390 },
      } as KeyboardEvent);
    });
  }

  function renderSignIn() {
    renderBoard(
      <SignInSheet
        visible
        onDismiss={() => {}}
        route="signin"
        onRouteChange={() => {}}
        email="dev@kairos.app"
        onEmailChange={() => {}}
        password=""
        onPasswordChange={() => {}}
        onSignIn={() => {}}
        onCreateAccount={() => {}}
        onForgotPassword={() => {}}
        onResetPassword={() => {}}
        onBackToSignIn={() => {}}
        onSendLink={() => {}}
        onGoogle={() => {}}
        code=""
        onCodeChange={() => {}}
        onVerifyCode={() => {}}
        sent="link"
        busy={false}
        bottomInset={34}
      />,
    );
  }

  it('rises onto the keyboard and comes back down with it', () => {
    renderSignIn();
    const root = screen.getByTestId('sheet-root');
    expect(getComputedStyle(root).paddingBottom).toBe('0px');

    keyboard('keyboardDidShow', 300);
    expect(getComputedStyle(root).paddingBottom).toBe('300px');

    keyboard('keyboardDidHide', 0);
    expect(getComputedStyle(root).paddingBottom).toBe('0px');
  });

  it('keeps the code row, the notice and Cancel on the sheet while it is up', () => {
    renderSignIn();
    keyboard('keyboardDidShow', 300);

    // The code row is typed into with the mail open in another app, so it must survive the lift.
    expect(screen.getByLabelText('Sign-in code')).toBeTruthy();
    expect(screen.getByText(/A sign-in code is on its way/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('stops listening once the sheet is gone', () => {
    renderSignIn();
    expect(listeners.size).toBe(2);

    cleanup();

    expect(listeners.size).toBe(0);
  });
});

describe('tallHeight', () => {
  it('is 94% of the window where the status bar is short, as the editor comp draws it', () => {
    expect(tallHeight(915, 24)).toEqual({ height: 915 * 0.94, maxHeight: 915 * 0.94 });
  });

  it('stops short of a tall status bar, so Cancel and Save stay out from under it', () => {
    // The emulator of #471's check: a 914dp window under a 130dp status bar.
    expect(tallHeight(914, 130).height).toBe(914 - 130 - 16);
  });

  it('is 94% before the window is measured', () => {
    expect(tallHeight(0, 130)).toEqual({ height: '94%', maxHeight: '94%' });
  });
});
