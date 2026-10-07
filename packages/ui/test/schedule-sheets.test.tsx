// @vitest-environment jsdom
/**
 * A Schedule Job's session and room sheets (#362, D-1), and the conflict line `LinkList` draws
 * under the row they open from.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { LinkList } from '../src/components/LinkList';
import { RoomSheet, type RoomSheetValue } from '../src/schedule/RoomSheet';
import { SessionSheet, type SessionSheetValue } from '../src/schedule/SessionSheet';

afterEach(cleanup);

const EMPTY_SESSION: SessionSheetValue = {
  name: '',
  minutes: '',
  roomKind: '',
  people: '',
  optional: '',
  window: null,
};

function openSession(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    isNew: true,
    value: EMPTY_SESSION,
    onChange: vi.fn(),
    peopleCount: 0,
    optionalCount: 0,
    firstDay: { year: 2026, month: 9, day: 7 },
    onSave: vi.fn(),
    onDelete: vi.fn(),
    onDismiss: vi.fn(),
    locale: 'en-GB',
    ...overrides,
  };
  renderBoard(<SessionSheet {...props} />);
  return props;
}

describe('the session sheet', () => {
  it('hands back each field as it is typed', () => {
    const props = openSession();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Maths' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_SESSION, name: 'Maths' });

    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '120' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_SESSION, minutes: '120' });

    fireEvent.change(screen.getByLabelText('Room kind'), { target: { value: 'Exam hall' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_SESSION, roomKind: 'Exam hall' });

    fireEvent.change(screen.getByLabelText('People, one name per line'), {
      target: { value: 'Ana\nBen' },
    });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_SESSION, people: 'Ana\nBen' });
  });

  it('takes people who may not come in a list of their own (#489)', () => {
    const props = openSession();
    const optional = screen.getByLabelText('Optional people, one name per line');
    expect(optional.getAttribute('autocorrect')).toBe('off');

    fireEvent.change(optional, { target: { value: 'Cleo\nDan' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_SESSION, optional: 'Cleo\nDan' });

    cleanup();
    openSession({ optionalCount: 2 });
    expect(screen.getByText('2 optional')).toBeTruthy();
  });

  it('takes names without correcting them', () => {
    openSession();
    const people = screen.getByLabelText('People, one name per line');
    expect(people.getAttribute('autocorrect')).toBe('off');
    expect(people.getAttribute('autocapitalize')).toBe('words');
  });

  it('says how many people the paste reads as', () => {
    openSession({ peopleCount: 48 });
    expect(screen.getByText('48 people')).toBeTruthy();
    cleanup();
    openSession({ peopleCount: 1 });
    expect(screen.getByText('1 person')).toBeTruthy();
  });

  it('opens a window on the job’s first day, 09:00 to 12:00', () => {
    const props = openSession();
    fireEvent.click(screen.getByRole('switch', { name: 'Only at a set time' }));
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...EMPTY_SESSION,
      window: {
        day: { year: 2026, month: 9, day: 7 },
        from: { hour: 9, minute: 0 },
        to: { hour: 12, minute: 0 },
      },
    });
  });

  it('reads a window as its day and its hours, and clears it when turned off', () => {
    const props = openSession({
      value: {
        ...EMPTY_SESSION,
        window: {
          day: { year: 2026, month: 9, day: 8 },
          from: { hour: 8, minute: 30 },
          to: { hour: 11, minute: 0 },
        },
      },
    });
    expect(screen.getByRole('button', { name: 'Window day, Tue, 8 Sept 2026' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Window from, 08:30' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Window to, 11:00' })).toBeTruthy();

    fireEvent.click(screen.getByRole('switch', { name: 'Only at a set time' }));
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_SESSION, window: null });
  });

  it('offers Delete only on a session that exists', () => {
    openSession();
    expect(screen.getByText('New session')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    cleanup();

    const props = openSession({ isNew: false });
    expect(screen.getByText('Edit session')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(props.onDelete).toHaveBeenCalled();
  });

  it('saves and cancels', () => {
    const props = openSession();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onSave).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalled();
  });
});

const EMPTY_ROOM: RoomSheetValue = { name: '', kind: '', seats: '' };

describe('the room sheet', () => {
  it('hands back name, kind and seats as typed, and saves', () => {
    const props = {
      visible: true,
      isNew: true,
      value: EMPTY_ROOM,
      onChange: vi.fn(),
      onSave: vi.fn(),
      onDelete: vi.fn(),
      onDismiss: vi.fn(),
    };
    renderBoard(<RoomSheet {...props} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hall A' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_ROOM, name: 'Hall A' });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'Exam hall' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_ROOM, kind: 'Exam hall' });
    fireEvent.change(screen.getByLabelText('Seats'), { target: { value: '60' } });
    expect(props.onChange).toHaveBeenLastCalledWith({ ...EMPTY_ROOM, seats: '60' });

    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onSave).toHaveBeenCalled();
  });
});

describe('a LinkList row with a problem', () => {
  it('draws the problem under the reading and speaks it with the row', () => {
    renderBoard(
      <LinkList
        label="Sessions"
        items={[
          {
            key: 's1',
            label: 'Maths',
            reading: '120 min · 2 people',
            problem: 'Doesn’t fit between the first and last day.',
            onPress: vi.fn(),
          },
          { key: 's2', label: 'Maths', reading: '90 min · 1 person', onPress: vi.fn() },
        ]}
      />,
    );
    expect(screen.getByText('Doesn’t fit between the first and last day.')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Maths, 120 min · 2 people, Doesn’t fit between the first and last day.',
      }),
    ).toBeTruthy();
    // Two rows may share a name; each is its own row.
    expect(screen.getByRole('button', { name: 'Maths, 90 min · 1 person' })).toBeTruthy();
  });
});
