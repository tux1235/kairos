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
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { DEFAULT_SETTINGS } from '../src/settings-storage';
import { renderScreenReady, shownDayKeys } from './screen';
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
 * A pager arrow.
 *
 * The two are drawn rather than written now, so the label a reader hears is the only name they
 * have — and it names the unit the press actually moves by, which changes with the view beside
 * it. Matched by its direction, so these tests keep asserting *where the board went* rather than
 * what the control happened to be called in that view.
 */
function page(direction: 'Next' | 'Previous') {
  fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + direction + ' ') }));
}

type ViewName = 'Day' | '3-day' | 'Week' | 'Month' | 'Agenda' | 'Year';

/**
 * Change the view, the way a user does now: the control row discloses a plane and the plane
 * carries the six names. Six of them do not fit a segmented control at 390dp, so what used to be
 * one press is two — which is exactly the cost these tests should be paying, because it is the
 * cost the user pays.
 */
function switchTo(view: ViewName) {
  fireEvent.click(screen.getByRole('button', { name: /^View, / }));
  fireEvent.click(planeRow(view));
}

/**
 * One row of the open plane.
 *
 * Matched on `aria-selected`, which only the plane's six rows carry — `getByText` would also
 * find the switcher control itself, whose visible text is the name of the live view. That
 * collision is silent for five views out of six and throws on the sixth.
 */
function planeRow(view: ViewName): HTMLElement {
  const row = planeRows().find((node) => node.textContent === view);
  if (row === undefined) throw new Error('The plane has no row for ' + view);
  return row;
}

function planeRows(): HTMLElement[] {
  return screen
    .getAllByRole('button')
    .filter((node) => node.getAttribute('aria-selected') !== null);
}

/** `Button` announces its disabled state with `aria-disabled`; there is no `jest-dom` here. */
function todayIsInert(): boolean {
  return screen.getByRole('button', { name: 'Today' }).getAttribute('aria-disabled') === 'true';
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

    expect(shownDayKeys()).toEqual([WEEK_START]);

    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-08']);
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

describe('the pager arrows', () => {
  /**
   * The arrows carry no word, so the accessible name is the only name they have — and "Next"
   * alone leaves a reader to work out next *what*, on the one control whose answer changes with
   * the view sitting beside it.
   */
  it('names each arrow for the unit it actually moves by', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(screen.getByRole('button', { name: 'Next week' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeTruthy();

    switchTo('Day');
    expect(screen.getByRole('button', { name: 'Next day' })).toBeTruthy();

    switchTo('Month');
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeTruthy();
  });
});

describe('switching views', () => {
  it('snaps to a week start when the week is entered, and only then', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');
    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-08']);

    switchTo('Week');
    expect(shownDayKeys()[0]).toBe(WEEK_START);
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

    press('Today');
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

    fireEvent.click(screen.getByRole('button', { name: /^2026-09-09/ }));

    expect(shownDayKeys()).toEqual(['2026-09-09']);
  });

  it('leaves the header inert once the day view is the one showing', async () => {
    // The day view already is that day; a header that invited the press and did nothing would
    // be the worse of the two inconsistencies.
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');

    expect(screen.queryByRole('button', { name: /^2026-09-10/ })).toBeNull();
  });
});

describe('tapping a date in the month view (FR-4)', () => {
  /** The month grid's cells are the only buttons whose name opens with a day key. */
  function pressDay(key: string) {
    const cell = screen
      .getAllByRole('button')
      .find((node) => node.getAttribute('aria-label')?.startsWith(key));
    if (cell === undefined) throw new Error('No day cell for ' + key);
    fireEvent.click(cell);
  }

  it('opens that day, not the week around it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    pressDay('2026-09-14');

    // The day itself, and only it: a week would have snapped the anchor back to the Monday.
    expect(shownDayKeys()).toEqual(['2026-09-14']);
  });

  it('follows a lead cell out of the displayed month', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    // September 2026 opens on a Tuesday, so the grid's first cell belongs to August.
    pressDay('2026-08-31');

    expect(shownDayKeys()).toEqual(['2026-08-31']);
  });

  it('leaves the day it landed on in place when the week view is entered next', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Month');
    pressDay('2026-09-24');
    expect(shownDayKeys()).toEqual(['2026-09-24']);

    // Entering the week still snaps, which is the existing rule — the point is that it snaps
    // around the day the month view chose rather than around wherever the board had been.
    switchTo('Week');
    expect(shownDayKeys()[0]).toBe('2026-09-21');
  });
});

