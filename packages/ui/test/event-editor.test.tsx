// @vitest-environment jsdom
/**
 * The editor sheet (FR-3).
 *
 * The interval maths is covered in `event-draft.test.ts`; what matters here is that the sheet
 * puts the right controls on screen for the draft it was handed — including the two that are
 * decisions rather than plumbing: Delete exists only when there is something to delete, and a
 * reading discloses the wheel that sets it, one at a time.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { ThemeProvider } from '../src/theme';
import { EventEditor } from '../src/calendar/EventEditor';
import { draftAtSlot, draftFromEvent } from '../src/calendar/event-draft';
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

/**
 * The same sheet, kept mounted so a new draft can be handed to it.
 *
 * The editor holds one thing of its own — which picker is open — and it is only observable
 * across a change of draft, which is exactly where it can outlive the row it belongs to.
 */
function openFor(draft: EventDraft) {
  const props = {
    draft,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDismiss: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
  };
  const tree = (shown: EventDraft) => (
    <ThemeProvider initial="light" systemScheme="light">
      <EventEditor {...props} draft={shown} />
    </ThemeProvider>
  );
  const rendered = render(tree(draft));
  return { ...props, rerender: (next: EventDraft) => rendered.rerender(tree(next)) };
}

/** A reading is the control that discloses its own picker: `Start time, 15:00`. */
function reading(name: string, value: string): HTMLElement {
  return screen.getByRole('button', { name: `${name}, ${value}` });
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

  it('keeps its pickers shut until a reading is pressed', () => {
    open(newDraft());

    // The sheet opens as a form, not as three wheels: the readings are the whole of it until
    // one of them is asked to change.
    expect(screen.queryByRole('button', { name: /^Start time hour/ })).toBeNull();
    expect(reading('Start time', '15:00').getAttribute('aria-expanded')).toBe('false');
  });

  /**
   * The picker opens on its own plane, not in the row that discloses it.
   *
   * Two things went wrong when it opened in the row, and they were the same thing: the form
   * became ~230dp taller than the sheet can be (Ends, Location and Notes below the fold), and
   * the wheel became a scroller inside the form's scroller — an arbitration Android resolves in
   * the parent's favour, so the sheet had to stop competing there, which then hid those same
   * rows behind an edge nothing could scroll past. In the tray neither is true: every row is
   * still a child of the form, and the wheel is not.
   */
  it('opens the picker outside the form, so no row leaves it', () => {
    open(newDraft());
    const form = () => screen.getByTestId('sheet-content');
    const rows = () => form().querySelectorAll('input').length;

    expect(screen.queryByTestId('sheet-tray')).toBeNull();
    const before = rows();

    fireEvent.click(reading('Start time', '15:00'));

    const tray = screen.getByTestId('sheet-tray');
    expect(tray.querySelector('[aria-label^="Start time hour"]')).toBeTruthy();
    expect(form().contains(tray)).toBe(false);
    // Title, Location and Notes are all still in the scroller the picker did not join.
    expect(rows()).toBe(before);
  });

  it('names the row the tray is setting, and offers the way back to the form', () => {
    open(newDraft());

    fireEvent.click(reading('Start time', '15:00'));
    expect(within(screen.getByTestId('sheet-tray')).getByText('Starts')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('sheet-tray')).toBeNull();
    expect(reading('Start time', '15:00').getAttribute('aria-expanded')).toBe('false');
  });

  it('sets the start to the minute, which the quarter-hour stepper could not', () => {
    const draft = newDraft();
    const { onChange } = open(draft);

    fireEvent.click(reading('Start time', '15:00'));
    fireEvent.click(screen.getByRole('button', { name: 'Start time minute, 07' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        startMs: draft.startMs + 7 * MINUTE,
        // The event moved rather than stretched, which is what the stepper did too.
        endMs: draft.endMs + 7 * MINUTE,
      }),
    );
  });

  it('opens one picker at a time, so the sheet stays a form', () => {
    open(newDraft());

    fireEvent.click(reading('Start time', '15:00'));
    expect(screen.getByRole('button', { name: 'Start time hour, 09' })).toBeTruthy();

    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    expect(screen.queryByRole('button', { name: /^Start time hour/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Day month, Feb' })).toBeTruthy();
  });

  it('shuts the picker it has open when its own reading is pressed again', () => {
    open(newDraft());

    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    expect(screen.queryByRole('button', { name: /^Day month/ })).toBeNull();
  });

  it('sets a date by its parts, which is what the +/- on a date could never do', () => {
    const { onChange } = open(newDraft());

    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    fireEvent.click(screen.getByRole('button', { name: 'Day month, Dec' }));

    expect(onChange).toHaveBeenCalledWith(
      // 15:00 in Zagreb on 10 December is CET, an hour off the CEST instant it moved from: the
      // wall-clock time is what a person moving a meeting to December keeps.
      expect.objectContaining({ startMs: Date.UTC(2026, 11, 10, 14) }),
    );
  });

  it('drops the clock rows when the event becomes all-day, because they no longer say anything', () => {
    open({ ...newDraft(), allDay: true });

    expect(screen.queryByRole('button', { name: /^Start time/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^End time/ })).toBeNull();
    // The day is still settable: an all-day event still belongs to a day.
    expect(reading('Day', 'Thu, 10 Sept 2026')).toBeTruthy();
  });

  it('closes a clock picker that the all-day switch just took away', () => {
    // Otherwise the wheel outlives the row it belonged to, and the next thing the sheet draws
    // is a start time picker under a field that no longer has a start time.
    const { rerender } = openFor(newDraft());

    fireEvent.click(reading('Start time', '15:00'));
    expect(screen.getByRole('button', { name: 'Start time hour, 09' })).toBeTruthy();

    rerender({ ...newDraft(), allDay: true });
    expect(screen.queryByRole('button', { name: /^Start time hour/ })).toBeNull();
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
