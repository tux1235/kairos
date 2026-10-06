// @vitest-environment jsdom
/**
 * A list of places to go (Settings' index): rows that read as somewhere to press into.
 *
 * The owner found the first index unreadable as navigation — a caps label over a value in the
 * cord is how a *setting* reads here, so nothing said the rows led anywhere (2026-09-16). What is
 * asserted is what makes a row a way in: the whole row is one button named by the place and its
 * state, and it leads with a drawn arm.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { LinkList } from '../src/components/LinkList';

afterEach(cleanup);

function list(underRule?: boolean) {
  const calendar = vi.fn();
  const account = vi.fn();
  renderBoard(
    <LinkList
      label="Settings"
      underRule={underRule}
      items={[
        { label: 'Calendar', reading: 'Monday · 09:00 – 17:00', onPress: calendar },
        { label: 'Account', reading: 'Signed out', onPress: account },
      ]}
    />,
  );
  return { calendar, account };
}

describe('LinkList', () => {
  it('makes each whole row one button, named by the place and what it holds', () => {
    list();

    const rows = screen.getAllByRole('button');
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Calendar, Monday · 09:00 – 17:00',
      'Account, Signed out',
    ]);
    expect(rows[0]!.textContent).toBe('CalendarMonday · 09:00 – 17:00');
  });

  it('draws the way in on every row, and keeps it from the reader', () => {
    list();

    for (const row of screen.getAllByRole('button')) {
      expect(row.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it('goes where the pressed row says', () => {
    const { calendar, account } = list();

    fireEvent.click(screen.getByRole('button', { name: /^Account,/ }));

    expect(account).toHaveBeenCalledTimes(1);
    expect(calendar).not.toHaveBeenCalled();
  });

  it('leaves the first hairline to the masthead rod it sits under, and keeps the rest', () => {
    list(true);

    const [first, second] = screen.getAllByRole('button');
    expect(first!.style.borderTopColor).toBe('rgba(0, 0, 0, 0)');
    expect(second!.style.borderTopColor).not.toBe('rgba(0, 0, 0, 0)');
  });
});
