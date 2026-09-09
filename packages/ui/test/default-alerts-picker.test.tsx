// @vitest-environment jsdom
/**
 * The sheet that sets what a new event's alerts start as (FR-15's sixth setting).
 *
 * The list itself is `alert-list.test.tsx`. What is decided here is that the sheet shows **one**
 * kind at a time, and that it says what a default does and does not reach.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DefaultAlertsPicker } from '../src/calendar/DefaultAlertsPicker';
import { renderBoard } from './board';

afterEach(cleanup);

function show(kind: 'timed' | 'allDay' | null, value: readonly number[] = []) {
  const props = {
    kind,
    value,
    onChange: vi.fn(),
    onDismiss: vi.fn(),
    startHour: 9,
    locale: 'en-GB',
  };
  renderBoard(<DefaultAlertsPicker {...props} />);
  return props;
}

describe('which list is on the sheet', () => {
  it('is not on screen at all until a row asks for one', () => {
    show(null);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows the timed list alone, and names itself for it', () => {
    show('timed');

    // Twelve 44dp rows would be a sheet nobody reaches the end of on a phone, so the row that
    // was pressed decides which four or eight of them are here — plus the list's own `None`,
    // which is a row of the control rather than one of the offsets.
    expect(screen.getAllByRole('checkbox')).toHaveLength(8 + 1);
    expect(screen.getByText('Timed event alerts')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /On the day/ })).toBeNull();
  });

  it('shows the all-day list alone, at the hour the working day starts', () => {
    show('allDay');

    expect(screen.getAllByRole('checkbox')).toHaveLength(4 + 1);
    expect(
      screen.getByRole('checkbox', { name: 'All-day event alerts, On the day, 09:00' }),
    ).toBeTruthy();
  });

  it('follows the working day, because that is the only thing the hour comes from', () => {
    const props = {
      kind: 'allDay' as const,
      value: [],
      onChange: vi.fn(),
      onDismiss: vi.fn(),
      startHour: 6,
      locale: 'en-GB',
    };
    renderBoard(<DefaultAlertsPicker {...props} />);

    expect(
      screen.getByRole('checkbox', { name: 'All-day event alerts, On the day, 06:00' }),
    ).toBeTruthy();
  });
});

describe('setting it', () => {
  it('reports the whole set, so the default can be more than one alert', () => {
    const { onChange } = show('timed', [10]);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Timed event alerts, 1 day before' }));

    expect(onChange).toHaveBeenCalledWith([10, 1440]);
  });

  it('commits nothing on Done: every press has already been reported', () => {
    const { onChange, onDismiss } = show('timed', [10]);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(onDismiss).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('says plainly that it does not reach events already on the calendar', () => {
    show('timed');
    expect(screen.getByText(/keep the alerts they were saved with/i)).toBeTruthy();
  });
});
