// @vitest-environment jsdom
/**
 * Sign in with Apple's button (#163): Apple's own control, in the style Apple allows on each bench.
 *
 * Apple's rules decide the look, not this world's: white with an outline on the day bench, where
 * it sits beside Google's quiet outline as its equal, and solid white on the night bench, the only
 * style Apple allows on a dark ground. What is ours is choosing between them by the bench, and
 * ignoring a press while another way in is still working, since the native control cannot be
 * drawn disabled.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@kairos/ui';
import { AppleButton } from '../src/auth/apple-button';

afterEach(cleanup);

function renderOn(scheme: 'light' | 'dark', busy = false) {
  const onPress = vi.fn();
  render(
    <ThemeProvider initial={scheme} systemScheme={scheme}>
      <AppleButton busy={busy} onPress={onPress} />
    </ThemeProvider>,
  );
  return { onPress, apple: screen.getByRole('button', { name: 'Continue with Apple' }) };
}

describe('the Apple button', () => {
  it('is white with an outline on the day bench, beside Google’s outline', () => {
    expect(renderOn('light').apple.getAttribute('data-style')).toBe('WHITE_OUTLINE');
  });

  it('is solid white on the night bench, the only style Apple allows on a dark ground', () => {
    expect(renderOn('dark').apple.getAttribute('data-style')).toBe('WHITE');
  });

  it('signs in when pressed', () => {
    const { apple, onPress } = renderOn('light');
    fireEvent.click(apple);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores a press while another way in is still working', () => {
    const { apple, onPress } = renderOn('light', true);
    fireEvent.click(apple);
    expect(onPress).not.toHaveBeenCalled();
  });
});
