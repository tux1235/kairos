// @vitest-environment jsdom
/**
 * The board's header pieces (#507): the view pills, the poster numeral, the masthead, the FAB and
 * the display sheet. What is asserted is what a person and a reader can do with them; how they
 * look is the comps' and is checked against them on the web target.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { CALENDAR_VIEWS, ViewPills } from '../src/calendar/ViewPills';
import { PosterHeader } from '../src/calendar/PosterHeader';
import { pillScale } from '../src/calendar/ViewPills';
import {
  Masthead,
  mastheadControlsBeside,
  mastheadFit,
  mastheadNameStyle,
  mastheadTrail,
} from '../src/calendar/Masthead';
import { NewFab } from '../src/calendar/NewFab';
import { DisplaySheet } from '../src/calendar/DisplaySheet';

afterEach(cleanup);

describe('the view pills’ fit (#626)', () => {
  // The six words' natural widths at 13dp, and the room the row leaves them once its padding,
  // edges and gaps are taken out.
  it('follow Text Size while the row has room', () => {
    expect(pillScale(220, 300, 1)).toBe(1);
    expect(pillScale(220, 300, 1.25)).toBe(1.25);
  });

  it('stop growing when the row is full, so all six stay in view', () => {
    expect(pillScale(220, 250, 1.25)).toBeCloseTo(250 / 220);
    expect(pillScale(220, 200, 1)).toBeCloseTo(200 / 220);
  });

  it('never go below 0.85; past that the row scrolls', () => {
    expect(pillScale(220, 100, 1)).toBe(0.85);
  });

  it('set the words at Text Size until they are measured', () => {
    expect(pillScale(0, 300, 1.25)).toBe(1.25);
    expect(pillScale(220, 0, 1.25)).toBe(1.25);
  });
});

describe('the view pills', () => {
  it('offer all six views FR-4 names, none of them behind anything', () => {
    renderBoard(<ViewPills value="week" onChange={vi.fn()} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(CALENDAR_VIEWS.map((it) => it.label));
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Day',
      '3 days',
      'Week',
      'Month',
      'Agenda',
      'Year',
    ]);
  });

  it('say which one is live by its fill and to a reader', () => {
    renderBoard(<ViewPills value="month" onChange={vi.fn()} />);

    const live = screen.getByRole('tab', { name: 'Month' });
    expect(live.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Week' }).getAttribute('aria-selected')).toBe('false');
    expect(getComputedStyle(live.firstElementChild as HTMLElement).backgroundColor).toBe(
      rgb(day.field),
    );
  });

  it('all fit a 390dp phone at the default Text Size (#585)', () => {
    renderBoard(<ViewPills value="week" onChange={vi.fn()} />);

    // The six names in Bricolage Text 700 come to 16.926em, read off the font file with fontkit.
    // jsdom measures no text, so the row is added up as the phone lays it out. At 9dp a side it
    // came to 406, and Year sat past the iPhone's edge.
    const NAMES_EM = 16.926;
    const LETTERS = CALENDAR_VIEWS.reduce((sum, it) => sum + it.label.length, 0);
    const tabs = screen.getAllByRole('tab');
    const pill = getComputedStyle(tabs[0]!.firstElementChild as HTMLElement);
    const row = getComputedStyle(tabs[0]!.parentElement as HTMLElement);
    const px = (value: string) => Number.parseFloat(value);
    const pills =
      tabs.length * (2 * px(pill.paddingLeft) + 2 * px(pill.borderLeftWidth)) +
      NAMES_EM * 13 +
      LETTERS * 0.1;
    const width = pills + (tabs.length - 1) * px(row.gap) + 2 * px(row.paddingLeft);

    expect(width).toBeLessThanOrEqual(390);
  });

  it('hand back the view that was pressed', () => {
    const onChange = vi.fn();
    renderBoard(<ViewPills value="week" onChange={onChange} />);

    fireEvent.click(screen.getByRole('tab', { name: '3 days' }));
    expect(onChange).toHaveBeenCalledWith('three-day');
  });
});

describe('the poster header', () => {
  function poster(onToday?: () => void, onStep = vi.fn()) {
    renderBoard(
      <PosterHeader
        numeral="06"
        title="Tuesday"
        meta="October · week 41"
        accessibilityLabel="Tuesday 6 October"
        onToday={onToday}
        onStep={onStep}
        unit="week"
      />,
    );
    return onStep;
  }

  it('prints the date as a numeral in the spot pink, with the weekday and the month beside it', () => {
    poster();

    // Two prints of the numeral: the pink and the blue drum behind it, which a reader skips.
    const prints = screen.getAllByText('06');
    expect(prints).toHaveLength(2);
    expect(getComputedStyle(prints[1] as HTMLElement).color).toBe(rgb(day.accent));
    expect(screen.getByText('Tuesday')).toBeTruthy();
    expect(screen.getByText('October · week 41')).toBeTruthy();
  });

  it('gives the last figure room for its ink, so the iPhone doesn’t cut its right edge (#585)', () => {
    poster();

    // The −5 tracking ends the print 5dp inside the last figure's advance, and Bricolage's figures
    // stop 1.2–3.4dp short of it (fontkit, at 84dp): up to 3.8dp of ink fell outside the frame.
    // Padding as wide as the tracking puts it back inside; the margin keeps the layout where it was.
    for (const print of screen.getAllByText('06')) {
      const style = getComputedStyle(print);
      expect(style.paddingRight).toBe('5px');
      expect(style.marginRight).toBe('-5px');
    }
  });

  it('never caps the numeral at its box’s width on the web, which cut 11 to 1.. (#632)', () => {
    poster();

    // `numberOfLines` is `max-width: 100%` on the web. With the margin above, the box is the
    // print's width less 5, so a capped print never fits it and ends in an ellipsis.
    for (const print of screen.getAllByText('06')) {
      const style = getComputedStyle(print);
      expect(style.maxWidth).not.toBe('100%');
      expect(style.textOverflow).not.toBe('ellipsis');
    }
  });

  it('goes back to today when the numeral is pressed, and only when there is a today to go to', () => {
    const onToday = vi.fn();
    poster(onToday);
    fireEvent.click(screen.getByRole('button', { name: 'Tuesday 6 October' }));
    expect(onToday).toHaveBeenCalledOnce();
    cleanup();

    poster(undefined);
    expect(screen.getByTestId('today').getAttribute('aria-disabled')).toBe('true');
  });

  it('is a button or a heading on the web, never a slider with no value (NFR-6, #730)', () => {
    // `adjustable` is a slider to react-native-web, and a slider must carry a value. The swipe
    // it adjusts is a touch-reader gesture; on the web the pager's arrows already do that job.
    poster(vi.fn());
    expect(screen.getByRole('button', { name: 'Tuesday 6 October' })).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
    cleanup();

    poster(undefined);
    expect(screen.queryByRole('button', { name: 'Tuesday 6 October' })).toBeNull();
  });

  it('is the page’s one heading, on today or away from it (#738)', () => {
    // A reader's headings list finds the board by its date whichever day it is on: away from
    // today the date is also the way back, a button inside the heading.
    poster(vi.fn());
    const heading = screen.getByRole('heading', { level: 1, name: 'Tuesday 6 October' });
    expect(heading.contains(screen.getByRole('button', { name: 'Tuesday 6 October' }))).toBe(true);
    cleanup();

    poster(undefined);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Tuesday 6 October' })).toBeTruthy();
  });
});

describe('the masthead’s name when it gives way (#629)', () => {
  it('keeps the display cut it was measured in, however small it is set', () => {
    // Below 48dp `fontFamilyFor` picks the wider title cut, so a name set at 0.7 came out
    // about 10% wider than measured, and was cut: `Schedule jo` beside Published.
    for (const scale of [1, 0.8, 0.7, 0.55]) {
      expect(mastheadNameStyle(scale, false).fontFamily).toBe('Bricolage-Display-800');
    }
  });

  it('scales its size, leading and tracking by the same amount', () => {
    const style = mastheadNameStyle(0.5, false);
    expect(style.fontSize).toBe(28);
    expect(style.letterSpacing).toBe(-1.5);
  });

  it('pads its room by what its tracking takes off the last letter, and keeps it (#673, #700)', () => {
    // The tracking ends the print inside the last letter's advance, and iOS draws nothing outside
    // a text's frame, so `Tasks` lost the edge of its `s`. The padding gives the ink its room.
    // Taken out again by a margin, the `s` reached into the gap and touched `8 open`.
    expect(mastheadTrail(1)).toBe(3);
    expect(mastheadTrail(0.5)).toBe(1.5);

    renderBoard(<Masthead title="Tasks" kicker="8 open" />);
    const style = getComputedStyle(screen.getByTestId('today').firstElementChild as HTMLElement);
    expect(style.paddingRight).toBe('3px');
    expect(style.marginRight).not.toBe('-3px');
  });

  it('sets its kicker on the name’s baseline, at every Text Size (#700)', () => {
    // A fixed 6dp lift put `8 open` 2.7dp below the name's baseline on the iPhone: the name's
    // line is shorter than its face and loses the difference from the top, the kicker's isn't.
    renderBoard(<Masthead title="Tasks" kicker="8 open" />);
    expect(getComputedStyle(screen.getByTestId('today')).alignItems).toBe('baseline');
    expect(getComputedStyle(screen.getByText('8 open')).paddingBottom).not.toBe('6px');
  });
});

describe('the masthead', () => {
  it('names the page with its kicker, and carries the page’s controls', () => {
    renderBoard(
      <Masthead
        title="October"
        kicker="2026"
        accessibilityLabel="October 2026"
        actions={<button type="button">Next month</button>}
      />,
    );

    expect(screen.getByLabelText('October 2026')).toBeTruthy();
    expect(getComputedStyle(screen.getByText('2026')).color).toBe(rgb(day.accent));
    expect(screen.getByRole('button', { name: 'Next month' })).toBeTruthy();
  });

  it('stays the page’s heading when it is also the way back to today (#738)', () => {
    renderBoard(
      <Masthead
        title="November"
        kicker="2026"
        accessibilityLabel="November 2026"
        onToday={vi.fn()}
      />,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'November 2026' });
    expect(heading.contains(screen.getByRole('button', { name: 'November 2026' }))).toBe(true);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
  });

  it('sets a name whole until it is measured, and whole when it fits', () => {
    expect(mastheadFit(0, 0, 358)).toEqual({ scale: 1, wraps: false });
    expect(mastheadFit(250, 250, 358)).toEqual({ scale: 1, wraps: false });
  });

  it('sets a long name smaller by as much as its room needs, less a point to spare', () => {
    expect(mastheadFit(400, 400, 301)).toEqual({ scale: 0.75, wraps: false });
  });

  it('wraps a name still too long at its smallest, rather than cutting it (#468)', () => {
    // A job's name on the availability page: "Team meeting, week of 19 October" at 390dp.
    expect(mastheadFit(1100, 230, 358)).toEqual({ scale: 0.55, wraps: true });
  });

  /**
   * Widths measured from Bricolage Display 800 at the iPhone's 200% Text Size (#586), where the
   * iPhone printed `Sched-ule job` and `Septemb-er`.
   */
  it('wraps between words, and never inside one (#586)', () => {
    // "Schedule job" is 569 and "Schedule" 415, beside the Schedule tab's + (304 of room).
    expect(mastheadFit(569, 415, 304)).toEqual({ scale: 0.55, wraps: true });
    // "September" is 502, beside its 2026 (258 of room): it is set smaller until it fits whole.
    const { scale } = mastheadFit(502, 502, 258);
    expect(502 * scale).toBeLessThanOrEqual(257);
    expect(scale).toBeGreaterThan(0.5);
  });

  it('measures the name where nothing constrains it, out of sight and out of the reading (#586)', () => {
    // Laid out inside its room, a name is measured at most as wide as the room: iOS then split a
    // word too wide for it, and the masthead never knew to set it smaller.
    renderBoard(<Masthead title="Schedule job" actions={<button type="button">New</button>} />);

    const measure = screen.getByTestId('masthead-measure');
    const style = getComputedStyle(measure);
    expect(style.position).toBe('absolute');
    expect(parseFloat(style.width)).toBeGreaterThanOrEqual(10000);
    // Inside a frame that clips it to nothing, hidden from a reader, and outside the heading.
    const clip = measure.parentElement!;
    expect(clip.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(clip).overflowX).toBe('hidden');
    expect(getComputedStyle(clip).overflowY).toBe('hidden');
    expect(getComputedStyle(clip).width).toBe('0px');
    expect(screen.getByRole('heading').contains(measure)).toBe(false);
    const prints = Array.from(measure.querySelectorAll('div'))
      .map((it) => it.textContent)
      .filter((it) => it !== measure.textContent);
    // The whole name on one line, and its words a line each, so the widest word is measured too.
    expect(prints).toEqual(['Schedule job', 'Schedule\njob']);
    expect(screen.getByRole('heading', { name: 'Schedule job' })).toBeTruthy();
  });

  /**
   * The month's controls go beside its name where they fit (#563): on a computer's window they
   * floated on a row of their own, out of line with the name. On a 390dp phone they stay above.
   */
  describe('where its controls go', () => {
    // `October` at display size, `2026`, and the month's five 44dp controls.
    const OCTOBER = 180;
    const YEAR = 48;
    const FIVE = 5 * 44 + 4 * 2;

    it('sets them beside the name on a wide window', () => {
      expect(mastheadControlsBeside(OCTOBER, YEAR, FIVE, 1280 - 32)).toBe(true);
    });

    it('keeps them above on a phone', () => {
      expect(mastheadControlsBeside(OCTOBER, YEAR, FIVE, 390 - 32)).toBe(false);
    });

    it('keeps them above until everything is measured', () => {
      expect(mastheadControlsBeside(0, YEAR, FIVE, 1248)).toBe(false);
      expect(mastheadControlsBeside(OCTOBER, YEAR, 0, 1248)).toBe(false);
      expect(mastheadControlsBeside(OCTOBER, YEAR, FIVE, 0)).toBe(false);
    });

    it('counts the kicker and both gaps', () => {
      const exact = OCTOBER + YEAR + 10 + 10 + FIVE;
      expect(mastheadControlsBeside(OCTOBER, YEAR, FIVE, exact)).toBe(true);
      expect(mastheadControlsBeside(OCTOBER, YEAR, FIVE, exact - 1)).toBe(false);
      expect(mastheadControlsBeside(OCTOBER, null, FIVE, exact - YEAR - 10)).toBe(true);
    });
  });
});

