// @vitest-environment jsdom
/**
 * An event's tasks on the real screens (#467, ADR-022), on a signed-out device.
 *
 * `event-tasks.test.ts` proves the rules and `packages/ui` the sheets. What lives only here is the
 * loop the shape brief asks for: "Bring lab coat" added to Tuesday's lab from the event editor is
 * kept with the event's Save and nowhere else, shows in the Tasks tab with its event, and stays
 * there, due when the lab was, when the lab is deleted.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CalendarScreen from '../app/(app)/index';
import SearchScreen from '../app/(app)/search';
import TasksScreen from '../app/(app)/tasks';
import { EVENTS_KEY } from '../src/event-storage';
import { TASKS_KEY } from '../src/local-tasks';
import type { Calendar } from '../src/calendar-store';
import { renderScreen, renderScreenReady } from './screen';
import { resetNavigation } from './expo-router';

/** The calendars the store reports, where a test has a read-only one; else the device's own. */
const accountCalendars = vi.hoisted(() => ({ current: null as Calendar[] | null }));

vi.mock('../src/calendar-events', async () => {
  const { useLocalCalendarEvents } = await import('../src/local-calendar-events');
  return {
    useCalendarEvents: () => {
      const local = useLocalCalendarEvents();
      return { ...local, calendars: accountCalendars.current ?? local.calendars };
    },
  };
});

/** 11:00 on Saturday 3 October 2026 in Europe/Zagreb, the harness's home zone. */
const NOW = Date.parse('2026-10-03T09:00:00.000Z');
/** Tuesday 6 October 2026, 14:00 in Zagreb (CEST, +2). */
const TUE_1400 = Date.UTC(2026, 9, 6, 12);

const lab = {
  id: 'local-1',
  title: 'Chemistry lab',
  startMs: TUE_1400,
  endMs: TUE_1400 + 2 * 3_600_000,
  allDay: false,
  colour: '#3B82F6',
  location: '',
  notes: '',
  alerts: [],
  alarm: false,
  ownColour: null,
  tags: [],
  rrule: null,
};

const coat = {
  id: 'coat',
  title: 'Bring lab coat',
  dueMs: TUE_1400,
  allDay: false,
  done: false,
  eventId: 'local-1',
  occurrenceStartMs: TUE_1400,
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  resetNavigation();
  accountCalendars.current = null;
  await AsyncStorage.setItem(EVENTS_KEY, JSON.stringify([lab]));
});

afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await AsyncStorage.clear();
});

async function storedTasks(): Promise<Record<string, unknown>[]> {
  return JSON.parse((await AsyncStorage.getItem(TASKS_KEY)) ?? '[]') as Record<string, unknown>[];
}

/** Open the lab in the editor, through search: the board's own tap, without a grid to aim at. */
async function openLab() {
  renderScreen(<SearchScreen />);
  await screen.findByRole('button', { name: 'Close' });
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'lab' } });
  fireEvent.click(screen.getByRole('button', { name: /^Chemistry lab/ }));
}

function addTask(title: string) {
  // On the editor's New task pop-up (#694).
  fireEvent.click(screen.getByRole('button', { name: 'Add a task' }));
  const plane = within(screen.getByTestId('sheet-plane'));
  fireEvent.change(plane.getByLabelText('Task'), { target: { value: title } });
  fireEvent.click(plane.getByRole('button', { name: 'Add' }));
}

