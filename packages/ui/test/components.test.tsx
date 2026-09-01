// @vitest-environment jsdom
/**
 * Behaviour and accessibility for the components every screen is built from.
 *
 * These assert what jsdom reports faithfully: rendered text, ARIA wiring, press handling, and
 * the computed box properties. They deliberately do **not** assert the type scale through
 * `getComputedStyle` — `react-native-web`'s base rule sets the `font` *shorthand*, and jsdom's
 * cascade will not let a later `font-size` longhand override it, so it reports 14px whatever
 * the variant. The emitted rule is correct in a real browser; jsdom is the unreliable narrator.
 * The scale itself is asserted against the token table in `tokens.test.ts`.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../src/components/Button';
import { Segmented } from '../src/components/Segmented';
import { Text } from '../src/components/Text';
import { ThemeSwitch } from '../src/components/ThemeSwitch';
import { day, night, renderBoard, renderOn, rgb } from './board';

// Testing Library only auto-cleans when vitest runs with `globals: true`. This package keeps
// its imports explicit, so the teardown is explicit too — without it the DOM accumulates
// across tests and `getByRole` starts finding the previous test's tree.
afterEach(cleanup);

describe('Text', () => {
  it('renders its children', () => {
    renderBoard(<Text>Coffee with Ana</Text>);
    expect(screen.getByText('Coffee with Ana')).toBeTruthy();
  });

  it.each([
    ['default', day.text],
    ['muted', day.textMuted],
    ['inverse', day.textInverse],
    ['accent', day.accent],
    ['onField', day.onField],
    ['danger', day.danger],
  ] as const)('maps the %s tone to its colour token', (tone, expected) => {
    renderBoard(<Text tone={tone}>toned</Text>);
    expect(screen.getByText('toned').style.color).toBe(rgb(expected));
  });

  it('defaults to the plain text tone', () => {
    renderBoard(<Text>plain</Text>);
    expect(screen.getByText('plain').style.color).toBe(rgb(day.text));
  });

  it('takes its colour from whichever board is showing', () => {
    renderOn('dark', <Text>night</Text>);
    expect(screen.getByText('night').style.color).toBe(rgb(night.text));
  });

  it('sets the signage treatment on caps, and tabular figures on numeric', () => {
    renderBoard(
      <>
        <Text caps>platform</Text>
        <Text numeric>09:45</Text>
      </>,
    );
    expect(screen.getByText('platform').style.textTransform).toBe('uppercase');
    expect(Number.parseFloat(screen.getByText('platform').style.letterSpacing)).toBeGreaterThan(0);
    // Times must not wobble as the minute changes — the one thing a timetable may never do.
    // On web that is `font-variant-numeric`: `react-native-web` drops RN's `fontVariant`
    // without a word, which would have left the digits proportional on this target alone.
    expect(screen.getByText('09:45').style.fontVariantNumeric).toBe('tabular-nums');
  });

  it('leaves both off by default, so body copy is set normally', () => {
    renderBoard(<Text>Coffee with Ana</Text>);
    const node = screen.getByText('Coffee with Ana');
    expect(node.style.textTransform).toBe('');
    expect(node.style.fontVariantNumeric).toBe('');
  });
});

describe('Button', () => {
  it('exposes the button role and its label', () => {
    renderBoard(<Button label="Today" onPress={() => {}} />);
    expect(screen.getByRole('button')).toBeTruthy();
    // Set as signage, so the accessible name is the label whatever the casing renders as.
    expect(screen.getByRole('button').textContent).toBe('Today');
  });

  it('clears the 44px minimum touch target (NFR-6)', () => {
    renderBoard(<Button label="Today" onPress={() => {}} />);
    const height = Number.parseInt(getComputedStyle(screen.getByRole('button')).minHeight, 10);
    expect(height).toBeGreaterThanOrEqual(44);
  });

  it('calls onPress when pressed', () => {
    const onPress = vi.fn();
    renderBoard(<Button label="Today" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('announces the disabled state and swallows the press', () => {
    const onPress = vi.fn();
    renderBoard(<Button label="Today" disabled onPress={onPress} />);
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('carries the departure-board field on primary and no fill on quiet', () => {
    const { rerender } = renderBoard(<Button label="Save" onPress={() => {}} />);
    expect(getComputedStyle(screen.getByRole('button')).backgroundColor).toBe(rgb(day.field));
    cleanup();

    renderBoard(<Button label="Save" variant="quiet" onPress={() => {}} />);
    // Transparent, so a quiet button reads as secondary against any surface.
    expect(getComputedStyle(screen.getByRole('button')).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    void rerender;
  });
});

const VIEWS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
] as const;

describe('Segmented', () => {
  it('announces the group, its tabs, and which one is live', () => {
    renderBoard(
      <Segmented label="Calendar view" options={VIEWS} value="week" onChange={() => {}} />,
    );
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Calendar view');

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('false');
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
  });

  it('reports the value that was pressed, and not the one already live', () => {
    const onChange = vi.fn();
    renderBoard(
      <Segmented label="Calendar view" options={VIEWS} value="week" onChange={onChange} />,
    );
    fireEvent.click(screen.getAllByRole('tab')[0]!);
    expect(onChange).toHaveBeenCalledWith('day');
  });

  it('clears the minimum touch target (NFR-6)', () => {
    renderBoard(
      <Segmented label="Calendar view" options={VIEWS} value="day" onChange={() => {}} />,
    );
    const height = Number.parseInt(getComputedStyle(screen.getByRole('tablist')).minHeight, 10);
    expect(height).toBeGreaterThanOrEqual(44);
  });
});

describe('ThemeSwitch', () => {
  it('names the board it takes you to, in the label and the announcement alike', () => {
    renderOn('light', <ThemeSwitch />);
    const button = screen.getByRole('button');
    // Both name the *action*. Naming the current board instead described the obvious — the
    // board is the whole screen — and disagreed with the announcement, which named the target.
    expect(button.textContent).toBe('Night board');
    expect(button.getAttribute('aria-label')).toBe('Switch to the night board');
  });

  it('flips the board, and every component on it, when pressed', () => {
    renderOn(
      'light',
      <>
        <ThemeSwitch />
        <Text>board</Text>
      </>,
    );
    expect(screen.getByText('board').style.color).toBe(rgb(day.text));

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('board').style.color).toBe(rgb(night.text));
    // And it now offers the way back.
    expect(screen.getByRole('button').textContent).toBe('Day board');
  });
});
