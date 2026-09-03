// @vitest-environment jsdom
/**
 * The settings screen (FR-15).
 *
 * Appearance is the first real setting to land, and this file exists because it is now the
 * *only* place it lives. The board briefly carried a second control for the same preference,
 * which meant one setting reachable in two places under two different vocabularies; removing it
 * left Settings load-bearing, and nothing had ever asserted that the control there works.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SettingsScreen from '../app/settings';
import { renderScreen } from './screen';

afterEach(cleanup);

/** `Switch` announces itself with `role="switch"` and carries its state in `aria-checked`. */
function darkMode(): HTMLElement {
  return screen.getByRole('switch', { name: 'Dark mode' });
}

function isOn(): boolean {
  return darkMode().getAttribute('aria-checked') === 'true';
}

describe('appearance', () => {
  it('is one switch, named the way a phone names it', () => {
    renderScreen(<SettingsScreen />);

    // Not "Day" and "Night". Those name this design world's two palettes, and Settings is where
    // someone goes to recognise a thing rather than to admire it. And not a third "System"
    // choice either: the system is where the preference starts, not a state to be picked.
    expect(darkMode()).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('reads the board on screen, so the first press moves it', () => {
    // The harness pins the light board. Were the switch reading the stored *preference* rather
    // than the resolved scheme, a cold install under a dark phone would show an off switch on a
    // dark screen, and the first press would appear to do nothing.
    renderScreen(<SettingsScreen />);
    expect(isOn()).toBe(false);

    fireEvent.click(darkMode());
    expect(isOn()).toBe(true);

    fireEvent.click(darkMode());
    expect(isOn()).toBe(false);
  });
});
