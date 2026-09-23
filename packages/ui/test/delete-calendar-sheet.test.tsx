// @vitest-environment jsdom
/**
 * Deleting a calendar somebody made (#239, FR-2): it takes its events with it, and the press says
 * how many before it is made — `ClearCalendarSheet`'s rule, one calendar at a time.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { DeleteCalendarSheet, keptCalendarsNote } from '../src/calendar/DeleteCalendarSheet';
import type { DeleteCalendarSheetProps } from '../src/calendar/DeleteCalendarSheet';

afterEach(cleanup);

const TEST = { id: 'c1', name: 'Test', colour: '#C026D3', count: 3 };
const TRIP = { id: 'c2', name: 'Trip', colour: '#15803D', count: 1 };
const EMPTY = { id: 'c3', name: 'Spare', colour: '#B7791F', count: 0 };

function open(overrides: Partial<DeleteCalendarSheetProps> = {}) {
  const props: DeleteCalendarSheetProps = {
    visible: true,
    calendars: [TEST, TRIP, EMPTY],
    note: null,
    onDelete: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<DeleteCalendarSheet {...props} />);
  return props;
}

const choose = (name: string) =>
  fireEvent.click(screen.getByRole('radio', { name: `Calendar, ${name}` }));

describe('the delete calendar sheet', () => {
  it('deletes nothing until a calendar is chosen', () => {
    open();

    const action = screen.getByRole('button', { name: 'Delete' });
    expect(action.getAttribute('aria-disabled')).toBe('true');
  });

  it('names the calendar and how many events go with it, on the action', () => {
    open();

    choose('Test');
    expect(screen.getByRole('button', { name: 'Delete Test and 3 events' })).toBeTruthy();
    choose('Trip');
    expect(screen.getByRole('button', { name: 'Delete Trip and 1 event' })).toBeTruthy();
  });

  it('names only the calendar when it holds nothing', () => {
    open();

    choose('Spare');
    expect(screen.getByRole('button', { name: 'Delete Spare' })).toBeTruthy();
    expect(screen.getByText(/It has no events\./)).toBeTruthy();
  });

  it('says the deletion reaches every device and cannot be undone', () => {
    open();

    choose('Test');
    expect(
      screen.getByText(
        'This deletes Test and its 3 events on every device signed in to your account. It cannot be undone.',
      ),
    ).toBeTruthy();
  });

  it('deletes only on that press, and Cancel deletes nothing', () => {
    const props = open();

    choose('Test');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onDelete).not.toHaveBeenCalled();

    choose('Test');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Test and 3 events' }));
    expect(props.onDelete).toHaveBeenCalledWith('c1');
  });

  it('is a ruled danger control, the way every destructive press here is', () => {
    open();

    choose('Test');
    const action = screen.getByRole('button', { name: 'Delete Test and 3 events' });
    expect(getComputedStyle(action).borderTopColor).toBe(rgb(day.danger));
  });

  it('forgets a cancelled choice, so the next opening starts on none', () => {
    open();

    choose('Test');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Delete' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('says why the calendars it does not list are not there', () => {
    open({ note: keptCalendarsNote('Personal', true) });

    expect(
      screen.getByText(
        'Personal is your account’s own calendar, so it stays. Calendars from a connected account leave with it: disconnect it in Accounts.',
      ),
    ).toBeTruthy();
  });
});

describe('what the note says is kept', () => {
  it('names only what is actually there', () => {
    expect(keptCalendarsNote('Personal', false)).toBe(
      'Personal is your account’s own calendar, so it stays.',
    );
    expect(keptCalendarsNote(null, true)).toBe(
      'Calendars from a connected account leave with it: disconnect it in Accounts.',
    );
    expect(keptCalendarsNote(null, false)).toBeNull();
  });
});
