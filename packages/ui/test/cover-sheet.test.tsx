// @vitest-environment jsdom
/**
 * Who or what one rule covers (#382): all of its kind as the list's zero, then each item, ticked
 * in place, with a filter once the list is long.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { CoverSheet } from '../src/schedule/CoverSheet';

afterEach(cleanup);

const ROOMS = [
  { key: 'r1', name: 'Hall A', detail: 'Exam hall' },
  { key: 'r2', name: 'Lab', detail: 'Lab' },
];

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    kind: 'rooms' as const,
    sentence: 'Rooms open only at set hours',
    items: ROOMS,
    value: null,
    onChange: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<CoverSheet {...props} />);
  return props;
}

const checked = (name: string) =>
  screen.getByRole('checkbox', { name }).getAttribute('aria-checked');

describe('CoverSheet', () => {
  it('leads with the rule, and lists all rooms before each room with its kind', () => {
    open();
    expect(screen.getByText('Rooms open only at set hours')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').map((row) => row.getAttribute('aria-label'))).toEqual([
      'All rooms',
      'Hall A, Exam hall',
      'Lab, Lab',
    ]);
    expect(checked('All rooms')).toBe('true');
    expect(checked('Hall A, Exam hall')).toBe('false');
  });

  it('leaves all when one is ticked, and clears the items when all is', () => {
    const props = open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hall A, Exam hall' }));
    expect(props.onChange).toHaveBeenLastCalledWith(['r1']);
    cleanup();

    const next = open({ value: ['r1'] });
    expect(checked('All rooms')).toBe('false');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lab, Lab' }));
    expect(next.onChange).toHaveBeenLastCalledWith(['r1', 'r2']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'All rooms' }));
    expect(next.onChange).toHaveBeenLastCalledWith(null);
  });

  // The screen refuses a rule that covers nothing; the sheet does not stop the last untick,
  // since stopping it would leave no way from one room to another but through "all".
  it('lets the last item be unticked', () => {
    const props = open({ value: ['r1'] });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hall A, Exam hall' }));
    expect(props.onChange).toHaveBeenLastCalledWith([]);
  });

  it('offers a filter only once the list is long, and says when nothing matches', () => {
    open({ kind: 'people', items: [{ key: 'ana', name: 'Ana' }] });
    expect(screen.getByRole('checkbox', { name: 'Everyone' })).toBeTruthy();
    expect(screen.queryByLabelText('Find a person')).toBeNull();
    cleanup();

    const people = Array.from({ length: 12 }, (_, index) => ({
      key: `p${index}`,
      name: index === 7 ? 'Zora' : `Person ${index}`,
    }));
    open({ kind: 'people', items: people });
    fireEvent.change(screen.getByLabelText('Find a person'), { target: { value: 'zo' } });
    expect(screen.getAllByRole('checkbox').map((row) => row.getAttribute('aria-label'))).toEqual([
      'Everyone',
      'Zora',
    ]);
    fireEvent.change(screen.getByLabelText('Find a person'), { target: { value: 'xyz' } });
    expect(screen.getByText('No person matches “xyz”.')).toBeTruthy();
  });

  it('says when the job has none of the kind yet', () => {
    open({ items: [] });
    expect(screen.getByText('No rooms in the job yet.')).toBeTruthy();
  });

  it('closes on Done', () => {
    const props = open();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onDismiss).toHaveBeenCalled();
  });
});
