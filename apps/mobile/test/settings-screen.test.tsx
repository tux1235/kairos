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
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SettingsScreen from '../app/settings';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import { notificationState } from './expo-notifications';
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

describe('default alerts (FR-15, FR-6)', () => {
  /** Each default is a reading, and the reading is the control. */
  function row(kind: 'Timed' | 'All-day'): HTMLElement {
    return screen.getByRole('button', { name: new RegExp('^' + kind + ' event alerts,') });
  }

  it('ships a warning before a meeting and silence for an all-day event', () => {
    // A meeting is a thing you have to arrive at. An all-day event is a fact about the day, and
    // a push about every one of them is what makes people turn a calendar's alerts off.
    renderScreen(<SettingsScreen />);

    expect(row('Timed').textContent).toBe('10 minutes before');
    expect(row('All-day').textContent).toBe('None');
  });

  it('opens one list at a time, and it is the list the row that was pressed names', () => {
    renderScreen(<SettingsScreen />);

    fireEvent.click(row('All-day'));
    // The four all-day offsets, plus the list's own `None`.
    expect(screen.getAllByRole('checkbox')).toHaveLength(4 + 1);
    expect(
      screen.getByRole('checkbox', { name: 'All-day event alerts, On the day, 09:00' }),
    ).toBeTruthy();
  });

  it('changes the reading behind the sheet as an alert is ticked', () => {
    renderScreen(<SettingsScreen />);

    fireEvent.click(row('Timed'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Timed event alerts, 1 day before' }));

    expect(row('Timed').textContent).toBe('10 minutes before +1');
  });

  it('draws the all-day list against the working day the settings actually hold', () => {
    renderScreen(<SettingsScreen />, 1280, {
      ...DEFAULT_SETTINGS,
      workingHours: { startHour: 6, endHour: 14 },
    });

    fireEvent.click(row('All-day'));
    expect(
      screen.getByRole('checkbox', { name: 'All-day event alerts, On the day, 06:00' }),
    ).toBeTruthy();
  });
});

describe('whether an alert will arrive at all (FR-6)', () => {
  it('offers a way to allow them on a phone that has not been asked', () => {
    renderScreen(<SettingsScreen />);

    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(screen.getByText(/cannot raise an alert until the phone allows it/i)).toBeTruthy();
  });

  it('asks the OS when it is pressed, and says so once the answer is yes', async () => {
    renderScreen(<SettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));

    await waitFor(() => expect(screen.getByText('On this device')).toBeTruthy());
    expect(notificationState.asked).toBe(true);
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('sends someone who has already refused to the phone, not to a button that cannot help', () => {
    renderScreen(<SettingsScreen />, 1280, DEFAULT_SETTINGS, 'denied');

    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    expect(screen.getByText('Blocked')).toBeTruthy();
    expect(screen.getByText(/in the phone/i)).toBeTruthy();
  });

  it('says plainly that a browser will not deliver one, and keeps the controls usable', () => {
    renderScreen(<SettingsScreen />, 1280, DEFAULT_SETTINGS, 'unsupported');

    expect(screen.getByText('Not in a browser')).toBeTruthy();
    expect(screen.getByText(/arrive on the phone/i)).toBeTruthy();
    // The event still records what was asked for, so the defaults are not disabled.
    expect(screen.getByRole('button', { name: /^Timed event alerts,/ })).toBeTruthy();
  });

  it('counts what is waiting once alerts can be delivered', () => {
    renderScreen(<SettingsScreen />, 1280, DEFAULT_SETTINGS, 'granted');

    // Reminders are the one feature whose working state is invisible until it is too late to
    // check, so the screen says how many are laid down. Nothing is, on an empty test calendar.
    expect(screen.getByText(/No alerts are waiting/i)).toBeTruthy();
  });
});

describe('the alarm row (#49)', () => {
  /** The phone's own screen, reached from here. `renderScreen`'s last argument is the platform. */
  const withScreen = (ui: Parameters<typeof renderScreen>[0]) =>
    renderScreen(ui, 1280, DEFAULT_SETTINGS, 'granted', true);

  it('says an alarm is silent, which is the opposite of what the word promises', () => {
    // The row used to name a *place* — the phone's settings — because the sound was the phone's
    // and this app did not hold it. Kairos now creates the channel silent, so the value is ours
    // to state, and somebody who ticks Alarm expecting a noise has to learn it here.
    withScreen(<SettingsScreen />);

    expect(screen.getByText('Vibration, no sound')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy();
  });

  it('hands the question to the phone when pressed', () => {
    withScreen(<SettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    // Nothing comes back and nothing is stored: what the user changes on that screen belongs to
    // the channel. That the intent is sent at all is a device-pass line, not a jsdom one.
    expect(screen.getByText('Vibration, no sound')).toBeTruthy();
  });

  it('keeps its reading and loses its button on iOS', () => {
    // The switch is drawn on the event on every target, because an alarm is a fact about the
    // event and not about the phone it was typed on. So on iOS the flag is stored and then not
    // honoured, and this row is the only place that says so — the alerts still arrive, in the
    // ordinary voice. The button goes because iOS files by category rather than channel and has
    // no screen to open; a control that leads nowhere is worse than a missing one.
    renderScreen(<SettingsScreen />, 1280, DEFAULT_SETTINGS, 'granted', false, undefined, 'alert');

    expect(screen.getByText('Not on iPhone yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    // And the note says what happens instead, so the row is not read as the feature failing.
    expect(screen.getByText(/arrive as ordinary notifications/i)).toBeTruthy();
  });

  it('is absent in a browser, where nothing arrives at all', () => {
    // `none` is a different answer from `alert`, not a quieter one: there is no reading to give
    // because nothing is delivered, and the Notifications row already says alerts are kept with
    // the event and delivered on a phone. Saying it twice would not make it truer.
    renderScreen(<SettingsScreen />);

    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(screen.queryByText('Vibration, no sound')).toBeNull();
    expect(screen.queryByText('Not on iPhone yet')).toBeNull();
  });
});

describe('what is deliberately not here', () => {
  it('has no quiet hours, no arrival alerts and no daily agenda push (FR-6)', () => {
    // The other three clauses of FR-6, and none of them is a settings row yet: quiet hours needs
    // an answer to what an alert inside the window does, arrival alerts need a geocoder and a
    // background-location permission, and a daily agenda push needs its text worked out at the
    // moment it fires, which a local notification cannot do.
    renderScreen(<SettingsScreen />);
    expect(screen.queryByText(/quiet hours/i)).toBeNull();
    expect(screen.queryByText(/arriv/i)).toBeNull();
    expect(screen.queryByText(/daily agenda/i)).toBeNull();
  });

  it('has no second density control: the view plane owns that one', () => {
    // One stored value with two disclosures is the mistake the appearance setting already made
    // once. Density lives beside the control that chooses the month.
    renderScreen(<SettingsScreen />);
    expect(screen.queryByText(/density/i)).toBeNull();
  });
});
