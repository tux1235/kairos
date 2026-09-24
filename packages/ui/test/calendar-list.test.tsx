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
import type { CalendarListProps } from '../src/calendar/CalendarList';

afterEach(cleanup);

const CALENDARS = [
  { id: 'c1', name: 'Personal', colour: '#3B82F6', visible: true },
  { id: 'c2', name: 'Kids’ school', colour: '#123456', visible: false },
];

/** #250: one name in two connected accounts, and a third calendar whose name is its own. */
const TWO_WORKS = [
  { id: 'c1', name: 'Work', colour: '#3B82F6', visible: true, account: 'maya@gmail.com' },
  { id: 'c2', name: 'Work', colour: '#15803D', visible: true, account: 'maya.work@company.com' },
  { id: 'c3', name: 'Birthdays', colour: '#B7791F', visible: true, account: 'maya@gmail.com' },
];

describe('a calendar that is not working (#160)', () => {
  it('says what is wrong under its name, in words', () => {
    list([
      { id: 'c1', name: 'Personal', colour: '#3B82F6', visible: true, failure: null },
      {
        id: 'c3',
        name: 'UK holidays',
        colour: '#3B82F6',
        visible: true,
        failure: 'Didn’t refresh. Showing what it last had.',
      },
    ]);

    expect(screen.getByText('Didn’t refresh. Showing what it last had.')).toBeTruthy();
    expect(screen.getAllByText(/Didn’t refresh/)).toHaveLength(1);
  });
});

function list(calendars: CalendarListProps['calendars'] = CALENDARS) {
  const onOpenColour = vi.fn();
  const onVisibleChange = vi.fn();
  renderBoard(
    <CalendarList
      calendars={calendars}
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

  // #250: Settings lists the same pair the editor's picker does, so it needs the same answer —
  // and here a row carries two controls of its own, which would otherwise be two identical names.
  describe('two calendars sharing a name (#250)', () => {
    it('says which account each belongs to, on the row and to the ear', () => {
      list(TWO_WORKS);

      expect(screen.getByText('maya@gmail.com')).toBeTruthy();
      expect(screen.getByText('maya.work@company.com')).toBeTruthy();
      expect(screen.getAllByText('Work')).toHaveLength(2);
    });

    it('names the account on every control of the row, not only on the row', () => {
      list(TWO_WORKS);

      // `Disconnect Google` twice names neither of them (#211). Two `Show Work` switches and two
      // `Work, colour ...` buttons are the same defect one screen over.
      expect(screen.getByRole('switch', { name: 'Show Work, maya@gmail.com' })).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Show Work, maya.work@company.com' })).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Work, maya@gmail.com, colour Blue' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Work, maya.work@company.com, colour Green' }),
      ).toBeTruthy();
    });

    it('still reports the right calendar from a qualified control', () => {
      const { onVisibleChange, onOpenColour } = list(TWO_WORKS);

      fireEvent.click(screen.getByRole('switch', { name: 'Show Work, maya.work@company.com' }));
      expect(onVisibleChange).toHaveBeenCalledWith('c2', false);

      fireEvent.click(screen.getByRole('button', { name: 'Work, maya@gmail.com, colour Blue' }));
      expect(onOpenColour).toHaveBeenCalledWith('c1');
    });

    it('leaves a calendar whose name is its own exactly as it was', () => {
      list(TWO_WORKS);

      expect(screen.getByRole('switch', { name: 'Show Birthdays' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Birthdays, colour Gold' })).toBeTruthy();
      expect(screen.queryByText('maya@gmail.com')).toBeTruthy();
      // …and says nothing about its account under its name: only the colliding pair earns that.
      expect(screen.queryAllByText('maya@gmail.com')).toHaveLength(1);
    });
  });
});
