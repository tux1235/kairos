// @vitest-environment jsdom
/**
 * The calendar screen's navigation (P2, FR-4).
 *
 * `packages/ui` already proves that a grid it is handed is drawn correctly. What lives only
 * here, and had no guard at all before this file, is which grid the screen asks for: the view
 * it opens on, the week-start snap, and how far a page moves. The last of those shipped broken —
 * Prev/Next were a silent no-op on the narrow week — so it is the case this file exists for.
 *
 * Assertions read day keys off the rendered cells rather than the header's range label: the
 * label is formatted with `Intl` in the viewer's locale and would otherwise make these tests
 * depend on the machine running them.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { BackHandler, Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import { dayCell, renderScreenReady, shownDayKeys } from './screen';
import { seedDemoCalendar } from './fixtures/calendar';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const TODAY = '2026-09-10';
/** The Monday of that week — the default first day of the week, and now a setting (FR-15). */
const WEEK_START = '2026-09-07';

/** A phone and a desktop. The week is seven days on both, which is what these two now guard. */
const PHONE = 390;
const DESKTOP = 1280;

beforeEach(() => {
  // Only `Date` is faked: the now rail's `useMinuteTick` schedules a real timeout to the next
  // minute boundary, and faking timers would leave that scheduled interval hanging in every test.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  // The board these tests are about is a busy one; the app itself opens on an empty calendar.
  seedDemoCalendar();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

/**
 * Page the board (#507). A phone swipes it, a screen reader adjusts the header's numeral, and a
 * keyboard on the web target presses the arrow keys, which is the one of the three jsdom can
 * drive. All three call the same step, so these tests keep asserting *where the board went*.
 */
function page(direction: 'Next' | 'Previous') {
  fireEvent.keyDown(document, { key: direction === 'Next' ? 'ArrowRight' : 'ArrowLeft' });
}

type ViewName = 'Day' | '3 days' | 'Week' | 'Month' | 'Agenda' | 'Year';

/** Change the view, the way a user does now: one press on its pill under the header (#507). */
function switchTo(view: ViewName) {
  fireEvent.click(screen.getByRole('tab', { name: view }));
}

/** The pill that is live. */
function liveView(): string | null {
  return (
    screen.getAllByRole('tab').find((tab) => tab.getAttribute('aria-selected') === 'true')
      ?.textContent ?? null
  );
}

/**
 * The way back to today: the poster numeral on the day views, the masthead's name on the month,
 * the agenda and the year. Inert, and announced as such, while today is already on the board.
 */
function todayControl(): HTMLElement {
  return screen.getByTestId('today');
}

function goToday() {
  fireEvent.click(todayControl());
}

/** `Pressable` announces its disabled state with `aria-disabled`; there is no `jest-dom` here. */
function todayIsInert(): boolean {
  return todayControl().getAttribute('aria-disabled') === 'true';
}

describe('the view it opens on', () => {
  it('opens on the week, snapped to the week start and with today on screen', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    const keys = shownDayKeys();
    expect(keys).toHaveLength(7);
    expect(keys[0]).toBe(WEEK_START);
    expect(keys).toContain(TODAY);
  });

  it('shows the whole week on a phone, not a slice of it', async () => {
    // The board used to drop to three columns under 600dp to keep them readable, which meant the
    // view whose job is "where does this week have room" could not show a week. Columns are
    // narrow now; the day view is one tap away for anything that needs reading.
    await renderScreenReady(<CalendarScreen />, PHONE);

    const keys = shownDayKeys();
    expect(keys).toHaveLength(7);
    expect(keys[0]).toBe(WEEK_START);
  });
});

describe('a window too short for the masthead and the board (#733)', () => {
  /** The window's height, as a browser zoomed in reports it. */
  function windowHeight(height: number) {
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: height,
      configurable: true,
    });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }

  it('scrolls the masthead away over the board, so the board keeps room of its own', async () => {
    await renderScreenReady(<CalendarScreen />, 320);
    const room = () => screen.getByTestId('board-room');
    expect(getComputedStyle(room()).overflowY).not.toBe('auto');

    // 320×256: a 1280×1024 browser at 400%, where the board was left 0px.
    windowHeight(256);
    expect(getComputedStyle(room()).overflowY).toBe('auto');
    expect(room().contains(screen.getByRole('heading', { level: 1 }))).toBe(true);
    expect(room().contains(dayCell(TODAY))).toBe(true);

    // Taller again: the masthead stays put over the board.
    windowHeight(800);
    expect(getComputedStyle(room()).overflowY).not.toBe('auto');
  });
});

