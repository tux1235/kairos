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

/** `Segmented` announces its cells as tabs, with the live one marked. */
function option(name: string): HTMLElement {
  return screen.getByRole('tab', { name });
}

function selected(): string | undefined {
  return screen
    .getAllByRole('tab')
    .find((tab) => tab.getAttribute('aria-selected') === 'true')
    ?.textContent?.trim();
}

describe('appearance', () => {
  it('offers the three choices a phone offers, in the words a phone uses', () => {
    renderScreen(<SettingsScreen />);

    // Not "Day" and "Night". Those name this design world's two palettes, and Settings is where
    // someone goes to recognise a thing rather than to admire it.
    for (const name of ['System', 'Light', 'Dark']) {
      expect(option(name)).toBeTruthy();
    }
    expect(screen.queryByRole('tab', { name: 'Night' })).toBeNull();
  });

  // That the preference *starts* at System is not observable here — the screen harness pins it,
  // the way `packages/ui`'s does, because `useColorScheme()` reports `light` under jsdom
  // whatever a test needs. It is asserted where the default actually lives, in
  // `packages/ui/test/components.test.tsx`.

  it('takes the choice, and can hand it back to the system', () => {
    renderScreen(<SettingsScreen />);

    fireEvent.click(option('Dark'));
    expect(selected()).toBe('Dark');

    // The way back matters more than the way out: a control that cannot return to System turns
    // a preference into a one-way door.
    fireEvent.click(option('System'));
    expect(selected()).toBe('System');
  });
});
