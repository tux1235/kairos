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
import { Dimensions, Pressable } from 'react-native';
import type { ScaledSize } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../src/components/Button';
import { ChoiceMark } from '../src/components/ChoiceMark';
import { Icon, type IconName } from '../src/components/Icon';
import { Segmented, segmentWidth } from '../src/components/Segmented';
import { Text, useFontScaleMultiplierCap } from '../src/components/Text';
import { ThemeProvider, useTheme } from '../src/theme';
import { radius } from '../src/tokens';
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

describe('a system font scale change (#421)', () => {
  // The cap is a native-only prop, so the hook is asserted on its own: web never changes scale.
  function Probe() {
    return <Text>{`cap ${useFontScaleMultiplierCap()}`}</Text>;
  }

  it('changes the cap with the scale, never to one that limits the text', () => {
    let emit: () => void = () => {};
    const get = vi.spyOn(Dimensions, 'get').mockReturnValue({ fontScale: 1 } as ScaledSize);
    vi.spyOn(Dimensions, 'addEventListener').mockImplementation((_type, handler) => {
      emit = handler as typeof emit;
      return { remove: () => {} } as ReturnType<typeof Dimensions.addEventListener>;
    });

    renderBoard(<Probe />);
    expect(screen.getByText('cap 101')).toBeTruthy();

    get.mockReturnValue({ fontScale: 3.571 } as ScaledSize);
    act(() => emit());
    expect(screen.getByText('cap 103.571')).toBeTruthy();

    vi.restoreAllMocks();
  });
});

