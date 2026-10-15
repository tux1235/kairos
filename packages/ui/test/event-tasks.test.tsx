// @vitest-environment jsdom
/**
 * An event's tasks on the editor and on the task sheet (#467, ADR-022).
 *
 * What is the sheets' own: the TASKS group adds on a pop-up (#694) and ticks and removes from its
 * rows, without writing anything; a repeating event says its tasks are one occurrence's; Delete
 * says the tasks stay before it acts; and an event's task names its event where the Due rows would
 * be, because its due is the event's.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { EventEditor } from '../src/calendar/EventEditor';
import { TaskSheet } from '../src/calendar/TaskSheet';
import { draftFromEvent } from '../src/calendar/event-draft';
import type { EventDraft } from '../src/calendar/event-draft';
import type { EventTaskDraft } from '../src/calendar/tasks';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Tuesday 20 October 2026, 14:00 in Zagreb (CEST, +2). */
const TUE_1400 = Date.UTC(2026, 9, 20, 12);
const HOUR = 3_600_000;

const lab = (overrides: Partial<EventDraft> = {}): EventDraft => ({
  ...draftFromEvent({
    id: 'lab',
    title: 'Chemistry lab',
    startMs: TUE_1400,
    endMs: TUE_1400 + 2 * HOUR,
    allDay: false,
    colour: '#3B82F6',
  }),
  ...overrides,
});

const coat: EventTaskDraft = { id: 'coat', title: 'Bring lab coat', done: false };

function open(draft: EventDraft, overrides: Record<string, unknown> = {}) {
  const props = {
    draft,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDismiss: vi.fn(),
    onDelete: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
    tasks: [coat],
    onTasksChange: vi.fn(),
    ...overrides,
  };
  renderBoard(<EventEditor {...props} />);
  return props;
}