/**
 * Backing up a level (dogfooding, 2026-09-15; the owner chose Apple Calendar's shape).
 *
 * The board drilled down — a month in the year, a date in the month, a header in the week — and
 * the only way back up was the switcher's plane, two presses away. The ladder is fixed rather
 * than a history, so the button says the same thing however the board got where it is.
 */
describe('backing up a level (FR-4)', () => {
  /** The back-up button is the only one whose name starts `Back to`. */
  function backUp() {
    fireEvent.click(screen.getByRole('button', { name: /^Back to / }));
  }

  function backUpName(): string | null {
    return screen.queryByRole('button', { name: /^Back to / })?.getAttribute('aria-label') ?? null;
  }

  /** A month's name in the machine's own language, which is the one the header writes in. */
  function monthName(month: number): string {
    return new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' }).format(
      Date.UTC(2026, month - 1, 1),
    );
  }

  it('climbs from a day to its week, then its month, then its year', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('Day');
    page('Next');
    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-09']);

    backUp();
    expect(screen.getByRole('button', { name: 'View, Week' })).toBeTruthy();
    expect(shownDayKeys()).toContain('2026-09-09');

    backUp();
    expect(screen.getByRole('button', { name: 'View, Month' })).toBeTruthy();
    expect(shownDayKeys()).toContain('2026-09-15');

    backUp();
    expect(screen.getByRole('button', { name: 'View, Year' })).toBeTruthy();
    // The top of the ladder: nothing above a year.
    expect(backUpName()).toBeNull();
  });

  it('names where it goes', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    expect(backUpName()).toBe(`Back to ${monthName(9)}`);

    switchTo('Day');
    expect(backUpName()).toMatch(/^Back to week of /);

    switchTo('Month');
    expect(backUpName()).toBe('Back to 2026');
  });

  it('takes a week that straddles two months to the month most of it is in', async () => {
    // 28 September – 4 October 2026 is four days of October. A month taken from the week's first
    // day would land on September and lose the dates the reader was looking at.
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    page('Next');
    page('Next');
    page('Next');
    expect(shownDayKeys()[0]).toBe('2026-09-28');

    expect(backUpName()).toBe(`Back to ${monthName(10)}`);
    backUp();
    expect(shownDayKeys()).toContain('2026-10-15');
  });

  it('takes 3 days up to the week they start in', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('3-day');

    backUp();

    expect(screen.getByRole('button', { name: 'View, Week' })).toBeTruthy();
    expect(shownDayKeys()[0]).toBe(WEEK_START);
  });

  it('takes the agenda, which is already a month, up to the year', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Agenda');
    expect(backUpName()).toBe('Back to 2026');

    backUp();

    expect(screen.getByRole('button', { name: 'View, Year' })).toBeTruthy();
  });

  it('comes back down to where it went up from', async () => {
    // Up and then down by the drill-down gestures lands on the same day, not on the first.
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');
    backUp();

    fireEvent.click(screen.getByRole('button', { name: /^2026-09-07/ }));
    expect(shownDayKeys()).toEqual([WEEK_START]);
  });
});

describe('the switcher (FR-4)', () => {
  it('reads as a state rather than an action: the name, then the live view', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(screen.getByRole('button', { name: 'View, Week' })).toBeTruthy();
  });

  it('says which view it is in after the view changes', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Agenda');

    expect(screen.getByRole('button', { name: 'View, Agenda' })).toBeTruthy();
  });

  it('offers all six, none of them behind anything', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^View, / }));

    expect(planeRows().map((node) => node.textContent)).toEqual([
      'Day',
      '3-day',
      'Week',
      'Month',
      'Agenda',
      'Year',
    ]);
  });

  it('closes once a view is chosen, so the board it asked for is the next thing seen', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Year');

    expect(screen.queryByText('3-day')).toBeNull();
  });
});

