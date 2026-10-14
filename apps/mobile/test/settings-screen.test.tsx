// @vitest-environment jsdom
/**
 * The Settings screens (FR-15): the index and its four sections.
 *
 * Settings is the only place appearance lives, and the only place the week's shape and the working
 * day are set at all. What is asserted here is the screen's own behaviour: that each control
 * reads the value it is about to change and reports the change once. What the board then *does*
 * with those values is `calendar-screen.test.tsx`, and what survives a relaunch is
 * `appearance-persistence.test.tsx` and `settings-persistence.test.tsx`.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import SettingsIndex from '../app/(app)/settings/index';
import CalendarSettings from '../app/(app)/settings/calendar';
import NotificationSettings from '../app/(app)/settings/notifications';
import SystemSettings from '../app/(app)/settings/system';
import AccountSettings from '../app/(app)/settings/account';
import { navigation, resetNavigation } from './expo-router';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import { notificationState } from './expo-notifications';
import { renderScreen } from './screen';
import { seedDemoCalendar } from './fixtures/calendar';
import { EVENTS_KEY, parseStoredEvents } from '../src/event-storage';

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

describe('the index', () => {
  beforeEach(resetNavigation);

  /** The index, under the accounts it reads (#165) — which `renderScreen` now mounts (#250). */
  const Index = () => <SettingsIndex />;

  /** A section row: its name, then the reading it opens on. */
  function section(name: string): HTMLElement {
    return screen.getByRole('button', { name: new RegExp('^' + name + ', ') });
  }

  it('lists the five sections in the order a person comes looking, and nothing else', () => {
    renderScreen(<Index />);

    expect(screen.getAllByRole('button').map((row) => row.getAttribute('aria-label'))).toEqual([
      'Calendar, Monday · 09:00 – 17:00',
      'Accounts, Not in this build',
      'Notifications, Not allowed yet',
      'System, Light · Europe/Zagreb',
      'Account, Not in this build',
    ]);
  });

  it('reads each section’s state rather than describing it', () => {
    renderScreen(
      <Index />,
      1280,
      { ...DEFAULT_SETTINGS, weekStartsOn: 0, workingHours: { startHour: 7, endHour: 15 } },
      'denied',
    );

    expect(section('Calendar').textContent).toBe('CalendarSunday · 07:00 – 15:00');
    expect(section('Notifications').textContent).toBe('NotificationsBlocked');
  });

  it('says the working day is off rather than reading hours that do nothing (#683)', () => {
    renderScreen(<Index />, 1280, { ...DEFAULT_SETTINGS, workingHoursOn: false });

    expect(section('Calendar').textContent).toBe('CalendarMonday · Working hours off');
  });

  it('opens the section a row names', () => {
    renderScreen(<Index />);

    fireEvent.click(section('Calendar'));
    fireEvent.click(section('Accounts'));
    fireEvent.click(section('Notifications'));
    fireEvent.click(section('System'));
    fireEvent.click(section('Account'));

    expect(navigation().push.mock.calls.map(([href]) => href)).toEqual([
      '/settings/calendar',
      '/settings/accounts',
      '/settings/notifications',
      '/settings/system',
      '/settings/account',
    ]);
  });
});

