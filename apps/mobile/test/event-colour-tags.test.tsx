// @vitest-environment jsdom
/**
 * An event's own colour and tags on the real screen (FR-13, ADR-010).
 *
 * `packages/ui` proves the rows and their planes. What only exists here is the wiring: the
 * calendar's colour the sheet is handed for "put it back", the tags the calendar already uses, a
 * change to only the colour of one week that goes to the series without asking, and the rows
 * being drawn **on an account's calendar too** — `event` has `colour` and `tags` since `0006`
 * (#189), so what is chosen there reaches the account rather than stopping at this phone.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { EVENTS_KEY, parseStoredEvents } from '../src/event-storage';
import type { Calendar, DataSource } from '../src/calendar-store';
import { renderScreenReady } from './screen';

/** Which source the store says it is. The device's own calendar unless a test says otherwise. */
const source = vi.hoisted(() => ({ current: 'device' as DataSource }));
/** The account's calendars, where a test has some; the device's own store has none. */
const accountCalendars = vi.hoisted(() => ({ current: null as Calendar[] | null }));

vi.mock('../src/calendar-events', async () => {
  const { useLocalCalendarEvents } = await import('../src/local-calendar-events');
  return {
    useCalendarEvents: () => {
      const local = useLocalCalendarEvents();
      return {
        ...local,
        source: source.current,
        calendars: accountCalendars.current ?? local.calendars,
      };
    },
  };
});

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;
/** Tuesday 8 September 2026, 10:00–10:30 in Zagreb. */
const START = Date.parse('2026-09-08T08:00:00.000Z');
const GREEN = '#15803D';

function seed(events: Record<string, unknown>[]) {
  localStorage.setItem(
    EVENTS_KEY,
    JSON.stringify(
      events.map((event, index) => ({
        id: `local-${index + 1}`,
        startMs: START,
        endMs: START + 1_800_000,
        allDay: false,
        colour: '#3B82F6',
        location: '',
        notes: '',
        alerts: [],
        alarm: false,
        rrule: null,
        ...event,
      })),
    ),
  );
}

function stored() {
  return parseStoredEvents(localStorage.getItem(EVENTS_KEY)) ?? [];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  source.current = 'device';
  accountCalendars.current = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('on this device’s own calendar', () => {
  it('colours and tags an event, and keeps both across a relaunch', async () => {
    seed([{ title: 'Paper 2' }, { title: 'Paper 1', tags: ['Exam'] }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Colour, Calendar colour' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Colour, Green' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tags, None' }));
    // The other event's tag is offered, so this one is not filed under a second spelling of it.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tags, Exam' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    cleanup();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(stored().find((event) => event.title === 'Paper 2')).toMatchObject({
      colour: GREEN,
      ownColour: GREEN,
      tags: ['Exam'],
    });
    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));
    expect(screen.getByRole('button', { name: 'Colour, Green' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tags, Exam' })).toBeTruthy();
  });

  it('puts an event back in the calendar’s colour', async () => {
    seed([{ title: 'Paper 2', colour: GREEN, ownColour: GREEN }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Colour, Green' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Colour, Calendar colour' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(stored()[0]).toMatchObject({ colour: '#3B82F6', ownColour: null });
  });

  it('saves a new colour for one week of a series without asking which weeks', async () => {
    seed([{ title: 'Lecture', rrule: 'FREQ=WEEKLY' }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: /^Lecture/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Colour, Calendar colour' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Colour, Green' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('button', { name: /^Save changes to, / })).toBeNull();
    expect(stored()).toHaveLength(1);
    // On the series, where it began, and with no week changed on its own.
    expect(stored()[0]).toMatchObject({ ownColour: GREEN, colour: GREEN, startMs: START });
    expect(stored()[0]?.overrides ?? []).toEqual([]);
  });
});

describe('on an account’s calendar', () => {
  it('draws both rows, now that `event` has the columns (#189, 0006)', async () => {
    source.current = 'synced';
    seed([{ title: 'Paper 2' }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    expect(screen.getByRole('button', { name: /^Alerts, / })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Colour, / })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Tags, / })).toBeTruthy();
  });

  it('saves a colour chosen there, the same as on this device’s own calendar', async () => {
    source.current = 'synced';
    seed([{ title: 'Paper 2' }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Colour, Calendar colour' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Colour, Green' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(stored()[0]).toMatchObject({ ownColour: GREEN });
  });

  // #327: a mirrored calendar the provider only lets us read opens its events as a record. Any
  // change would be taken here and lost at the provider, so none is offered. Its colour still
  // shows, on the Calendar row: the editor is handed only the writable calendars (#236), so the
  // screen names and colours this one for it (#260, #326).
  it('opens an event in a calendar it may not write to as a record, in that calendar’s colour', async () => {
    const VIOLET = '#8B5CF6';
    source.current = 'synced';
    accountCalendars.current = [
      { id: 'holidays', name: 'Holidays', colour: VIOLET, visible: true, writable: false },
    ] as Calendar[];
    seed([{ title: 'Paper 2', calendarId: 'holidays', colour: VIOLET }]);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^Paper 2/ }));

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Colour, / })).toBeNull();
    expect(
      screen.getByText(
        "Kairos can only read Holidays, so this event can't be changed here. Tasks you add stay in Kairos.",
      ),
    ).toBeTruthy();
    // The dot leads the calendar's line, beside its name rather than inside it.
    const drawn = Array.from(
      screen
        .getByLabelText('Calendar, Holidays')
        .parentElement!.querySelectorAll<HTMLElement>('div'),
      (it) => it.style.backgroundColor,
    );
    // Printed in Violet's riso ink on the paper (#507), which is what the board draws it in too.
    expect(drawn).toContain('rgb(118, 91, 167)');
  });
});
