// @vitest-environment jsdom
/**
 * An account's calendars in Settings (FR-13): each one's colour and whether the views draw it.
 *
 * A calendar's name is somebody's own words, so it is read as written and never as a caps label;
 * its colour is named in words beside the mark, because the mark alone is colour alone (NFR-6).
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { CalendarList } from '../src/calendar/CalendarList';

afterEach(cleanup);

const CALENDARS = [
  { id: 'c1', name: 'Personal', colour: '#3B82F6', visible: true },
  { id: 'c2', name: 'Kids’ school', colour: '#123456', visible: false },
];

function list() {
  const onOpenColour = vi.fn();
  const onVisibleChange = vi.fn();
  renderBoard(
    <CalendarList
      calendars={CALENDARS}
      onOpenColour={onOpenColour}
      onVisibleChange={onVisibleChange}
    />,
  );
  return { onOpenColour, onVisibleChange };
}

describe('CalendarList', () => {
  it('reads each calendar by its name and its colour’s name', () => {
    list();

    // The colour is its own button, drawn as one (owner, 2026-09-16): a name in the cord beside a
    // switch did not read as something to press.
    expect(screen.getByRole('button', { name: 'Personal, colour Blue' }).textContent).toBe('Blue');
    expect(screen.getByText('Personal')).toBeTruthy();
    // A colour a provider chose that the palette does not have is still stated, not left blank.
    expect(screen.getByRole('button', { name: 'Kids’ school, colour Custom' })).toBeTruthy();
  });

  it('says whether each calendar is shown, on its own switch', () => {
    list();

    expect(screen.getByRole('switch', { name: 'Show Personal' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(
      screen.getByRole('switch', { name: 'Show Kids’ school' }).getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('reports the calendar a switch belongs to, and the state it is moving to', () => {
    const { onVisibleChange } = list();

    fireEvent.click(screen.getByRole('switch', { name: 'Show Personal' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show Kids’ school' }));

    expect(onVisibleChange.mock.calls).toEqual([
      ['c1', false],
      ['c2', true],
    ]);
  });

  it('opens the colour of the calendar that was pressed', () => {
    const { onOpenColour } = list();

    fireEvent.click(screen.getByRole('button', { name: 'Kids’ school, colour Custom' }));

    expect(onOpenColour).toHaveBeenCalledWith('c2');
  });
});
