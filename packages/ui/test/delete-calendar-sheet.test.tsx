// @vitest-environment jsdom
/**
 * Deleting a calendar somebody made (#239, FR-2), confirmed after the X on its row (#385): it
 * takes its events with it, and the press says how many before it is made — `ClearCalendarSheet`'s
 * rule, one calendar at a time.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { DeleteCalendarSheet, keptCalendarsNote } from '../src/calendar/DeleteCalendarSheet';
import type { DeleteCalendarSheetProps } from '../src/calendar/DeleteCalendarSheet';

afterEach(cleanup);

const TEST = { id: 'c1', name: 'Test', count: 3 };

function open(calendar: DeleteCalendarSheetProps['calendar'] = TEST) {
  const props: DeleteCalendarSheetProps = { calendar, onDelete: vi.fn(), onDismiss: vi.fn() };
  renderBoard(<DeleteCalendarSheet {...props} />);
  return props;
}

describe('the delete calendar sheet', () => {
  it('shows nothing while no calendar’s X has been pressed', () => {
    open(null);
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });

  it('names the calendar and how many events go with it, on the action', () => {
    open();
    expect(screen.getByRole('button', { name: 'Delete Test and 3 events' })).toBeTruthy();
    cleanup();
    open({ id: 'c2', name: 'Trip', count: 1 });
    expect(screen.getByRole('button', { name: 'Delete Trip and 1 event' })).toBeTruthy();
  });

  it('names only the calendar when it holds nothing', () => {
    open({ id: 'c3', name: 'Spare', count: 0 });
    expect(screen.getByRole('button', { name: 'Delete Spare' })).toBeTruthy();
    expect(screen.getByText(/It has no events\./)).toBeTruthy();
  });

  it('says the deletion reaches every device and cannot be undone', () => {
    open();
    expect(
      screen.getByText(
        'This deletes Test and its 3 events on every device signed in to your account. It cannot be undone.',
      ),
    ).toBeTruthy();
  });

  it('deletes only on that press, and Cancel deletes nothing', () => {
    const props = open();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Test and 3 events' }));
    expect(props.onDelete).toHaveBeenCalledWith('c1');
  });

  it('is a ruled danger control, the way every destructive press here is', () => {
    open();
    const action = screen.getByRole('button', { name: 'Delete Test and 3 events' });
    expect(getComputedStyle(action).borderTopColor).toBe(rgb(day.danger));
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
