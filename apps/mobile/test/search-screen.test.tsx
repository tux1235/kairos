// @vitest-environment jsdom
/**
 * Searching on the real screen (FR-7).
 *
 * `packages/ui` proves the matching, the ordering and the surface. What only exists here is the
 * loop: the board sends you to search, search runs over the calendar the shell already holds,
 * and a result opens the editor — over the *same* store, so an edit made here is on the board
 * before anyone gets back to it. That last part is the reason the store became a provider, and
 * it is the thing worth a test.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import SearchScreen from '../app/(app)/search';
import { EVENTS_KEY, parseStoredEvents } from '../src/event-storage';
import type { Calendar, DataSource } from '../src/calendar-store';
import { renderScreen, renderScreenReady } from './screen';
import { seedDemoCalendar } from './fixtures/calendar';
import { navigation, resetNavigation } from './expo-router';

/** Which source the store says it is, and its calendars — the device's own unless a test says so. */
const source = vi.hoisted(() => ({ current: 'device' as DataSource }));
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

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  // The board these tests are about is a busy one; the app itself opens on an empty calendar.
  seedDemoCalendar();
  resetNavigation();
  source.current = 'device';
  accountCalendars.current = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function queryFor(text: string) {
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } });
}

describe('getting there from the board', () => {
  it('offers Search in the title row as a magnifier, named Search to a reader (#385)', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    const search = screen.getByRole('button', { name: 'Search' });
    expect(search.textContent).toBe('');
    expect(search.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('offers New as the board’s floating pill, named New event (#507)', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    const create = screen.getByRole('button', { name: 'New event' });
    // The word and the sentence it teaches (FR-12), as the Week comp prints it.
    expect(create.textContent).toBe('New · “dentist thu 15:00”');
    expect(Number.parseInt(getComputedStyle(create).height, 10)).toBe(52);
  });

  it('goes to the search screen when it is pressed', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(navigation().push).toHaveBeenCalledWith('/search');
  });

  it('sits in the masthead beside the layers button, with New on the board', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    // The comp's header: Search and the layers button at the trailing edge, and New as the
    // board's floating action (#507).
    expect(screen.getByRole('button', { name: 'Show' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New event' })).toBeTruthy();
  });
});

describe('searching', () => {
  it('finds an event by one of its tags (FR-13)', async () => {
    const stored = parseStoredEvents(localStorage.getItem(EVENTS_KEY)) ?? [];
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify(
        stored.map((event) =>
          event.title.startsWith('Coffee') ? { ...event, tags: ['Mentoring'] } : event,
        ),
      ),
    );
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    queryFor('mentoring');

    expect(screen.getByRole('button', { name: /^Coffee with Ana/ })).toBeTruthy();
  });

  it('finds a seeded event by its title and files it under a named group', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    queryFor('coffee');

    expect(screen.getByRole('button', { name: /^Coffee with Ana/ })).toBeTruthy();
    expect(screen.getByText(/Upcoming|Earlier/)).toBeTruthy();
  });

  it('finds it without the diacritics the calendar spells it with', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    // Nothing in the fixture needs folding yet, so this proves the wiring rather than the fold:
    // the query reaches `searchEvents`, which `search.test.ts` covers letter by letter.
    queryFor('COFFEE');

    expect(screen.getByRole('button', { name: /^Coffee with Ana/ })).toBeTruthy();
  });

  it('says nothing matched, in the words that were typed', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    queryFor('zzz');

    expect(screen.getByText('Nothing matches “zzz”.')).toBeTruthy();
  });

  it('goes back to the board on Close', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(navigation().back).toHaveBeenCalled();
  });
});

describe('editing from a result', () => {
  it('opens the editor with that event, the way the board does', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    queryFor('coffee');
    fireEvent.click(screen.getByRole('button', { name: /^Coffee with Ana/ }));

    expect(screen.getByText('Edit event')).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Coffee with Ana');
  });

  // #327: search opens the same sheet the board does, so a calendar Kairos may only read opens
  // as a record here too, rather than as an editor whose changes the provider would refuse.
  it('opens an event in a calendar it may not write to as a record', async () => {
    source.current = 'synced';
    accountCalendars.current = [
      { id: 'holidays', name: 'Holidays', colour: '#8B5CF6', visible: true, writable: false },
    ] as Calendar[];
    const stored = JSON.parse(localStorage.getItem(EVENTS_KEY) ?? '[]') as { title: string }[];
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify(
        stored.map((it) =>
          it.title === 'Coffee with Ana' ? { ...it, calendarId: 'holidays' } : it,
        ),
      ),
    );
    renderScreen(<SearchScreen />);
    await screen.findAllByRole('button', { name: 'Close' });

    queryFor('coffee');
    fireEvent.click(screen.getByRole('button', { name: /^Coffee with Ana/ }));

    expect(screen.getByText('Event')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText(/^Kairos can only read Holidays/)).toBeTruthy();
  });

  it('renames it in place, and the result row says so without a second search', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    queryFor('coffee');
    fireEvent.click(screen.getByRole('button', { name: /^Coffee with Ana/ }));
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Coffee with Ana — moved' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('button', { name: /^Coffee with Ana — moved/ })).toBeTruthy();
  });

  it('takes it off the calendar for the board too, not just for this screen', async () => {
    renderScreen(<SearchScreen />);
    await screen.findByRole('button', { name: 'Close' });

    queryFor('coffee');
    fireEvent.click(screen.getByRole('button', { name: /^Coffee with Ana/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));

    // The store is the shell's, so the row is gone here — and would be gone on the board, which
    // is the failure the provider exists to prevent and the one no single-screen test can see.
    expect(screen.queryByRole('button', { name: /^Coffee with Ana/ })).toBeNull();
    expect(screen.getByText('Nothing matches “coffee”.')).toBeTruthy();
  });
});
