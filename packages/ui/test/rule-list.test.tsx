// @vitest-environment jsdom
/**
 * A Schedule Job's rules (#363, D-1): the hard rules switched on in place, the preferences given a
 * priority, and a problem drawn under the rule it concerns.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { RULES_OFF, RuleList, rulesOn, type RuleListValue } from '../src/schedule/RuleList';

afterEach(cleanup);

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    value: RULES_OFF,
    onChange: vi.fn(),
    weekStartsOn: 1 as const,
    locale: 'en-GB',
    ...overrides,
  };
  renderBoard(<RuleList {...props} />);
  return props;
}

const SCHOOL_HOURS: RuleListValue['openingHours'] = {
  days: [1, 2, 3, 4, 5],
  from: { hour: 8, minute: 0 },
  to: { hour: 16, minute: 0 },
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
      openingHours: { ...SCHOOL_HOURS, days: [1, 2, 3, 4, 5, 6] },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Friday' }));
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...RULES_OFF,
      openingHours: { ...SCHOOL_HOURS, days: [1, 2, 3, 4] },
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

describe('the preferences', () => {
  it('reads each one’s priority, Off until chosen', () => {
    open();
    for (const name of [
      'Keep each person’s sessions close together',
      'Limit each person’s sessions a day',
      'Even out each person’s busiest day',
      'Keep the whole schedule short',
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
      }),
    ).toBe(4);
  });
});
