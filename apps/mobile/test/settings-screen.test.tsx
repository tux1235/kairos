// @vitest-environment jsdom
/**
 * The settings screen (FR-15).
 *
 * It is now the only place appearance lives, and the only place the week's shape and the working
 * day are set at all. What is asserted here is the screen's own behaviour: that each control
 * reads the value it is about to change and reports the change once. What the board then *does*
 * with those values is `calendar-screen.test.tsx`, and what survives a relaunch is
 * `appearance-persistence.test.tsx` and `settings-persistence.test.tsx`.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SettingsScreen from '../app/settings';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import { renderScreen } from './screen';

afterEach(cleanup);

/** `Switch` announces itself with `role="switch"` and carries its state in `aria-checked`. */
function switchNamed(name: string): HTMLElement {
  return screen.getByRole('switch', { name });
}

function isOn(name: string): boolean {
  return switchNamed(name).getAttribute('aria-checked') === 'true';
}

/** The live cell of a segmented control, by the group it belongs to. */
function liveCell(group: string): string {
  const cells = within(screen.getByRole('tablist', { name: group })).getAllByRole('tab');
  const live = cells.find((cell) => cell.getAttribute('aria-selected') === 'true');
  if (live === undefined) throw new Error('Nothing selected in ' + group);
  return live.textContent ?? '';
}

describe('appearance', () => {
  it('is one switch, named the way a phone names it', () => {
    renderScreen(<SettingsScreen />);

    // Not "Day" and "Night". Those name this design world's two palettes, and Settings is where
    // someone goes to recognise a thing rather than to admire it. And not a third "System"
    // choice either: the system is where the preference starts, not a state to be picked.
    expect(switchNamed('Dark mode')).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: /appearance|theme|dark/i })).toBeNull();
  });

  it('reads the board on screen, so the first press moves it', () => {
    // The harness pins the light board. Were the switch reading the stored *preference* rather
    // than the resolved scheme, a cold install under a dark phone would show an off switch on a
    // dark screen, and the first press would appear to do nothing.
    renderScreen(<SettingsScreen />);
    expect(isOn('Dark mode')).toBe(false);

    fireEvent.click(switchNamed('Dark mode'));
    expect(isOn('Dark mode')).toBe(true);

    fireEvent.click(switchNamed('Dark mode'));
    expect(isOn('Dark mode')).toBe(false);
  });
});

describe('first day of week (FR-15)', () => {
  it('offers the two days a week is actually started on, and no others', () => {
    renderScreen(<SettingsScreen />);

    const cells = within(screen.getByRole('tablist', { name: 'First day of week' })).getAllByRole(
      'tab',
    );
    expect(cells.map((cell) => cell.textContent)).toEqual(['Sunday', 'Monday']);
  });

  it('shows the day the calendar is on, and moves when the other is pressed', () => {
    renderScreen(<SettingsScreen />);
    expect(liveCell('First day of week')).toBe('Monday');

    fireEvent.click(screen.getByRole('tab', { name: 'Sunday' }));
    expect(liveCell('First day of week')).toBe('Sunday');
  });
});

describe('week numbers (FR-15)', () => {
  it('is off until it is asked for, and says which view carries it', () => {
    renderScreen(<SettingsScreen />);

    expect(isOn('Week numbers')).toBe(false);
    fireEvent.click(switchNamed('Week numbers'));
    expect(isOn('Week numbers')).toBe(true);
    expect(screen.getByText(/gutter beside the month/i)).toBeTruthy();
  });
});

describe('working hours (FR-15)', () => {
  /** The row is a reading, and the reading is the control. */
  function row(): HTMLElement {
    return screen.getByRole('button', { name: /^Working hours,/ });
  }

  it('reads in the one clock, and opens the wheels that set it', () => {
    renderScreen(<SettingsScreen />);
    expect(row().textContent).toBe('09:00 – 17:00');
    expect(screen.queryByRole('button', { name: /Working day start/ })).toBeNull();

    fireEvent.click(row());
    expect(screen.getByRole('button', { name: 'Working day start, 09' })).toBeTruthy();
  });

  it('changes the reading behind the sheet as the wheel comes to rest', () => {
    renderScreen(<SettingsScreen />);
    fireEvent.click(row());
    fireEvent.click(screen.getByRole('button', { name: 'Working day start, 07' }));

    expect(row().textContent).toBe('07:00 – 17:00');
  });

  it('starts from whatever the device already had', () => {
    renderScreen(<SettingsScreen />, 1280, {
      ...DEFAULT_SETTINGS,
      workingHours: { startHour: 6, endHour: 14 },
    });
    expect(row().textContent).toBe('06:00 – 14:00');
  });
});

describe('what is deliberately not here', () => {
  it('has no default-alert control, because nothing in the client can fire one yet (FR-6)', () => {
    // FR-15 names it, and it ships with the reminders that read it. A picker storing a time no
    // code reads is a control that says it does something it does not.
    renderScreen(<SettingsScreen />);
    expect(screen.queryByText(/alert/i)).toBeNull();
  });

  it('has no second density control: the view plane owns that one', () => {
    // One stored value with two disclosures is the mistake the appearance setting already made
    // once. Density lives beside the control that chooses the month.
    renderScreen(<SettingsScreen />);
    expect(screen.queryByText(/density/i)).toBeNull();
  });
});
