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
import CalendarScreen from '../app/index';
import { renderScreenReady, shownDayKeys } from './screen';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const TODAY = '2026-09-10';
/** The Monday of that week: `WEEK_STARTS_ON` is 1 until FR-15 makes it a setting. */
const WEEK_START = '2026-09-07';

/** A phone and a desktop. The week is seven days on both, which is what these two now guard. */
const PHONE = 390;
const DESKTOP = 1280;

beforeEach(() => {
  // Only `Date` is faked: the now rail's `useMinuteTick` schedules a real timeout to the next
  // minute boundary, and faking timers would leave that scheduled interval hanging in every test.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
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

function switchTo(view: 'Day' | 'Week' | 'Month') {
  fireEvent.click(screen.getByRole('tab', { name: view }));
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
    for (const name of ['New', 'Today', /^Previous /, /^Next /]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(shownDayKeys()).toHaveLength(7);
  });
});