describe('the event editor’s TASKS group', () => {
  it('is left out where the caller has not wired tasks', () => {
    open(lab(), { tasks: undefined, onTasksChange: undefined });
    expect(screen.queryByRole('button', { name: 'Add a task' })).toBeNull();
  });

  // #694: a task is added on a pop-up, as every other choice on the sheet is set (#657), so its
  // field is in the middle of the screen and not under the keyboard at the sheet's foot.
  it('adds a task on a pop-up, once, though the field commits twice on return (#694)', () => {
    const { onTasksChange } = open(lab());
    expect(screen.queryByTestId('sheet-plane')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add a task' }));
    const plane = within(screen.getByTestId('sheet-plane'));
    expect(plane.getByText('New task')).toBeTruthy();
    const field = plane.getByLabelText('Task');
    fireEvent.change(field, { target: { value: '  Print worksheet ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.blur(field);

    expect(onTasksChange).toHaveBeenCalledTimes(1);
    expect(onTasksChange).toHaveBeenCalledWith([
      coat,
      { id: null, title: 'Print worksheet', done: false },
    ]);
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
  });

  it('holds Add back until there are words, then adds and closes (#694)', () => {
    const { onTasksChange } = open(lab());
    fireEvent.click(screen.getByRole('button', { name: 'Add a task' }));
    const plane = within(screen.getByTestId('sheet-plane'));

    fireEvent.change(plane.getByLabelText('Task'), { target: { value: '   ' } });
    fireEvent.click(plane.getByRole('button', { name: 'Add' }));
    expect(onTasksChange).not.toHaveBeenCalled();

    fireEvent.change(plane.getByLabelText('Task'), { target: { value: 'Label the beakers' } });
    fireEvent.click(plane.getByRole('button', { name: 'Add' }));
    expect(onTasksChange).toHaveBeenCalledWith([
      coat,
      { id: null, title: 'Label the beakers', done: false },
    ]);
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
  });

  it('adds nothing on Cancel, though words were typed (#694)', () => {
    const { onTasksChange } = open(lab());
    fireEvent.click(screen.getByRole('button', { name: 'Add a task' }));
    const plane = within(screen.getByTestId('sheet-plane'));
    const field = plane.getByLabelText('Task');

    fireEvent.change(field, { target: { value: 'Never mind' } });
    fireEvent.blur(field);
    fireEvent.click(plane.getByRole('button', { name: 'Cancel' }));

    expect(onTasksChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId('sheet-plane')).toBeNull();

    // And the next opening starts empty.
    fireEvent.click(screen.getByRole('button', { name: 'Add a task' }));
    expect((screen.getByLabelText('Task') as HTMLInputElement).value).toBe('');
  });

  it('ticks a task from its row, and takes it off from its own cross', () => {
    const { onTasksChange } = open(lab());

    const row = screen.getByRole('checkbox', { name: 'Bring lab coat' });
    expect(row.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(row);
    expect(onTasksChange).toHaveBeenLastCalledWith([{ ...coat, done: true }]);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Bring lab coat' }));
    expect(onTasksChange).toHaveBeenLastCalledWith([]);
  });

  it('says a done task is done, and strikes it through', () => {
    open(lab(), { tasks: [{ ...coat, done: true }] });
    const row = screen.getByRole('checkbox', { name: 'Bring lab coat' });
    expect(row.getAttribute('aria-checked')).toBe('true');
    expect(getComputedStyle(screen.getByText('Bring lab coat')).textDecoration).toBe(
      'line-through',
    );
  });

  it('says a repeating event’s tasks are the opened occurrence’s alone', () => {
    open(lab({ rrule: 'FREQ=WEEKLY' }));
    expect(screen.getByText(/^For Tue.*20 Oct.* only, not every time it repeats\.$/)).toBeTruthy();
  });

  it('says nothing of the kind for an event that does not repeat', () => {
    open(lab());
    expect(screen.queryByText(/not every time it repeats/)).toBeNull();
  });
});

describe('deleting an event with tasks', () => {
  it('deletes at once when the event has none', () => {
    const { onDelete } = open(lab(), { keptTasks: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('says the tasks stay, by count, and deletes from the plane', () => {
    const { onDelete } = open(lab(), { keptTasks: 2 });

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    expect(onDelete).not.toHaveBeenCalled();
    const plane = within(screen.getByTestId('sheet-plane'));
    expect(plane.getByText('Delete Chemistry lab. Its 2 tasks stay in Tasks.')).toBeTruthy();
    // The sheet's Delete is behind the pop-up while it asks (#657), so it cannot be pressed twice.
    expect(screen.getAllByRole('button', { name: 'Delete event' })).toHaveLength(1);

    fireEvent.click(plane.getByRole('button', { name: 'Delete event' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('counts one task in the singular, and names an untitled event', () => {
    open(lab({ title: '' }), { keptTasks: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    expect(screen.getByText('Delete this event. Its 1 task stays in Tasks.')).toBeTruthy();
  });

  it('heads the occurrence question with it for a repeating event, without a count', () => {
    const { onDelete } = open(lab({ rrule: 'FREQ=WEEKLY' }), {
      keptTasks: 3,
      deleteScopes: ['this', 'all'],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    expect(screen.getByText('Delete Chemistry lab. Its tasks stay in Tasks.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete, This event' }));
    expect(onDelete).toHaveBeenCalledWith('this');
  });
});

describe('an event’s task on the task sheet', () => {
  it('names its event and when it is due where the Due rows would be', () => {
    renderBoard(
      <TaskSheet
        draft={{
          id: 'coat',
          title: 'Bring lab coat',
          dueMs: TUE_1400,
          allDay: false,
          done: false,
          event: 'Chemistry lab',
        }}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
        timeZone={ZAGREB}
        locale="en-GB"
      />,
    );

    expect(screen.getByText('With Chemistry lab')).toBeTruthy();
    expect(screen.getByText('Tue 20 Oct · 14:00')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Due' })).toBeNull();
  });
});
