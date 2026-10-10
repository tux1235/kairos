// @vitest-environment jsdom
/**
 * A Schedule Job's rules (#363, D-1): the hard rules switched on in place, the preferences given a
 * priority, and a problem drawn under the rule it concerns.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import {
  RULES_OFF,
  RuleList,
  coverReading,
  rulesOn,
  type OpeningHours,
} from '../src/schedule/RuleList';

afterEach(cleanup);

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    value: RULES_OFF,
    onChange: vi.fn(),
    items: ITEMS,
    onOpenCover: vi.fn(),
    weekStartsOn: 1 as const,
    locale: 'en-GB',
    ...overrides,
  };
  renderBoard(<RuleList {...props} />);
  return props;
}

const SET: OpeningHours = {
  days: [1, 2, 3, 4, 5],
  from: { hour: 8, minute: 0 },
  to: { hour: 16, minute: 0 },
  rooms: null,
};
const SCHOOL_HOURS = [SET];

/** The issue's manual check: Hall A and a Lab. */
const ITEMS = {
  rooms: [
    { key: 'r1', name: 'Hall A', detail: 'Exam hall' },
    { key: 'r2', name: 'Lab', detail: 'Lab' },
  ],
  people: [
    { key: 'ana', name: 'Ana', detail: '2 sessions' },
    { key: 'ben', name: 'Ben', detail: '1 session' },
  ],
  sessions: [{ key: 's1', name: 'Maths', detail: '120 min' }],
};