describe('ChoiceMark (#350)', () => {
  // The two kinds of list are told apart by shape before the press, never by colour alone.
  const markOf = (node: ReturnType<typeof renderBoard>) =>
    node.container.querySelector('[aria-hidden="true"]') as HTMLElement;

  it('is a ring for one answer, the cord around a field dot when chosen', () => {
    const mark = markOf(renderBoard(<ChoiceMark kind="one" chosen />));
    expect(getComputedStyle(mark).borderTopLeftRadius).toBe(radius.pill + 'px');
    expect(getComputedStyle(mark).borderTopColor).toBe(rgb(day.accent));
    expect(getComputedStyle(mark.firstElementChild!).backgroundColor).toBe(rgb(day.field));
  });

  it('is a square for one of a set, a field plate with a tick when chosen', () => {
    const mark = markOf(renderBoard(<ChoiceMark kind="many" chosen />));
    expect(getComputedStyle(mark).borderTopLeftRadius).toBe('4px');
    expect(getComputedStyle(mark).backgroundColor).toBe(rgb(day.field));
    expect(mark.firstElementChild).toBeTruthy();
  });

  it('is an empty outline in muted ink when not chosen, whichever its kind', () => {
    for (const kind of ['one', 'many'] as const) {
      const rendered = renderBoard(<ChoiceMark kind={kind} chosen={false} />);
      const mark = markOf(rendered);
      expect(getComputedStyle(mark).borderTopColor).toBe(rgb(day.textMuted));
      expect(mark.firstElementChild).toBeNull();
      cleanup();
    }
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

  it('keeps its label on one line, with or without a leading arm (#343, #344)', () => {
    // At 1.3× on Android a label measured a hair narrow wrapped its last glyph out of sight:
    // View read `WEE`, and Up read `WEEK OF JAN` without its date. One line cannot wrap.
    renderBoard(
      <>
        <Button label="Week" variant="quiet" onPress={() => {}} />
        <Button label="week of 4 Jan" leading="previous" variant="quiet" onPress={() => {}} />
      </>,
    );

    expect(getComputedStyle(screen.getByText('Week')).whiteSpace).toBe('nowrap');
    expect(getComputedStyle(screen.getByText('week of 4 Jan')).whiteSpace).toBe('nowrap');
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

  it('carries the loaded member on primary and no fill on quiet', () => {
    const { rerender } = renderBoard(<Button label="Save" onPress={() => {}} />);
    expect(getComputedStyle(screen.getByRole('button')).backgroundColor).toBe(rgb(day.field));
    cleanup();

    renderBoard(<Button label="Save" variant="quiet" onPress={() => {}} />);
    // Transparent, so a quiet button reads as secondary against any surface.
    expect(getComputedStyle(screen.getByRole('button')).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    void rerender;
  });

  it('washes the loaded member along its load, and only that one', () => {
    // The gradient is the one place this world uses one, and it is a *material* rather than a
    // decoration — so it has to be on the primary plate and nowhere else. It also has to survive
    // the platform fork in `wash()`: `react-native-web` compiles CSS and never sees React
    // Native's `experimental_backgroundImage`, so a component that set only that key would ship
    // a flat button to the web target and nobody would find out from a native build.
    renderBoard(<Button label="Save" onPress={() => {}} />);
    const washed = getComputedStyle(screen.getByRole('button')).backgroundImage;
    expect(washed).toContain('linear-gradient');
    expect(washed).toContain(day.field);
    expect(washed).toContain(day.fieldLift);
    cleanup();

    renderBoard(<Button label="Save" variant="quiet" onPress={() => {}} />);
    expect(getComputedStyle(screen.getByRole('button')).backgroundImage).not.toContain('gradient');
  });

  it('is shaped like a member: end caps, not a squared-off box', () => {
    renderBoard(<Button label="Save" onPress={() => {}} />);
    const box = getComputedStyle(screen.getByRole('button'));
    expect(Number.parseInt(box.borderTopLeftRadius, 10)).toBe(radius.pill);
    expect(Number.parseInt(box.borderBottomRightRadius, 10)).toBe(radius.pill);
  });
});

describe('a Button that carries an arm instead of a word', () => {
  it('keeps its name for a reader that cannot see the arm', () => {
    renderBoard(<Button label="Next week" icon="next" variant="quiet" onPress={() => {}} />);

    const button = screen.getByRole('button', { name: 'Next week' });
    // Named, and nothing written on it: the whole point of the change.
    expect(button.textContent).toBe('');
  });

  it('draws the arm rather than setting a glyph, and squares its target', () => {
    renderBoard(
      <Button label="Previous week" icon="previous" variant="quiet" onPress={() => {}} />,
    );

    const button = screen.getByRole('button', { name: 'Previous week' });
    const box = getComputedStyle(button);
    expect(Number.parseInt(box.minWidth, 10)).toBeGreaterThanOrEqual(44);
    expect(Number.parseInt(box.minHeight, 10)).toBeGreaterThanOrEqual(44);

    // Two borders of a square, turned. A `‹` would be a text node and would be whatever the
    // platform sans makes of it; this is one stroke this design system sets.
    const arm = button.firstElementChild as HTMLElement;
    const style = getComputedStyle(arm);
    expect(Number.parseInt(style.borderTopWidth, 10)).toBe(2);
    expect(Number.parseInt(style.borderRightWidth, 10)).toBe(2);
    expect(Number.parseInt(style.borderBottomWidth || '0', 10)).toBe(0);
    expect(style.transform).toContain('rotate');
  });

  it('still presses, and still refuses to when disabled', () => {
    const onPress = vi.fn();
    renderBoard(<Button label="Next week" icon="next" variant="quiet" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    cleanup();

    renderBoard(
      <Button label="Next week" icon="next" variant="quiet" disabled onPress={onPress} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('a Button that carries a mark from the icon set (the icons pass)', () => {
  it('is named by its action and writes no word', () => {
    renderBoard(
      <Button label="Sync maya@gmail.com now" icon="refresh" variant="quiet" onPress={() => {}} />,
    );
    const button = screen.getByRole('button', { name: 'Sync maya@gmail.com now' });
    expect(button.textContent).toBe('');
    // The mark is decoration; the name is the button's.
    expect(button.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('draws a larger round member when asked, clearing the 44dp floor with room', () => {
    renderBoard(<Button label="New event" icon="plus" large onPress={() => {}} />);
    const box = getComputedStyle(screen.getByRole('button', { name: 'New event' }));
    expect(Number.parseInt(box.minWidth, 10)).toBe(52);
    expect(Number.parseInt(box.minHeight, 10)).toBe(52);
  });

  it('keeps its word beside a leading mark, and the word is its name', () => {
    renderBoard(<Button label="Import" leading="import" variant="quiet" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Import' }).textContent).toBe('Import');
  });

  it('says a control opens a menu with a down arm after its word', () => {
    renderBoard(
      <Button
        label="Week"
        trailing="down"
        variant="quiet"
        accessibilityLabel="View, Week"
        onPress={() => {}}
      />,
    );
    const button = screen.getByRole('button', { name: 'View, Week' });
    expect(button.textContent).toBe('Week');
    // The word, then the arm: two borders of a square turned down.
    const arm = button.firstElementChild!.lastElementChild as HTMLElement;
    expect(getComputedStyle(arm).transform).toContain('rotate');
    expect(Number.parseInt(getComputedStyle(arm).borderTopWidth, 10)).toBe(2);
  });

  it('draws every mark in the set without a glyph', () => {
    const names: IconName[] = [
      'eye',
      'eye-off',
      'refresh',
      'close',
      'plus',
      'search',
      'pencil',
      'view',
      'import',
      'export',
      'feed',
    ];
    renderBoard(
      <>
        {names.map((name) => (
          <Icon key={name} name={name} ink="#000000" />
        ))}
      </>,
    );
    // Drawn from borders and bars: not one text node among them.
    for (const mark of Array.from(document.querySelectorAll('[aria-hidden="true"]'))) {
      expect(mark.textContent).toBe('');
    }
    expect(document.querySelectorAll('[aria-hidden="true"]').length).toBe(names.length);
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

  /**
   * `onLayout` reports the **border box** and the indicator is placed inside the border, so an
   * unadjusted `width / options.length` is one border too wide and starts one border late for
   * every segment past the first. On the board's three-view switcher that put the live cell's
   * fill 2dp into the next label — WEEK bleeding into MONTH, on the one control a person reads
   * to know which view they are in.
   *
   * The measurement itself is a `ResizeObserver` on the web target and jsdom has none, so the
   * indicator is never drawn here at all; the arithmetic is what is asserted, and where it is
   * drawn is the device pass (NFR-1).
   */
  it('sizes a cell to the group’s inside, not to its border box', () => {
    // Three cells inside a 1dp rule: 298 of usable width, not 300.
    expect(segmentWidth(300, 3)).toBeCloseTo(298 / 3, 10);
    // The error it replaces compounds: the third cell used to start 2dp past its own edge.
    expect(2 * segmentWidth(300, 3)).toBeLessThan(2 * (300 / 3));
  });

  it('clears the minimum touch target (NFR-6)', () => {
    renderBoard(
      <Segmented label="Calendar view" options={VIEWS} value="day" onChange={() => {}} />,
    );
    const height = Number.parseInt(getComputedStyle(screen.getByRole('tablist')).minHeight, 10);
    expect(height).toBeGreaterThanOrEqual(44);
  });
});

describe('the appearance preference', () => {
  /**
   * Setting the preference re-colours everything under the provider.
   *
   * This assertion used to be made through `ThemeSwitch`, the board's own day/night button.
   * That control is gone — appearance is a Settings concern and having it in two places meant
   * two vocabularies for one setting — but what it proved is a property of the theme, not of
   * any one control, so it is made against the theme directly and outlives the button.
   */
  function Harness({ to }: { to: 'light' | 'dark' }) {
    const { setPreference } = useTheme();
    return (
      <>
        <Pressable accessibilityRole="button" onPress={() => setPreference(to)}>
          <Text>set</Text>
        </Pressable>
        <Text>board</Text>
      </>
    );
  }

  it('starts on the system, which is the honest default for a calendar', () => {
    // Only the OS scheme is pinned here — the *preference* is left at whatever `ThemeProvider`
    // defaults to, which is the thing under test. It is what a phone that has never been told a
    // preference gets, since `AppearanceProvider` resolves an unwritten device to `system`, and
    // it is why `userInterfaceStyle` had to be `automatic`: with it pinned, this resolved to the
    // day board for ever.
    render(
      <ThemeProvider systemScheme="dark">
        <Text>board</Text>
      </ThemeProvider>,
    );
    expect(screen.getByText('board').style.color).toBe(rgb(night.text));
  });

  it('re-colours every component under the provider', () => {
    renderOn('light', <Harness to="dark" />);
    expect(screen.getByText('board').style.color).toBe(rgb(day.text));

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('board').style.color).toBe(rgb(night.text));
  });

  it('follows the system again when the preference goes back to it', () => {
    renderOn('dark', <Harness to="light" />);
    expect(screen.getByText('board').style.color).toBe(rgb(night.text));

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('board').style.color).toBe(rgb(day.text));
  });

  /**
   * The provider reports a choice so somebody else can keep it (FR-15).
   *
   * `packages/ui` depends on nothing native and holds no storage — a store here would put
   * AsyncStorage behind every component that imports a `Button` — so the app passes the device's
   * answer in as `initial` and is told about a new one through this. `apps/mobile` owns the disk
   * and proves the round trip; what belongs here is the shape of the report.
   */
  it('reports a chosen preference, so the app can put it on the device', () => {
    const onPreferenceChange = vi.fn();
    render(
      <ThemeProvider systemScheme="light" onPreferenceChange={onPreferenceChange}>
        <Harness to="dark" />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button'));
    expect(onPreferenceChange).toHaveBeenCalledWith('dark');
  });

  it('reports the resolved bench when the toggle leaves the system, not the word "system"', () => {
    // `toggle` is what the Settings switch calls, and its first press has to become a real
    // preference: reporting `system` back would store the very thing the user just left.
    const onPreferenceChange = vi.fn();
    function Toggler() {
      const { toggle } = useTheme();
      return (
        <Pressable accessibilityRole="button" onPress={toggle}>
          <Text>flip</Text>
        </Pressable>
      );
    }
    render(
      <ThemeProvider systemScheme="dark" onPreferenceChange={onPreferenceChange}>
        <Toggler />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button'));
    expect(onPreferenceChange).toHaveBeenCalledWith('light');
  });

  it('says nothing about the preference it was handed, so a cold start writes back no echo', () => {
    const onPreferenceChange = vi.fn();
    render(
      <ThemeProvider initial="dark" systemScheme="light" onPreferenceChange={onPreferenceChange}>
        <Text>board</Text>
      </ThemeProvider>,
    );

    expect(screen.getByText('board').style.color).toBe(rgb(night.text));
    expect(onPreferenceChange).not.toHaveBeenCalled();
  });
});