describe('the 3-day view (FR-4)', () => {
  it('shows three days, starting where the board already was', async () => {
    await renderScreenReady(<CalendarScreen />, PHONE);
    switchTo('3-day');

    expect(shownDayKeys()).toEqual(['2026-09-07', '2026-09-08', '2026-09-09']);
  });

  it('does not snap: three days is a window moved over the calendar, not a fixed grid', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Day');
    page('Next');
    switchTo('3-day');

    // It starts on the day the board was left on, not on a Monday or on a third of a month.
    expect(shownDayKeys()).toEqual(['2026-09-08', '2026-09-09', '2026-09-10']);
  });

  it('pages by three days, and names the arrow for it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('3-day');

    expect(screen.getByRole('button', { name: 'Next 3 days' })).toBeTruthy();

    page('Next');
    expect(shownDayKeys()).toEqual(['2026-09-10', '2026-09-11', '2026-09-12']);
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
    expect(screen.getByRole('button', { name: 'View, Month' })).toBeTruthy();
  });
});

describe('month density (FR-4)', () => {
  /** The density control lives under Month on the plane, so the month has to be live first. */
  function setDensity(density: 'Compact' | 'Full') {
    fireEvent.click(screen.getByRole('button', { name: /^View, / }));
    fireEvent.click(screen.getByText(density));
  }

  it('is offered only once the month is the view being looked at', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    fireEvent.click(screen.getByRole('button', { name: /^View, / }));

    expect(screen.queryByText('Density')).toBeNull();

    fireEvent.click(screen.getByText('Month'));
    fireEvent.click(screen.getByRole('button', { name: /^View, / }));
    expect(screen.getByText('Density')).toBeTruthy();
  });

  it('closes the plane when it changes, so the month it produces is what is seen next', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    switchTo('Month');
    setDensity('Full');

    expect(screen.queryByText('Density')).toBeNull();
    // Still the month, still six weeks of it.
    expect(shownDayKeys()).toHaveLength(42);
  });
});

describe('the board header on a small phone', () => {
  /**
   * React Native defaults a flex item to `flexShrink: 0`, so a wrapping row inside a wrapping row
   * does not wrap: the inner one sizes to its contents and overflows instead. That put the
   * appearance control off the right edge of a 320dp screen — an iPhone SE is exactly that wide —
   * while every capture taken at 390 and above looked correct.
   *
   * jsdom does no layout, so this asserts the property that permits the wrap rather than the wrap
   * itself. The overflow was found, and the fix confirmed, by measuring in Chrome.
   */
  it('lets the pager shrink, so its own wrap can engage', async () => {
    await renderScreenReady(<CalendarScreen />, 320);

    const pager = screen.getByRole('button', { name: /^Previous / }).parentElement;
    if (pager === null) throw new Error('The pager row is not the back arrow’s parent');

    const style = getComputedStyle(pager);
    expect(style.flexWrap).toBe('wrap');
    expect(style.flexShrink).toBe('1');
  });

  it('still puts every control on the board at 320dp', async () => {
    await renderScreenReady(<CalendarScreen />, 320);

    // Nothing is dropped or collapsed at the small end — the row rewraps, it does not thin out.
    // The two arrows are reached by name, which is the only thing a reader has of them.
    for (const name of ['New event', 'Search', 'Today', /^Previous /, /^Next /]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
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

    expect(screen.queryAllByLabelText(/^Week \d+$/)).toHaveLength(6);
  });

  it('opens a new event at the hour the working day starts', async () => {
    // The New button has no time under the finger. It used to reach for a 09:00 constant, which
    // gave a person whose day starts at 07:00 an event three hours after they got in.
    await renderScreenReady(<CalendarScreen />, DESKTOP, {
      ...DEFAULT_SETTINGS,
      workingHours: { startHour: 7, endHour: 15 },
    });
    press('New event');

    expect(screen.getByRole('button', { name: /^Start time, / }).textContent).toBe('07:00');
  });
});