describe('a task added in the event editor', () => {
  it('is kept with the event’s Save, on the occurrence, and not before', async () => {
    await openLab();
    addTask('Bring lab coat');
    expect(await storedTasks()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await vi.waitFor(async () =>
      expect(await storedTasks()).toMatchObject([
        { title: 'Bring lab coat', eventId: 'local-1', occurrenceStartMs: TUE_1400, done: false },
      ]),
    );
  });

  it('is thrown away with Cancel', async () => {
    await openLab();
    addTask('Bring lab coat');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // A beat for a write that must not happen.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await storedTasks()).toEqual([]);
  });

  it('opens with the occurrence’s tasks, and ticks one with the event’s Save', async () => {
    await AsyncStorage.setItem(TASKS_KEY, JSON.stringify([coat]));
    await openLab();

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Bring lab coat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await vi.waitFor(async () => expect(await storedTasks()).toMatchObject([{ done: true }]));
  });
});

// #544: an event in a calendar Kairos can only read stays a record, but its tasks are the
// owner's own. The record has no Save, so closing it is what keeps them.
describe('a task added to an event Kairos can only read', () => {
  beforeEach(async () => {
    accountCalendars.current = [
      { id: 'timetable', name: 'Timetable', colour: '#8B5CF6', visible: true, writable: false },
    ] as Calendar[];
    await AsyncStorage.setItem(EVENTS_KEY, JSON.stringify([{ ...lab, calendarId: 'timetable' }]));
  });

  it('is kept when the record closes, from search', async () => {
    await openLab();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    addTask('Bring lab coat');

    // The record's own Close, drawn last: search and the sheet's scrim read Close too.
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);

    await vi.waitFor(async () =>
      expect(await storedTasks()).toMatchObject([
        { title: 'Bring lab coat', eventId: 'local-1', occurrenceStartMs: TUE_1400 },
      ]),
    );
  });

  it('is kept when the record closes, from the board', async () => {
    // Friday 2 October, 14:00: in the week the board opens on.
    const FRI_1400 = Date.UTC(2026, 9, 2, 12);
    await AsyncStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([
        { ...lab, calendarId: 'timetable', startMs: FRI_1400, endMs: FRI_1400 + 7_200_000 },
      ]),
    );
    await renderScreenReady(<CalendarScreen />, 1280);
    fireEvent.click(screen.getByRole('button', { name: /^Chemistry lab/ }));
    addTask('Bring lab coat');
    // The record's own Close, drawn last: the sheet's scrim reads Close too.
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);

    await vi.waitFor(async () =>
      expect(await storedTasks()).toMatchObject([
        { title: 'Bring lab coat', eventId: 'local-1', occurrenceStartMs: FRI_1400 },
      ]),
    );
  });
});

describe('a Save that changed only the tasks', () => {
  it('leaves a repeating event exactly as stored, one week’s own changes included', async () => {
    const weekly = {
      ...lab,
      rrule: 'FREQ=WEEKLY',
      overrides: [{ at: TUE_1400 + 7 * 86_400_000, patch: { title: 'Chemistry lab — practical' } }],
    };
    await AsyncStorage.setItem(EVENTS_KEY, JSON.stringify([weekly]));
    const before = await AsyncStorage.getItem(EVENTS_KEY);
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'lab' } });
    fireEvent.click(screen.getByRole('button', { name: /^Chemistry lab/ }));

    addTask('Bring lab coat');
    // No question about which occurrences: nothing about any of them changed.
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await vi.waitFor(async () => expect(await storedTasks()).toHaveLength(1));
    expect(await AsyncStorage.getItem(EVENTS_KEY)).toBe(before);
  });
});

describe('deleting an event with a task', () => {
  it('says the task stays, and leaves it standalone, due when the event was', async () => {
    await AsyncStorage.setItem(TASKS_KEY, JSON.stringify([coat]));
    await openLab();
    await screen.findByRole('checkbox', { name: 'Bring lab coat' });

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    const plane = within(screen.getByTestId('sheet-plane'));
    expect(plane.getByText('Delete Chemistry lab. Its 1 task stays in Tasks.')).toBeTruthy();
    fireEvent.click(plane.getByRole('button', { name: 'Delete event' }));

    await vi.waitFor(async () =>
      expect(await storedTasks()).toEqual([
        { id: 'coat', title: 'Bring lab coat', dueMs: TUE_1400, allDay: false, done: false },
      ]),
    );
  });
});

describe('an event’s task on the Tasks tab', () => {
  it('says its event and when it starts, and the sheet names the event for its due', async () => {
    await AsyncStorage.setItem(TASKS_KEY, JSON.stringify([coat]));
    renderScreen(<TasksScreen />);

    // The weekday and time are the machine's locale's, so only the event is asserted exactly.
    const row = await screen.findByRole('button', { name: /^Bring lab coat, Chemistry lab · / });
    fireEvent.click(row);
    expect(screen.getByText('With Chemistry lab')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Due' })).toBeNull();
  });
});

describe('an event’s task on the board', () => {
  it('is drawn inside its event, and not in the day’s band', async () => {
    // Today, so the week the board opens on has it.
    const today = Date.UTC(2026, 9, 3, 12);
    await AsyncStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([{ ...lab, startMs: today, endMs: today + 2 * 3_600_000 }]),
    );
    await AsyncStorage.setItem(
      TASKS_KEY,
      JSON.stringify([{ ...coat, dueMs: today, occurrenceStartMs: today }]),
    );
    await renderScreenReady(<CalendarScreen />, 1280);

    expect(await screen.findByRole('button', { name: /^Chemistry lab, .*1 task$/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Bring lab coat, task/ })).toBeNull();
  });
});