describe('paging', () => {
  it('moves a phone week by a whole week', async () => {
    // The regression this harness was written for: the anchor used to be re-derived from the
    // week start on every render, which pinned the board to one Monday and made both pagers
    // do nothing at all on a phone.
    await renderScreenReady(<CalendarScreen />, PHONE);

    page('Next');
    expect(shownDayKeys()[0]).toBe('2026-09-14');

    page('Previous');
    page('Previous');
    expect(shownDayKeys()[0]).toBe('2026-08-31');
  });

  it('moves the wide week by seven days', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    page('Next');
    expect(shownDayKeys()[0]).toBe('2026-09-14');

    page('Previous');
    expect(shownDayKeys()[0]).toBe(WEEK_START);
  });

  it('moves the day view by one day', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');

    expect(shownDayKeys()).toEqual([TODAY]);

    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-11']);
  });

  it('moves the month view by a whole month, not by days', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');

    // A mid-month day is always inside the shown month rather than one of the grid's
    // leading or trailing outside days, so it identifies the month unambiguously.
    expect(shownDayKeys()).toContain('2026-09-15');

    page('Next');
    expect(shownDayKeys()).toContain('2026-10-15');
    expect(shownDayKeys()).not.toContain('2026-09-15');
  });
});

describe('what a page is called', () => {
  /**
   * The day views page by swiping, so the unit lives on the numeral's adjustments for a screen
   * reader; the month, agenda and year keep their arrows. Either way, "next" alone leaves a
   * reader to work out next *what*, so the name says the unit the step actually moves by.
   */
  it('names each arrow for the unit it actually moves by', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeTruthy();
  });
});

/**
 * Arrows on every view, on a phone too (owner, 2026-10-10, #589): the day views page by swiping
 * and by the pager's two arrows, on a row above the numeral as on the month. A computer got them
 * first (#563); a finger now has them as well.
 */
describe('the day views’ arrows', () => {
  it('pages the week with arrows on a phone', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Week');
    const first = shownDayKeys()[0];

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(shownDayKeys()[0]).not.toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(shownDayKeys()[0]).toBe(first);
  });

  it('pages the day and 3 days by their own spans', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Day');
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(shownDayKeys()).toEqual(['2026-09-11']);

    switchTo('3 days');
    const first = shownDayKeys()[0]!;
    fireEvent.click(screen.getByRole('button', { name: 'Next 3 days' }));
    expect(shownDayKeys()[0]).toBe(addDaysKey(first, 3));
  });
});

/**
 * The way up (owner, 2026-10-10, #589): Day and 3 days to the week, the week to the month, the
 * month and the agenda to the year, keeping the date in view. Named for where it goes, as a
 * page's Back is. The year is the top, with nothing above it.
 */
describe('the way up', () => {
  function up(to: string) {
    fireEvent.click(screen.getByRole('button', { name: `Back to ${to}` }));
  }

  it('climbs from a day to its week, its month and its year', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Day');
    page('Next');
    page('Next');
    page('Next'); // Sunday 13 September, the last day of the week it opened on

    up('Week');
    expect(liveView()).toBe('Week');
    expect(shownDayKeys()).toContain('2026-09-13');

    up('Month');
    expect(liveView()).toBe('Month');
    expect(shownDayKeys()).toContain('2026-09-15');

    up('Year');
    expect(liveView()).toBe('Year');
    expect(screen.queryByRole('button', { name: /^Back to / })).toBeNull();
  });

  it("climbs on Android's Back too, and leaves from the year", async () => {
    let onBack: (() => boolean | null | undefined) | undefined;
    vi.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      onBack = () => handler({ type: 'hardwareBackPress' } as never);
      return { remove: () => {} };
    });
    // Android's, which has the button. The web registers nothing (the test below).
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true, writable: true });
    try {
      await renderScreenReady(<CalendarScreen />, PHONE);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true, writable: true });
    }
    switchTo('Day');

    let handled: boolean | null | undefined;
    act(() => {
      handled = onBack?.();
    });
    expect(handled).toBe(true);
    expect(liveView()).toBe('Week');
    act(() => onBack?.());
    act(() => onBack?.());
    expect(liveView()).toBe('Year');
    act(() => {
      handled = onBack?.();
    });
    expect(handled).toBe(false);
    vi.restoreAllMocks();
  });

  it('asks the web for no Back handler, which it reports as an error (#632)', async () => {
    const register = vi.spyOn(BackHandler, 'addEventListener');
    await renderScreenReady(<CalendarScreen />, PHONE);
    expect(register).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('takes 3 days to the week and the agenda to the year', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('3 days');
    up('Week');
    expect(liveView()).toBe('Week');

    switchTo('Agenda');
    up('Year');
    expect(liveView()).toBe('Year');
  });
});