describe('the FAB', () => {
  it('is named New event, reads New, and presses', () => {
    const onPress = vi.fn();
    renderBoard(<NewFab onPress={onPress} />);

    const fab = screen.getByRole('button', { name: 'New event' });
    expect(fab.textContent).toBe('New');
    fireEvent.click(fab);
    expect(onPress).toHaveBeenCalledOnce();
  });
});

describe('the display sheet', () => {
  function sheet(overrides: Partial<Parameters<typeof DisplaySheet>[0]> = {}) {
    const props = {
      visible: true,
      overlays: [],
      onToggleOverlay: vi.fn(),
      freeTime: false,
      onFreeTimeChange: vi.fn(),
      density: 'compact' as const,
      onDensityChange: vi.fn(),
      doneTasks: 'show' as const,
      onDoneTasksChange: vi.fn(),
      onDismiss: vi.fn(),
      ...overrides,
    };
    renderBoard(<DisplaySheet {...props} />);
    return props;
  }

  it('turns the free-time layer on in place, and leaves the sheet open (#471)', () => {
    const props = sheet();

    fireEvent.click(screen.getByRole('switch', { name: 'Free time' }));
    expect(props.onFreeTimeChange).toHaveBeenCalledWith(true);
    expect(props.onDismiss).not.toHaveBeenCalled();
  });

  it('offers month density and done tasks, and no overlays row when there are none', () => {
    const props = sheet();

    expect(screen.queryByText('Overlays')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Full' }));
    expect(props.onDensityChange).toHaveBeenCalledWith('full');
    fireEvent.click(screen.getByRole('tab', { name: 'Hide' }));
    expect(props.onDoneTasksChange).toHaveBeenCalledWith('hide');
  });

  it('turns an overlay on and off in place', () => {
    const props = sheet({
      overlays: [{ id: 'g', name: 'Gimnazija', colour: '#8B5CF6', shown: true }],
    });

    fireEvent.click(screen.getByRole('switch', { name: 'Show Gimnazija' }));
    expect(props.onToggleOverlay).toHaveBeenCalledWith('g', false);
  });

  it('draws nothing when it is closed', () => {
    sheet({ visible: false });
    expect(screen.queryByText('Show')).toBeNull();
  });
});