describe('a section', () => {
  beforeEach(resetNavigation);

  it('names itself and goes back to Settings', () => {
    renderScreen(<CalendarSettings />);

    expect(screen.getByRole('heading', { name: 'Calendar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    expect(navigation().back).toHaveBeenCalledTimes(1);
  });

  it('holds only its own rows', () => {
    renderScreen(<SystemSettings />);

    expect(switchNamed('Dark mode')).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: 'First day of week' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Timed event alerts,/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear calendar' })).toBeNull();
  });
});

describe('appearance', () => {
  it('is one switch, named the way a phone names it', () => {
    renderScreen(<SystemSettings />);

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
    renderScreen(<SystemSettings />);
    expect(isOn('Dark mode')).toBe(false);

    fireEvent.click(switchNamed('Dark mode'));
    expect(isOn('Dark mode')).toBe(true);

    fireEvent.click(switchNamed('Dark mode'));
    expect(isOn('Dark mode')).toBe(false);
  });
});

describe('first day of week (FR-15)', () => {
  it('offers the two days a week is actually started on, and no others', () => {
    renderScreen(<CalendarSettings />);

    const cells = within(screen.getByRole('tablist', { name: 'First day of week' })).getAllByRole(
      'tab',
    );
    expect(cells.map((cell) => cell.textContent)).toEqual(['Sunday', 'Monday']);
  });

  it('shows the day the calendar is on, and moves when the other is pressed', () => {
    renderScreen(<CalendarSettings />);
    expect(liveCell('First day of week')).toBe('Monday');

    fireEvent.click(screen.getByRole('tab', { name: 'Sunday' }));
    expect(liveCell('First day of week')).toBe('Sunday');
  });
});

describe('the calendars (FR-13)', () => {
  it('has no group on a device’s own calendar, which has no calendar rows to colour or hide', () => {
    // The web target and a signed-out phone (owner, 2026-09-16). The rows themselves are
    // `packages/ui`'s `calendar-list.test.tsx`; the synced store's calendars, `synced-calendar`.
    renderScreen(<CalendarSettings />);

    expect(screen.queryByRole('switch', { name: /^Show / })).toBeNull();
    expect(screen.queryByText(/Hidden calendars/)).toBeNull();
  });
});

describe('week numbers (FR-15)', () => {
  it('is off until it is asked for, and says which view carries it', () => {
    renderScreen(<CalendarSettings />);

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
    renderScreen(<CalendarSettings />);
    expect(row().textContent).toBe('09:00 – 17:00');
    expect(screen.queryByRole('button', { name: /Working day start/ })).toBeNull();

    fireEvent.click(row());
    expect(screen.getByRole('button', { name: 'Working day start, 09' })).toBeTruthy();
  });

  it('changes the reading behind the sheet as the wheel comes to rest', () => {
    renderScreen(<CalendarSettings />);
    fireEvent.click(row());
    fireEvent.click(screen.getByRole('button', { name: 'Working day start, 07' }));

    expect(row().textContent).toBe('07:00 – 17:00');
  });

  it('starts from whatever the device already had', () => {
    renderScreen(<CalendarSettings />, 1280, {
      ...DEFAULT_SETTINGS,
      workingHours: { startHour: 6, endHour: 14 },
    });
    expect(row().textContent).toBe('06:00 – 14:00');
  });

  it('turns off with a switch, which takes the hours away and says what off does (#683)', () => {
    renderScreen(<CalendarSettings />);
    expect(isOn('Working hours')).toBe(true);
    expect(screen.queryByText(/use the whole day/)).toBeNull();

    fireEvent.click(switchNamed('Working hours'));

    expect(isOn('Working hours')).toBe(false);
    expect(screen.queryByRole('button', { name: /^Working hours,/ })).toBeNull();
    expect(screen.getByText('Free time and Find a time use the whole day.')).toBeTruthy();

    fireEvent.click(switchNamed('Working hours'));
    expect(row().textContent).toBe('09:00 – 17:00');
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
    renderScreen(<NotificationSettings />);

    expect(row('Timed').textContent).toBe('10 minutes before');
    expect(row('All-day').textContent).toBe('None');
  });

  it('opens one list at a time, and it is the list the row that was pressed names', () => {
    renderScreen(<NotificationSettings />);

    fireEvent.click(row('All-day'));
    // The four all-day offsets, plus the list's own `None`.
    expect(screen.getAllByRole('checkbox')).toHaveLength(4 + 1);
    expect(
      screen.getByRole('checkbox', { name: 'All-day event alerts, On the day, 09:00' }),
    ).toBeTruthy();
  });

  it('changes the reading behind the sheet as an alert is ticked', () => {
    renderScreen(<NotificationSettings />);

    fireEvent.click(row('Timed'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Timed event alerts, 1 day before' }));

    expect(row('Timed').textContent).toBe('10 minutes before +1');
  });

  it('draws the all-day list against the working day the settings actually hold', () => {
    renderScreen(<NotificationSettings />, 1280, {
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
    renderScreen(<NotificationSettings />);

    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(screen.getByText(/cannot raise an alert until the phone allows it/i)).toBeTruthy();
  });

  it('asks the OS when it is pressed, and says so once the answer is yes', async () => {
    renderScreen(<NotificationSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));

    await waitFor(() => expect(screen.getByText('On this device')).toBeTruthy());
    expect(notificationState.asked).toBe(true);
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('sends someone who has already refused to the phone, not to a button that cannot help', () => {
    renderScreen(<NotificationSettings />, 1280, DEFAULT_SETTINGS, 'denied');

    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    expect(screen.getByText('Blocked')).toBeTruthy();
    expect(screen.getByText(/in the phone/i)).toBeTruthy();
  });

  it('says plainly that a browser will not deliver one, and keeps the controls usable', () => {
    renderScreen(<NotificationSettings />, 1280, DEFAULT_SETTINGS, 'unsupported');

    expect(screen.getByText('Not in a browser')).toBeTruthy();
    expect(screen.getByText(/arrive on the phone/i)).toBeTruthy();
    // The event still records what was asked for, so the defaults are not disabled.
    expect(screen.getByRole('button', { name: /^Timed event alerts,/ })).toBeTruthy();
  });

  it('counts what is waiting once alerts can be delivered', () => {
    renderScreen(<NotificationSettings />, 1280, DEFAULT_SETTINGS, 'granted');

    // Reminders are the one feature whose working state is invisible until it is too late to
    // check, so the screen says how many are laid down. Nothing is, on an empty test calendar.
    expect(screen.getByText(/No alerts are waiting/i)).toBeTruthy();
  });
});

describe('the alarm (#97)', () => {
  it('has no row in Settings, even on a phone that delivers alarms', () => {
    // The owner's call on 2026-09-13: the editor's Alarm switch is the whole of the alarm — on
    // vibrates, off leaves only the alerts' sound — so there is no setting to state or open here.
    // It also ends #97's first half: a row that led into channel settings Android hides while
    // notifications are denied was the thing that could not be reached.
    renderScreen(<NotificationSettings />, 1280, DEFAULT_SETTINGS, 'granted', true);

    expect(screen.queryByText('Alarm')).toBeNull();
    expect(screen.queryByText('Vibration, no sound')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
  });
});

describe('what is deliberately not here', () => {
  it('has no quiet hours, no arrival alerts and no daily agenda push (FR-6)', () => {
    // The other three clauses of FR-6, and none of them is a settings row yet: quiet hours needs
    // an answer to what an alert inside the window does, arrival alerts need a geocoder and a
    // background-location permission, and a daily agenda push needs its text worked out at the
    // moment it fires, which a local notification cannot do.
    renderScreen(<NotificationSettings />);
    expect(screen.queryByText(/quiet hours/i)).toBeNull();
    expect(screen.queryByText(/arriv/i)).toBeNull();
    expect(screen.queryByText(/daily agenda/i)).toBeNull();
  });

  it('has no second density control: the view plane owns that one', () => {
    // One stored value with two disclosures is the mistake the appearance setting already made
    // once. Density lives beside the control that chooses the month.
    renderScreen(<CalendarSettings />);
    expect(screen.queryByText(/density/i)).toBeNull();
  });
});

describe('clearing the calendar', () => {
  const button = (name: string) => screen.getByRole('button', { name });

  it('counts the events it would clear', async () => {
    seedDemoCalendar();
    renderScreen(<AccountSettings />);

    expect(await screen.findByText('46 events')).toBeTruthy();
  });

  it('asks before deleting anything, and Cancel keeps every event', async () => {
    seedDemoCalendar();
    renderScreen(<AccountSettings />);
    await screen.findByText('46 events');

    fireEvent.click(button('Clear calendar'));
    // The sheet's modal can mount a beat after the press, so wait for it (it flaked on CI).
    expect(await screen.findByRole('button', { name: 'Delete 46 events' })).toBeTruthy();
    fireEvent.click(button('Cancel'));

    expect(screen.queryByRole('button', { name: 'Delete 46 events' })).toBeNull();
    expect(screen.getByText('46 events')).toBeTruthy();
    expect(parseStoredEvents(localStorage.getItem(EVENTS_KEY))).toHaveLength(46);
  });

  it('deletes every event once confirmed, and says how many went', async () => {
    seedDemoCalendar();
    renderScreen(<AccountSettings />);
    await screen.findByText('46 events');

    fireEvent.click(button('Clear calendar'));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete 46 events' }));

    expect(await screen.findByText('No events')).toBeTruthy();
    expect(screen.getByText('Deleted 46 events.')).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem(EVENTS_KEY)).toBe('[]'));
  });

  it('has nothing to clear on an empty calendar', async () => {
    renderScreen(<AccountSettings />);

    expect(await screen.findByText('No events')).toBeTruthy();
    expect(button('Clear calendar').getAttribute('aria-disabled')).toBe('true');
  });
});