describe('the hard rules', () => {
  it('opens rooms Monday to Friday, 08:00 to 16:00, when opening hours are turned on', () => {
    const props = open();
    fireEvent.click(screen.getByRole('switch', { name: 'Rooms open only at set hours' }));
    expect(props.onChange).toHaveBeenLastCalledWith({ ...RULES_OFF, openingHours: SCHOOL_HOURS });
  });

  it('draws the week from the first day the user chose, each day named in full', () => {
    open({ value: { ...RULES_OFF, openingHours: SCHOOL_HOURS }, weekStartsOn: 0 });
    const days = screen.getAllByRole('checkbox').map((day) => day.getAttribute('aria-label'));
    expect(days).toEqual([
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ]);
    expect(screen.getByRole('checkbox', { name: 'Monday' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByRole('checkbox', { name: 'Sunday' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('turns a day on and off', () => {
    const props = open({ value: { ...RULES_OFF, openingHours: SCHOOL_HOURS } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Saturday' }));
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...RULES_OFF,
      openingHours: [{ ...SET, days: [1, 2, 3, 4, 5, 6] }],
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Friday' }));
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...RULES_OFF,
      openingHours: [{ ...SET, days: [1, 2, 3, 4] }],
    });
  });

  it('reads the hours, opens a wheel under each, and says whom they bind', () => {
    open({ value: { ...RULES_OFF, openingHours: SCHOOL_HOURS } });
    const from = screen.getByRole('button', { name: 'Opening time, 08:00' });
    expect(screen.getByRole('button', { name: 'Closing time, 16:00' })).toBeTruthy();
    expect(
      screen.getByText('Applies to rooms. A session that needs no room isn’t limited.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Opening time hour/ })).toBeNull();
    fireEvent.click(from);
    expect(screen.getByRole('button', { name: 'Opening time hour, 08' })).toBeTruthy();
  });

  it('asks for a gap of 30 minutes when the gap is turned on, and hands back what is typed', () => {
    const props = open();
    fireEvent.click(screen.getByRole('switch', { name: 'A gap between a person’s sessions' }));
    expect(props.onChange).toHaveBeenLastCalledWith({ ...RULES_OFF, gapMinutes: '30' });
    cleanup();

    const next = open({ value: { ...RULES_OFF, gapMinutes: '30' } });
    fireEvent.change(screen.getByLabelText('Gap in minutes'), { target: { value: '60' } });
    expect(next.onChange).toHaveBeenLastCalledWith({ ...RULES_OFF, gapMinutes: '60' });
  });

  it('says what a room does with its seats, whether sharing is on or off', () => {
    const props = open();
    expect(
      screen.getByText(
        'A room can hold several sessions at once, up to its seats. Off, it holds one at a time, whatever its seats.',
      ),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('switch', { name: 'Rooms hold several sessions, up to their seats' }),
    );
    expect(props.onChange).toHaveBeenLastCalledWith({ ...RULES_OFF, shareRooms: true });
  });

  it('says what the solver always keeps', () => {
    open();
    expect(
      screen.getByText(
        'Always kept: nobody and no room is in two places at once, and a session with a set time stays inside it.',
      ),
    ).toBeTruthy();
  });
});

describe('what a rule covers (#382)', () => {
  it('reads opening hours over all rooms until narrowed, and opens the Covers sheet', () => {
    const props = open({ value: { ...RULES_OFF, openingHours: SCHOOL_HOURS } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Rooms open only at set hours, rooms, All rooms' }),
    );
    expect(props.onOpenCover).toHaveBeenLastCalledWith({ rule: 'opening_hours', set: 0 });
  });

  it('adds hours for other rooms, starting over none of them', () => {
    const props = open({ value: { ...RULES_OFF, openingHours: SCHOOL_HOURS } });
    fireEvent.click(screen.getByRole('button', { name: 'Hours for other rooms' }));
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...RULES_OFF,
      openingHours: [SET, { ...SET, rooms: [] }],
    });
  });

  it('removes a set after the first with its X, and draws each set’s problem under it', () => {
    const props = open({
      value: {
        ...RULES_OFF,
        openingHours: [
          { ...SET, rooms: ['r1'] },
          { ...SET, rooms: [] },
        ],
      },
      problems: { 'opening_hours.1': 'Choose at least one room, or all rooms.' },
    });
    expect(screen.getByRole('button', { name: 'Hours 2, rooms, None chosen' })).toBeTruthy();
    expect(screen.getByText('Choose at least one room, or all rooms.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Remove these hours/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove these hours, None chosen' }));
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...RULES_OFF,
      openingHours: [{ ...SET, rooms: ['r1'] }],
    });
  });

  it('says a room in two sets is open only when both are', () => {
    open({
      value: { ...RULES_OFF, openingHours: [SET, { ...SET, rooms: ['r2'] }] },
    });
    expect(
      screen.getByText('Lab is in two sets of hours, so it’s open only when both are.'),
    ).toBeTruthy();
  });

  it('offers the gap no narrowing, and says it covers everyone', () => {
    open({ value: { ...RULES_OFF, gapMinutes: '30' } });
    expect(screen.getByText('Covers everyone.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /, people, / })).toBeNull();
  });

  it('narrows room sharing to rooms, once it is on', () => {
    const props = open({ value: { ...RULES_OFF, shareRooms: true } });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Rooms hold several sessions, up to their seats, rooms, All rooms',
      }),
    );
    expect(props.onOpenCover).toHaveBeenLastCalledWith({ rule: 'resource_capacity' });
  });

  it('narrows a preference to people or sessions only while its priority is not Off', () => {
    open();
    expect(screen.queryByRole('button', { name: /, people, Everyone$/ })).toBeNull();
    cleanup();

    const props = open({
      value: {
        ...RULES_OFF,
        closeTogether: 'low',
        shortSpan: 'high',
        covers: { compactness: ['ana'] },
      },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Keep each person’s sessions close together, people, Ana',
      }),
    );
    expect(props.onOpenCover).toHaveBeenLastCalledWith({ rule: 'compactness' });
    expect(
      screen.getByRole('button', { name: 'Keep the whole schedule short, sessions, All sessions' }),
    ).toBeTruthy();
  });
});

describe('coverReading', () => {
  it('reads all, none, one, two, and a count past that', () => {
    const rooms = [...ITEMS.rooms, { key: 'r3', name: 'Gym' }];
    expect(coverReading('rooms', null, rooms)).toBe('All rooms');
    expect(coverReading('people', null, ITEMS.people)).toBe('Everyone');
    expect(coverReading('rooms', [], rooms)).toBe('None chosen');
    expect(coverReading('rooms', ['r2'], rooms)).toBe('Lab');
    expect(coverReading('rooms', ['r2', 'r1'], rooms)).toBe('Hall A, Lab');
    expect(coverReading('rooms', ['r1', 'r2', 'r3'], rooms)).toBe('3 rooms');
  });

  it('does not count a room no longer in the job', () => {
    expect(coverReading('rooms', ['r9'], ITEMS.rooms)).toBe('None chosen');
    expect(coverReading('rooms', ['r9', 'r1'], ITEMS.rooms)).toBe('Hall A');
  });
});

describe('the preferences', () => {
  it('reads each one’s priority, Off until chosen', () => {
    open();
    for (const name of [
      'Keep each person’s sessions close together',
      'Limit each person’s sessions a day',
      'Even out each person’s busiest day',
      'Keep the whole schedule short',
      'Respect people’s preferred times',
    ]) {
      expect(screen.getByRole('button', { name: `${name}, priority Off` })).toBeTruthy();
    }
  });

  it('opens Off, Low, Medium and High under the row, and a choice closes them', () => {
    const props = open();
    const row = screen.getByRole('button', {
      name: 'Keep each person’s sessions close together, priority Off',
    });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Off',
      'Low',
      'Medium',
      'High',
    ]);
    expect(screen.getByRole('radio', { name: 'Off' }).getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(props.onChange).toHaveBeenLastCalledWith({ ...RULES_OFF, closeTogether: 'high' });
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('asks how many sessions a day only while that preference is on', () => {
    open();
    expect(screen.queryByLabelText('At most, sessions a day')).toBeNull();
    cleanup();

    const props = open({ value: { ...RULES_OFF, perDay: 'medium', perDayMax: '1' } });
    fireEvent.change(screen.getByLabelText('At most, sessions a day'), {
      target: { value: '2' },
    });
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...RULES_OFF,
      perDay: 'medium',
      perDayMax: '2',
    });
  });

  it('says whose rather-not times the preferred times read, once it is on (#383)', () => {
    open({ preferring: ['Ana', 'Ben'] });
    expect(screen.queryByText(/would rather not have/)).toBeNull();
    cleanup();

    open({ value: { ...RULES_OFF, preferredTimes: 'high' }, preferring: ['Ana', 'Ben'] });
    expect(
      screen.getByText('Weighs the times Ana and Ben would rather not have, from their answers.'),
    ).toBeTruthy();
    cleanup();

    open({
      value: { ...RULES_OFF, preferredTimes: 'low' },
      preferring: ['Ana', 'Ben', 'Cleo'],
    });
    expect(
      screen.getByText('Weighs the times 3 people would rather not have, from their answers.'),
    ).toBeTruthy();
  });

  it('says the preferred times have nothing to weigh while nobody has marked any', () => {
    open({ value: { ...RULES_OFF, preferredTimes: 'medium' } });
    expect(
      screen.getByText(
        'Nobody has marked a time they’d rather not have yet, so this has nothing to weigh.',
      ),
    ).toBeTruthy();
  });

  it('says a higher priority wins over a lower one', () => {
    open();
    expect(
      screen.getByText('The solver trades these off. A higher priority wins over a lower one.'),
    ).toBeTruthy();
  });
});

describe('a problem', () => {
  it('is drawn under its rule and spoken with it', () => {
    open({
      value: { ...RULES_OFF, gapMinutes: '-5', perDay: 'low', perDayMax: 'x' },
      problems: {
        min_gap_between_sessions: 'Give it in whole minutes.',
        max_sessions_per_day: 'Give a whole number.',
      },
    });
    expect(screen.getByText('Give it in whole minutes.')).toBeTruthy();
    expect(
      screen.getByRole('switch', {
        name: 'A gap between a person’s sessions, Give it in whole minutes.',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Limit each person’s sessions a day, priority Low, Give a whole number.',
      }),
    ).toBeTruthy();
  });
});

describe('rulesOn', () => {
  it('counts the rules that are on', () => {
    expect(rulesOn(RULES_OFF)).toBe(0);
    expect(
      rulesOn({
        ...RULES_OFF,
        openingHours: SCHOOL_HOURS,
        gapMinutes: '60',
        shareRooms: true,
        evenLoad: 'low',
        preferredTimes: 'high',
      }),
    ).toBe(5);
  });
});
