// @vitest-environment jsdom
/**
 * The editor sheet (FR-3).
 *
 * The interval maths is covered in `event-draft.test.ts`; what matters here is that the sheet
 * puts the right controls on screen for the draft it was handed — including the two that are
 * decisions rather than plumbing: Delete exists only when there is something to delete, and the
 * step that would break the interval is *disabled* rather than allowed and then reported.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { EventEditor } from '../src/calendar/EventEditor';
import { SLOT_MINUTES, draftAtSlot, draftFromEvent } from '../src/calendar/event-draft';
import type { EventDraft } from '../src/calendar/event-draft';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Local Zagreb midnight, 10 September 2026 (CEST). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const MINUTE = 60_000;

function open(draft: EventDraft | null, overrides: Record<string, unknown> = {}) {
  const props = {
    draft,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDismiss: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
    ...overrides,
  };
  renderBoard(<EventEditor {...props} />);
  return props;
}

const newDraft = () => draftAtSlot(SEP_10, 15 * 60, '#3B82F6');

const existingDraft = () =>
  draftFromEvent(
    {
      id: 'seed-1',
      title: 'Coffee with Ana',
      startMs: SEP_10 + 15 * 60 * MINUTE,
      endMs: SEP_10 + 15 * 60 * MINUTE + 45 * MINUTE,
      allDay: false,
      colour: '#3B82F6',
    },
    'Kaffeine',
    'Ask about the roster',
  );

describe('what the sheet is for', () => {
  it('is not on screen at all without a draft', () => {
    open(null);

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('names itself for a new event, and offers no Delete', () => {
    open(newDraft());

    expect(screen.getByText('New event')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('names itself for an existing event, and offers Delete when the caller allows it', () => {
    const onDelete = vi.fn();
    open(existingDraft(), { onDelete });

    expect(screen.getByText('Edit event')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('carries the values it was given, including the fields the board never draws', () => {
    open(existingDraft());

    expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Coffee with Ana');
    expect(screen.getByLabelText('Location')).toHaveProperty('value', 'Kaffeine');
    expect(screen.getByLabelText('Notes')).toHaveProperty('value', 'Ask about the roster');
  });
});

describe('editing', () => {
  it('reports a new title without holding one of its own', () => {
    const { onChange } = open(newDraft());

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Standup' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ title: 'Standup' }));
  });

  it('steps the start by a quarter-hour and takes the end with it', () => {
    const draft = newDraft();
    const { onChange } = open(draft);

    fireEvent.click(
      screen.getByRole('button', { name: `Start time forward ${SLOT_MINUTES} minutes` }),
    );
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        startMs: draft.startMs + SLOT_MINUTES * MINUTE,
        endMs: draft.endMs + SLOT_MINUTES * MINUTE,
      }),
    );
  });

  it('disables the end step that would cross the start', () => {
    // A draft already at the floor: one slot long, with nothing left to give back.
    const floored = { ...newDraft(), endMs: SEP_10 + (15 * 60 + SLOT_MINUTES) * MINUTE };
    open(floored);

    const back = screen.getByRole('button', { name: `End time back ${SLOT_MINUTES} minutes` });
    expect(back.getAttribute('aria-disabled')).toBe('true');
    // And the forward step is still open, so the control is disabled rather than dead.
    const forward = screen.getByRole('button', {
      name: `End time forward ${SLOT_MINUTES} minutes`,
    });
    expect(forward.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('drops the clock rows when the event becomes all-day, because they no longer say anything', () => {
    open({ ...newDraft(), allDay: true });

    expect(screen.queryByRole('button', { name: /^Start time/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^End time/ })).toBeNull();
    // The day is still steppable: an all-day event still belongs to a day.
    expect(screen.getByRole('button', { name: 'Day forward 1 day' })).toBeTruthy();
  });

  it('announces the all-day switch as a switch, with its state', () => {
    open({ ...newDraft(), allDay: true });

    const toggle = screen.getByRole('switch', { name: 'All-day' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it('says so when the end lands on another day, so it cannot read as an earlier time', () => {
    const overnight = {
      ...newDraft(),
      startMs: SEP_10 + 23 * 60 * MINUTE,
      endMs: SEP_10 + 25 * 60 * MINUTE,
    };
    open(overnight);

    expect(screen.getByText(/11 Sep/)).toBeTruthy();
  });
});

describe('leaving', () => {
  it('saves through the caller', () => {
    const { onSave } = open(newDraft());

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalled();
  });

  it('offers three ways out, because three platforms expect different ones', () => {
    const { onDismiss } = open(newDraft());

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