/** `key` moved by `days`, at noon UTC so no zone moves it across midnight. */
function addDaysKey(key: string, days: number): string {
  const at = new Date(`${key}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

describe('switching views', () => {
  it('snaps to a week start when the week is entered, and only then', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');
    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-11']);

    switchTo('Week');
    expect(shownDayKeys()[0]).toBe(WEEK_START);
  });

  it('opens the day view on today from a week that shows it (owner, 2026-10-09)', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(shownDayKeys()[0]).toBe(WEEK_START);

    switchTo('Day');

    expect(shownDayKeys()).toEqual([TODAY]);
  });

  it('keeps the day the week was left on when the day view is entered', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    page('Next');
    switchTo('Day');

    expect(shownDayKeys()).toEqual(['2026-09-14']);
  });
});

describe('the Today button', () => {
  it('is inert while today is already on screen', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(todayIsInert()).toBe(true);
  });

  it('comes back to today from wherever the board has been paged', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    page('Next');
    page('Next');

    expect(todayIsInert()).toBe(false);

    goToday();
    expect(shownDayKeys()[0]).toBe(WEEK_START);
    expect(shownDayKeys()).toContain(TODAY);
  });

  it('tracks the month rather than the day once the month view is showing', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');

    // Still September, so there is nowhere to go back to even though today's own cell is one
    // of forty-two rather than one of seven.
    expect(todayIsInert()).toBe(true);

    page('Next');
    expect(todayIsInert()).toBe(false);
  });
});

describe('midnight passing while the app is open (#666)', () => {
  /** 23:59:59.9 on Sunday 13 September in Zagreb, the last day of the week the board opens on. */
  const BEFORE_MIDNIGHT = Date.parse('2026-09-13T21:59:59.900Z');
  /** A fifth of a second later: Monday the 14th, the first day of the next week. */
  const AFTER_MIDNIGHT = Date.parse('2026-09-13T22:00:00.200Z');

  /**
   * The minute tick schedules a real timeout to the next minute boundary of the faked clock, so
   * with the clock 100ms short of one it fires within a blink and re-arms until the clock moves.
   */
  async function crossMidnight() {
    vi.setSystemTime(BEFORE_MIDNIGHT);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    vi.setSystemTime(AFTER_MIDNIGHT);
  }

  it('moves a board that was showing today on to the new day', async () => {
    await crossMidnight();

    await waitFor(() => expect(shownDayKeys()[0]).toBe('2026-09-14'));
    expect(todayIsInert()).toBe(true);
  });

  it('leaves a board that was paged elsewhere where it is, and the Today button goes to the new day', async () => {
    vi.setSystemTime(BEFORE_MIDNIGHT);
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    page('Next');
    page('Next');
    expect(shownDayKeys()[0]).toBe('2026-09-21');
    vi.setSystemTime(AFTER_MIDNIGHT);
    // The tick re-arms every 100ms while the faked clock sits short of a minute boundary.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

    expect(shownDayKeys()[0]).toBe('2026-09-21');
    goToday();
    expect(shownDayKeys()[0]).toBe('2026-09-14');
  });
});

describe('tapping a day header in the week view', () => {
  /**
   * One gesture, one meaning (device pass, 2026-09-09).
   *
   * The month view has always opened the day you pressed. The week's headers did nothing, so the
   * board taught the rule on one screen and broke it on the next.
   */
  it('opens that day, the same way the month view does', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Week');

    fireEvent.click(dayCell('2026-09-09') as HTMLElement);

    expect(shownDayKeys()).toEqual(['2026-09-09']);
  });

  it('leaves the header inert once the day view is the one showing', async () => {
    // The day view already is that day; a header that invited the press and did nothing would
    // be the worse of the two inconsistencies.
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');

    expect(dayCell('2026-09-10')).not.toBeNull();
    expect(dayCell('2026-09-10')?.getAttribute('role')).not.toBe('button');
  });
});

describe('tapping a date in the month view (FR-4)', () => {
  function pressDay(key: string) {
    const cell = dayCell(key);
    if (cell === null) throw new Error('No day cell for ' + key);
    fireEvent.click(cell);
  }

  it('selects a day on the first press and lists it under the month, as the comp does', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    pressDay('2026-09-14');

    expect(liveView()).toBe('Month');
    expect(dayCell('2026-09-14')?.getAttribute('aria-label')).toContain('selected');
  });

  it('opens that day, not the week around it, on a press on the day already selected', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    pressDay('2026-09-14');
    pressDay('2026-09-14');

    // The day itself, and only it: a week would have snapped the anchor back to the Monday.
    expect(shownDayKeys()).toEqual(['2026-09-14']);
  });

  it('follows a lead cell out of the displayed month, into its own', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    // September 2026 opens on a Tuesday, so the grid's first cell belongs to August.
    pressDay('2026-08-31');
    expect(shownDayKeys()).toContain('2026-08-15');

    pressDay('2026-08-31');
    expect(shownDayKeys()).toEqual(['2026-08-31']);
  });

  it('leaves the day it landed on in place when the week view is entered next', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Month');
    pressDay('2026-09-24');

    // Entering the week still snaps, which is the existing rule — the point is that it snaps
    // around the day the month view chose rather than around wherever the board had been.
    switchTo('Week');
    expect(shownDayKeys()[0]).toBe('2026-09-21');
  });
});

describe('the view pills (FR-4)', () => {
  it('offer all six, none of them behind anything', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Day',
      '3 days',
      'Week',
      'Month',
      'Agenda',
      'Year',
    ]);
  });

  it('say which view is live, and follow it when it changes', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(liveView()).toBe('Week');

    switchTo('Agenda');
    expect(liveView()).toBe('Agenda');
  });

  it('come back down to where the board was: a header opens its day', async () => {
    // The drill-down gestures still hand off one level down: a week's header opens that day.
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(dayCell('2026-09-07') as HTMLElement);

    expect(liveView()).toBe('Day');
    expect(shownDayKeys()).toEqual([WEEK_START]);
  });
});

describe('the 3-day view (FR-4)', () => {
  it('opens on today from a week that shows it (owner, 2026-10-09)', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('3 days');

    expect(shownDayKeys()).toEqual([TODAY, '2026-09-11', '2026-09-12']);
  });

  it('starts where a paged week was left', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    page('Next');
    switchTo('3 days');

    expect(shownDayKeys()).toEqual(['2026-09-14', '2026-09-15', '2026-09-16']);
  });

  it('does not snap: three days is a window moved over the calendar, not a fixed grid', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');
    page('Next');
    switchTo('3 days');

    // It starts on the day the board was left on, not on a Monday or on a third of a month.
    expect(shownDayKeys()).toEqual(['2026-09-11', '2026-09-12', '2026-09-13']);
  });

  it('pages by three days', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('3 days');

    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-13', '2026-09-14', '2026-09-15']);
  });
});

describe('the agenda view (FR-4)', () => {
  it('lists the anchored month, grouped by day', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Agenda');

    // The fixture's own events, under a dated head rather than in a grid.
    expect(screen.getByRole('button', { name: /^Coffee with Ana/ })).toBeTruthy();
  });

  it('pages a month at a time, like the month view beside it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Agenda');

    expect(screen.getByRole('button', { name: 'Next month' })).toBeTruthy();
  });

  it('tracks the month for the Today button, not the day', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Agenda');

    expect(todayIsInert()).toBe(true);
    page('Next');
    expect(todayIsInert()).toBe(false);
  });

  it('opens the editor on a row, which is what a tap means everywhere else', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Agenda');

    fireEvent.click(screen.getByRole('button', { name: /^Coffee with Ana/ }));
    expect(screen.getByText('Edit event')).toBeTruthy();
  });
});

describe('the year view (FR-4)', () => {
  /**
   * The board hands the year view no locale, so its month names are the machine's — matching on
   * them would make this suite pass or fail by whose laptop ran it. The count at the end of the
   * label is this codebase's own English and is the stable half.
   */
  function yearMonths(): HTMLElement[] {
    return screen.getAllByRole('button', { name: /(nothing on|days? with events)$/ });
  }

  it('shows the anchored year as twelve months', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Year');

    expect(yearMonths()).toHaveLength(12);
  });

  it('pages a year at a time', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Year');

    expect(screen.getByRole('button', { name: 'Next year' })).toBeTruthy();
    expect(todayIsInert()).toBe(true);

    page('Next');
    expect(todayIsInert()).toBe(false);
  });

  it('opens a month when one is pressed, from its first', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Year');

    fireEvent.click(yearMonths()[10]!);

    // The month view, on November — a mid-month day identifies it unambiguously.
    expect(shownDayKeys()).toContain('2026-11-15');
    expect(liveView()).toBe('Month');
  });
});

describe('the year on the day views (#587)', () => {
  /** The line under the weekday: the month, the ISO week and, outside this year, the year. */
  function posterMeta(): string {
    return screen.getByText(/week \d+/).textContent ?? '';
  }

  it('names the year when the board has left this one', async () => {
    // A year paged back keeps its day and month, so the day views sat in September 2025 with
    // nothing on screen saying so, and New made the event there (found on the device pass).
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Year');
    page('Previous');
    switchTo('Day');

    expect(shownDayKeys()[0]).toMatch(/^2025-09-/);
    expect(posterMeta()).toContain('2025');
    expect(todayControl().getAttribute('aria-label')).toContain('2025');
  });

  it('leaves this year unsaid', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Day');

    expect(posterMeta()).not.toContain('2026');
    // On today the numeral is no way back to it, so the day's name is the page heading's (#738).
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.getAttribute('aria-label')).toMatch(/, today$/);
    expect(heading.getAttribute('aria-label')).not.toContain('2026');
  });
});

describe('month density (FR-4)', () => {
  /** Density is on the header's layers sheet, with the overlays and done tasks (#507). */
  function setDensity(density: 'Compact' | 'Full') {
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(screen.getByRole('tab', { name: density }));
  }

  it('is offered on the layers sheet, from the day views', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));

    expect(screen.getByRole('tab', { name: 'Compact' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Full' })).toBeTruthy();
  });

  it('closes the sheet when it changes, so the month it produces is what is seen next', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    setDensity('Full');
    expect(screen.queryByRole('tab', { name: 'Full' })).toBeNull();

    switchTo('Month');
    // The month, six weeks of it.
    expect(shownDayKeys()).toHaveLength(42);
  });
});

describe('the board header on a small phone', () => {
  it('still puts every control on the board at 320dp', async () => {
    await renderScreenReady(<CalendarScreen />, 320);

    // Nothing is dropped at the small end: the pills scroll sideways rather than thinning out.
    for (const name of ['New event', 'Search', 'Show']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(todayControl()).toBeTruthy();
    expect(shownDayKeys()).toHaveLength(7);
  });
});

describe('the settings the board reads (FR-15)', () => {
  it('starts the week on the day the setting names', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, {
      ...DEFAULT_SETTINGS,
      weekStartsOn: 0,
    });

    // The Sunday before the Monday every other test in this file opens on.
    expect(shownDayKeys()[0]).toBe('2026-09-06');
  });

  it('starts a month grid on that day too', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, {
      ...DEFAULT_SETTINGS,
      weekStartsOn: 0,
    });
    switchTo('Month');

    // September 2026 opens on a Tuesday, so a Sunday-start grid leads with 30 August.
    expect(shownDayKeys()[0]).toBe('2026-08-30');
  });

  it('draws no week numbers in the month until they are asked for', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');

    expect(screen.queryAllByLabelText(/^Week \d+$/)).toHaveLength(0);
  });

  it('draws one per row when they are', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, {
      ...DEFAULT_SETTINGS,
      weekNumbers: true,
    });
    switchTo('Month');

    // September 2026's five weeks: the compact month prints only the weeks that hold it.
    expect(screen.queryAllByLabelText(/^Week \d+$/)).toHaveLength(5);
  });

  it('opens a new event at the hour the working day starts', async () => {
    // The New button has no time under the finger. It used to reach for a 09:00 constant, which
    // gave a person whose day starts at 07:00 an event three hours after they got in.
    await renderScreenReady(<CalendarScreen />, DESKTOP, {
      ...DEFAULT_SETTINGS,
      workingHours: { startHour: 7, endHour: 15 },
    });
    press('New event');

    expect(screen.getByRole('button', { name: 'Start time, 07:00' })).toBeTruthy();
  });
});
