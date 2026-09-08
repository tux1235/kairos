// @vitest-environment jsdom
/**
 * The sheet that sets the working day (FR-15).
 *
 * The interval arithmetic is `working-hours.test.ts`; what matters here is that the sheet offers
 * two separate readings, that neither column can be left on an hour that would make the day
 * impossible, and that a spin reports the pair rather than the one value that moved.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { WorkingHoursPicker } from '../src/calendar/WorkingHoursPicker';

afterEach(cleanup);

const NINE_TO_FIVE = { startHour: 9, endHour: 17 };

function picker(onChange = vi.fn()) {
  renderBoard(
    <WorkingHoursPicker
      visible
      value={NINE_TO_FIVE}
      onChange={onChange}
      onDismiss={vi.fn()}
      locale="en-GB"
    />,
  );
  return onChange;
}

describe('WorkingHoursPicker', () => {
  it('shows nothing until it is opened', () => {
    renderBoard(
      <WorkingHoursPicker
        visible={false}
        value={NINE_TO_FIVE}
        onChange={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: /Working day/ })).toBeNull();
  });

  it('names its two columns separately, because they are two values and not one time', () => {
    picker();
    expect(screen.getByRole('button', { name: 'Working day start, 09' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Working day end, 17' })).toBeTruthy();
    expect(screen.getByText('Starts')).toBeTruthy();
    expect(screen.getByText('Ends')).toBeTruthy();
  });

  it('reports the whole pair when one end moves', () => {
    const onChange = picker();
    fireEvent.click(screen.getByRole('button', { name: 'Working day start, 07' }));
    expect(onChange).toHaveBeenCalledWith({ startHour: 7, endHour: 17 });
  });

  it('carries the other end rather than refusing a spin that would cross it', () => {
    const onChange = picker();
    fireEvent.click(screen.getByRole('button', { name: 'Working day end, 06' }));
    expect(onChange).toHaveBeenCalledWith({ startHour: 5, endHour: 6 });
  });

  it('offers no hour that would leave a day with nothing in it', () => {
    picker();
    // A day starting at 23:00 or ending at 00:00 is not a working day, so neither is on a wheel.
    expect(screen.queryByRole('button', { name: 'Working day start, 23' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Working day start, 22' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Working day end, 00' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Working day end, 23' })).toBeTruthy();
  });

  it('says what the setting reaches, rather than being a control that only looks like one', () => {
    picker();
    expect(screen.getByText(/new event from the board/i)).toBeTruthy();
  });
});
