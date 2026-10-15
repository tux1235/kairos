// @vitest-environment jsdom
/**
 * An event in a calendar Kairos may only read (#327, FR-2, NFR-9): a subscribed feed, or a
 * mirrored calendar the provider will not let us write to.
 *
 * The sheet opens as a record rather than a form. Nothing on it offers a change, because any
 * change would be accepted here and then lost — the feed's next refresh, or the provider's
 * refusal, puts the event back.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { EventEditor } from '../src/calendar/EventEditor';
import { draftFromEvent } from '../src/calendar/event-draft';
import type { EventDraft } from '../src/calendar/event-draft';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Local Zagreb midnight, 10 September 2026 (CEST) — `event-editor.test.tsx`'s own bench. */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const MINUTE = 60_000;

function open(draft: EventDraft, overrides: Record<string, unknown> = {}) {
  const props = {
    draft,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDelete: vi.fn(),
    onDismiss: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
    calendars: [{ id: 'c1', name: 'Personal', colour: '#3B82F6' }],
    calendarName: 'UK bank holidays',
    calendarColour: '#15803D',
    readOnly: true,
    ...overrides,
  };
  renderBoard(<EventEditor {...props} />);
  return props;
}

const timed = (location = '', notes = '') =>
  ({
    ...draftFromEvent(
      {
        id: 'feed-1',
        title: 'Team offsite',
        startMs: SEP_10 + 9 * 60 * MINUTE,
        endMs: SEP_10 + 17 * 60 * MINUTE,
        allDay: false,
        colour: '#15803D',
      },
      location,
      notes,
    ),
    calendarId: 'feed',
  }) satisfies EventDraft;

const allDay = () =>
  ({
    ...draftFromEvent(
      {
        id: 'feed-2',
        title: 'Summer bank holiday',
        startMs: SEP_10,
        endMs: SEP_10 + 24 * 60 * MINUTE,
        allDay: true,
        colour: '#15803D',
      },
      '',
      '',
    ),
    calendarId: 'feed',
  }) satisfies EventDraft;

describe('an event Kairos may only read', () => {
  it('says what it is, not that it is being edited', () => {
    open(timed());

    expect(screen.getByText('Event')).toBeTruthy();
    expect(screen.queryByText('Edit event')).toBeNull();
    expect(screen.getByText('Team offsite')).toBeTruthy();
  });

  it('offers no Save and no Delete, only a way out', () => {
    const props = open(timed());

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete event' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    // The last of them is the footer's; the first is the scrim, which was always there.
    const close = screen.getAllByRole('button', { name: 'Close' });
    expect(close).toHaveLength(2);
    fireEvent.click(close[1]!);
    expect(props.onDismiss).toHaveBeenCalled();
  });

  it('has nothing to type into, switch or press', () => {
    open(timed('Kaffeine', 'Bring a coat'));

    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    // The only controls left are the ways out: the scrim, and the footer's Close.
    expect(screen.getAllByRole('button')).toHaveLength(
      screen.getAllByRole('button', { name: 'Close' }).length,
    );
  });

  it('reads out every value it holds, by name', () => {
    open(timed('Kaffeine', 'Bring a coat'));

    for (const name of [
      'Day, Thu, 10 Sept 2026',
      'Start time, 09:00',
      'End time, 17:00',
      'Location, Kaffeine',
      'Notes, Bring a coat',
      'Calendar, UK bank holidays',
    ]) {
      expect(screen.getByLabelText(name)).toBeTruthy();
    }
    // A day that can't be changed carries no chevron: nothing opens from it (#561).
    expect(
      screen.getByLabelText('Day, Thu, 10 Sept 2026').querySelector('[aria-hidden="true"]'),
    ).toBeNull();
  });

  it('leaves out a place and notes it does not have, rather than inviting one', () => {
    open(timed());

    expect(screen.queryByText('Add a place')).toBeNull();
    expect(screen.queryByText('Add notes')).toBeNull();
    expect(screen.queryByLabelText(/^Location/)).toBeNull();
    expect(screen.queryByLabelText(/^Notes/)).toBeNull();
  });

  it('shows an all-day event by its day alone', () => {
    open(allDay());

    expect(screen.getByLabelText('Day, Thu, 10 Sept 2026')).toBeTruthy();
    expect(screen.queryByLabelText(/^Start time/)).toBeNull();
    expect(screen.queryByLabelText(/^All-day/)).toBeNull();
  });

  it('does not offer colour, tags or invitees', () => {
    open(timed(), { canColourAndTag: true, canInvite: true });

    expect(screen.queryByLabelText(/^Colour/)).toBeNull();
    expect(screen.queryByLabelText(/^Tags/)).toBeNull();
    expect(screen.queryByLabelText(/^Invitees/)).toBeNull();
  });

  it('says why, naming the calendar', () => {
    open(timed());

    expect(
      screen.getByText(
        "Kairos can only read UK bank holidays, so this event can't be changed here.",
      ),
    ).toBeTruthy();
  });

  it('says why ahead of an overlap, which it can do nothing about', () => {
    open(timed(), {
      clashes: [
        { title: 'Standup', startMs: SEP_10 + 9 * 60 * MINUTE, endMs: SEP_10 + 10 * 60 * MINUTE },
      ],
    });

    expect(screen.getByText(/^Kairos can only read/)).toBeTruthy();
    expect(screen.queryByText(/Standup/)).toBeNull();
  });
});

describe('an event Kairos may only read, with its tasks (#544)', () => {
  const coat = { id: 'coat', title: 'Bring lab coat', done: false };

  it('offers its tasks, and says they stay in Kairos', () => {
    open(timed(), { tasks: [coat], onTasksChange: vi.fn() });

    expect(screen.getByRole('checkbox', { name: 'Bring lab coat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a task' })).toBeTruthy();
    expect(
      screen.getByText(
        "Kairos can only read UK bank holidays, so this event can't be changed here. Tasks you add stay in Kairos.",
      ),
    ).toBeTruthy();
    // Still a record: the event itself offers nothing.
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByLabelText('Title')).toBeNull();
  });

  it('adds a task from the record', () => {
    const onTasksChange = vi.fn();
    open(timed(), { tasks: [], onTasksChange });
    fireEvent.click(screen.getByRole('button', { name: 'Add a task' }));
    const plane = within(screen.getByTestId('sheet-plane'));

    fireEvent.change(plane.getByLabelText('Task'), { target: { value: 'Read chapter 4' } });
    fireEvent.click(plane.getByRole('button', { name: 'Add' }));

    expect(onTasksChange).toHaveBeenCalledWith([
      { id: null, title: 'Read chapter 4', done: false },
    ]);
  });

  it('leaves the tasks out where the caller has not wired them', () => {
    open(timed());
    expect(screen.queryByRole('button', { name: 'Add a task' })).toBeNull();
  });
});

describe('an event Kairos may write', () => {
  it('is the editor it always was', () => {
    open(timed(), { readOnly: false });

    expect(screen.getByText('Edit event')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete event' })).toBeTruthy();
    expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Team offsite');
    expect(screen.queryByText(/^Kairos can only read/)).toBeNull();
  });
});
