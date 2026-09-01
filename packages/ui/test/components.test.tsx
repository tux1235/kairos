// @vitest-environment jsdom
/**
 * Behaviour and accessibility for the two components every screen is built from.
 *
 * These assert what jsdom reports faithfully: rendered text, ARIA wiring, press handling, and
 * the computed box properties. They deliberately do **not** assert the type scale through
 * `getComputedStyle` — `react-native-web`'s base rule sets the `font` *shorthand*, and jsdom's
 * cascade will not let a later `font-size` longhand override it, so it reports 14px whatever
 * the variant. The emitted rule is correct in a real browser; jsdom is the unreliable narrator.
 * The scale itself is asserted against the token table in `tokens.test.ts`.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../src/components/Button';
import { Text } from '../src/components/Text';
import { colour } from '../src/tokens';

// Testing Library only auto-cleans when vitest runs with `globals: true`. This package keeps
// its imports explicit, so the teardown is explicit too — without it the DOM accumulates
// across tests and `getByRole` starts finding the previous test's tree.
afterEach(cleanup);

/** `#RRGGBB` → the `rgb(r, g, b)` form jsdom reports. */
function rgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe('Text', () => {
  it('renders its children', () => {
    render(<Text>Coffee with Ana</Text>);
    expect(screen.getByText('Coffee with Ana')).toBeTruthy();
  });

  it.each([
    ['default', colour.text],
    ['muted', colour.textMuted],
    ['inverse', colour.textInverse],
    ['accent', colour.accent],
    ['danger', colour.danger],
  ] as const)('maps the %s tone to its colour token', (tone, expected) => {
    render(<Text tone={tone}>toned</Text>);
    expect(screen.getByText('toned').style.color).toBe(rgb(expected));
  });

  it('defaults to the plain text tone', () => {
    render(<Text>plain</Text>);
    expect(screen.getByText('plain').style.color).toBe(rgb(colour.text));
  });
});

describe('Button', () => {
  it('exposes the button role and its label', () => {
    render(<Button label="Today" onPress={() => {}} />);
    expect(screen.getByRole('button')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
  });

  it('clears the 44px minimum touch target (NFR-6)', () => {
    render(<Button label="Today" onPress={() => {}} />);
    const height = Number.parseInt(getComputedStyle(screen.getByRole('button')).minHeight, 10);
    expect(height).toBeGreaterThanOrEqual(44);
  });

  it('calls onPress when pressed', () => {
    const onPress = vi.fn();
    render(<Button label="Today" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('announces the disabled state and swallows the press', () => {
    const onPress = vi.fn();
    render(<Button label="Today" disabled onPress={onPress} />);
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('carries the accent fill on primary and no fill on quiet', () => {
    const { rerender } = render(<Button label="Save" onPress={() => {}} />);
    expect(getComputedStyle(screen.getByRole('button')).backgroundColor).toBe(rgb(colour.accent));

    rerender(<Button label="Save" variant="quiet" onPress={() => {}} />);
    // Transparent, so a quiet button reads as secondary against any surface.
    expect(getComputedStyle(screen.getByRole('button')).backgroundColor).toBe('rgba(0, 0, 0, 0)');
  });
});
