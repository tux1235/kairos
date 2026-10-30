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
import { day, renderBoard, rgb } from './board';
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
function openFor(draft: EventDraft, overrides: Record<string, unknown> = {}) {
  const props = {
    draft,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDismiss: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
    ...overrides,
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
    expect(screen.queryByRole('button', { name: 'Delete event' })).toBeNull();
  });

  it('names itself for an existing event, and offers Delete when the caller allows it', () => {
    const onDelete = vi.fn();
    open(existingDraft(), { onDelete });

    expect(screen.getByText('Edit event')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('carries the values it was given, including the fields the board never draws', () => {
    open(existingDraft());

    expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Coffee with Ana');
    expect(screen.getByLabelText('Location')).toHaveProperty('value', 'Kaffeine');
    // The notes are a reading, opened on a pop-up (#697).
    expect(screen.getByRole('button', { name: 'Notes, Ask about the roster' })).toBeTruthy();
  });

  // #697: every other value on the sheet opens on a pop-up (#657), and since #694 so does a task.
  // The notes do too. They are the draft as they're typed, so Done keeps them, as a wheel does.
  it('opens the notes on a pop-up, writes them to the draft as typed, and closes on Done (#697)', () => {
    const { onChange } = open(newDraft());
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
    expect(screen.getByText('Add notes')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Notes, None' }));
    const plane = within(screen.getByTestId('sheet-plane'));
    const field = plane.getByLabelText('Notes');
    expect(field.tagName).toBe('TEXTAREA');
    fireEvent.change(field, { target: { value: 'Bring the book' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ notes: 'Bring the book' }));

    fireEvent.click(plane.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
  });
});

describe('editing', () => {
  it('reports a new title without holding one of its own', () => {
    const { onChange } = open(newDraft());

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Standup' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ title: 'Standup' }));
  });

  it('marks the day as something that opens, as it opens the date wheel (#561)', () => {
    open(newDraft());
    const day = reading('Day', 'Thu, 10 Sept 2026');

    // The chevron is the mark; the day's name and value stay its spoken label.
    expect(day.querySelector('[aria-hidden="true"]')).not.toBeNull();
    fireEvent.click(day);
    expect(screen.getByTestId('sheet-plane')).toBeTruthy();
    expect(day.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps its pickers shut until a reading is pressed', () => {
    open(newDraft());

    // The sheet opens as a form, not as three wheels: the readings are the whole of it until
    // one of them is asked to change.
    expect(screen.queryByRole('button', { name: /^Start time hour/ })).toBeNull();
    expect(reading('Start time', '15:00').getAttribute('aria-expanded')).toBe('false');
  });

  /**
   * **A picker pops up over the form (#657), never inside it.** Inside its row it once made the
   * form ~290dp taller than the sheet, burying Ends, Location and Notes (the Android pass of
   * 2026-09-03); docked at the foot it read as more form. As a card it adds nothing to the form,
   * and while it is open it is the whole screen to a screen reader, as a modal dialog.
   */
  it('opens the picker as a pop-up over the form, which it hides until it closes', () => {
    open(newDraft());
    fireEvent.click(reading('Start time', '15:00'));

    const form = screen.getByTestId('sheet-content');
    const wheel = screen.getByRole('button', { name: 'Start time hour, 09' });
    expect(form.contains(wheel)).toBe(false);
    expect(screen.getByTestId('sheet-plane').contains(wheel)).toBe(true);
    expect(screen.getByTestId('sheet-root').getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('button', { name: 'End time, 15:30' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    // Every row is back, and none was pushed out of reach.
    expect(reading('End time', '15:30')).toBeTruthy();
    expect(screen.getByLabelText('Location')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Notes, / })).toBeTruthy();
  });

  /**
   * The form scrolls whether or not a picker is open. The lock that used to close it while a
   * wheel was open existed to arbitrate two scrollers stacked on one axis; the wheel is no
   * longer inside the form, so there is nothing left to arbitrate.
   */
  it('leaves the form scrollable while a picker is open', () => {
    open(newDraft());
    const form = () => screen.getByTestId('sheet-content');

    expect(getComputedStyle(form()).overflowY).not.toBe('hidden');
    fireEvent.click(reading('Start time', '15:00'));
    expect(getComputedStyle(form()).overflowY).not.toBe('hidden');
  });

  /**
   * Once the form has scrolled, the row that opened the picker can be off screen — so the plane
   * has to say for itself which of three readings it is about to change.
   */
  it('names what the open picker sets, because its own row may have scrolled away', () => {
    open(newDraft());

    // The plane's title is what the picker sets (`END TIME`), not the row's label (`ENDS`) —
    // the same name the reading and the wheel's own rows carry.
    fireEvent.click(reading('End time', '15:30'));
    expect(screen.getByText('End time')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(reading('Start time', '15:00'));
    expect(screen.getByText('Start time')).toBeTruthy();
    expect(screen.queryByText('End time')).toBeNull();
  });

  it('closes the picker from the plane itself, for anyone who does not go back to the row', () => {
    open(newDraft());

    fireEvent.click(reading('Start time', '15:00'));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.queryByRole('button', { name: /^Start time hour/ })).toBeNull();
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
  });

  /**
   * Android's system Back and the browser's Escape both arrive as the modal's `onRequestClose`.
   * With a picker open they have to leave the picker, not the sheet: a Back that discards a
   * half-typed event because the user was looking at a wheel is the worst outcome on this
   * screen, and Back is a gesture on a phone, not a deliberate press.
   */
  it('gives the first Back to the picker and the next one to the sheet', () => {
    const { onDismiss } = open(newDraft());

    fireEvent.click(reading('Start time', '15:00'));
    fireEvent.keyUp(document, { key: 'Escape' });
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.keyUp(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('shows no plane at all until a picker is opened', () => {
    open(newDraft());

    expect(screen.queryByTestId('sheet-plane')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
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
    // The other readings are behind the pop-up until it closes.
    expect(screen.queryByRole('button', { name: 'Day, Thu, 10 Sept 2026' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    expect(screen.queryByRole('button', { name: /^Start time hour/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Day month, Feb' })).toBeTruthy();
  });

  it('closes a wheel on a tap outside it, keeping what it was turned to (#657)', () => {
    const draft = newDraft();
    const { onChange, onDismiss } = open(draft);

    fireEvent.click(reading('Start time', '15:00'));
    fireEvent.click(screen.getByRole('button', { name: 'Start time minute, 07' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByTestId('sheet-plane')).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ startMs: draft.startMs + 7 * MINUTE }),
    );
    expect(onDismiss).not.toHaveBeenCalled();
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

/**
 * The device pass's proportions (#588, owner's choices through Impeccable): beside the 40dp blue
 * times, the day read at 14dp and the calendar at 13 in grey, and Cancel as a grey word.
 */
describe('proportions beside the times (#588)', () => {
  // The print's own style: jsdom's computed font size is 14px whatever is set (see
  // components.test.tsx).
  const print = (element: HTMLElement) =>
    (element.querySelector('[dir="auto"]') as HTMLElement).style;

  it('sets the day in the heavy cut, on the title leading', () => {
    open(newDraft());

    // Its 20dp is a stylesheet class, which jsdom doesn't report; the cut and the leading are
    // the variant's own, and were the body's Text-700 on 20 before.
    const style = print(screen.getByRole('button', { name: /^Day, / }));
    expect(style.fontFamily).toBe('Bricolage-Title-800');
    expect(style.lineHeight).toBe('26px');
  });

  it('sets the calendar at 15dp in key ink', () => {
    open(newDraft(), { calendarName: 'Personal' });

    const style = print(screen.getByLabelText('Calendar, Personal'));
    expect(style.fontSize).toBe('15px');
    expect(style.color).toBe(rgb(day.text));
  });

  it('draws Cancel as an outlined button', () => {
    open(newDraft());

    const style = getComputedStyle(screen.getByRole('button', { name: 'Cancel' }));
    expect(style.borderTopWidth).toBe('1.5px');
    expect(style.borderTopColor).toBe(rgb(day.outline));
  });
});

/**
 * Reading the Title as a sentence (FR-12).
 *
 * The parse itself is `packages/core`'s and covered there; the interval maths is
 * `event-draft.test.ts`'s. What is this sheet's own is *when* the parse runs — on commit, once
 * per sentence, never per keystroke — because that is the part a user can feel go wrong.
 */
describe('typing an event as a sentence', () => {
  /** Thursday 10 September 2026, 09:00 in Zagreb. The parse resolves "tomorrow" against it. */
  const NOW = () => SEP_10 + 9 * 60 * MINUTE;

  /**
   * The sheet holding a draft whose title has already been typed.
   *
   * Typed rather than set is not available here: the editor is controlled, so a `change` event
   * reports the keystroke to the caller and nothing comes back. The draft *is* what was typed,
   * which is the state the field is in the moment before it is committed.
   */
  function titled(text: string, base = newDraft()) {
    const props = open({ ...base, title: text }, { now: NOW });
    return { ...props, title: screen.getByLabelText('Title') };
  }

  it('does not parse while the sentence is still being typed', () => {
    const { onChange } = titled('standup tomorrow 3p');
    onChange.mockClear();

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'standup tomorrow 3pm' } });

    // One call, and it is the keystroke's own: the title changed and nothing else did.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0]).toMatchObject({
      title: 'standup tomorrow 3pm',
      startMs: newDraft().startMs,
    });
  });

  it('fills the day, the time and the title when the field is committed', () => {
    const { onChange, title } = titled('standup tomorrow 3pm');
    onChange.mockClear();

    fireEvent.blur(title);

    const applied = onChange.mock.calls[0]![0] as EventDraft;
    expect(applied.title).toBe('standup');
    // 11 September, 15:00 Zagreb — the day after the draft's own, at the time that was said.
    expect(applied.startMs).toBe(SEP_10 + 24 * 60 * MINUTE + 15 * 60 * MINUTE);
    expect((applied.endMs - applied.startMs) / MINUTE).toBe(30);
  });

  it('takes the duration and the place when they were said', () => {
    const { onChange, title } = titled('review tomorrow 14:00 for 45m at Room 3');
    onChange.mockClear();

    fireEvent.blur(title);

    const applied = onChange.mock.calls[0]![0] as EventDraft;
    expect(applied.title).toBe('review');
    expect(applied.location).toBe('Room 3');
    expect((applied.endMs - applied.startMs) / MINUTE).toBe(45);
  });

  it('changes nothing when the sentence had no day and time in it', () => {
    const { onChange, title } = titled('lunch at Franck');
    onChange.mockClear();

    fireEvent.blur(title);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('reads a sentence once, however many times the field is committed', () => {
    // A second commit of the same sentence must not apply it again on top of the first.
    // (A sentence with two days and times, which once reduced to a readable one, is now left
    // unread altogether, #725.)
    const { onChange, title } = titled('standup tomorrow 3pm');
    onChange.mockClear();

    fireEvent.blur(title);
    fireEvent.blur(title);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect((onChange.mock.calls[0]![0] as EventDraft).title).toBe('standup');
  });

  it("reads a time without am/pm on a 24-hour locale's clock, and not on a 12-hour one", () => {
    const gb = titled('review friday 9:30');
    gb.onChange.mockClear();
    fireEvent.blur(gb.title);
    // Friday 11 September, 09:30 Zagreb.
    expect((gb.onChange.mock.calls[0]![0] as EventDraft).startMs).toBe(
      SEP_10 + 24 * 60 * MINUTE + 9.5 * 60 * MINUTE,
    );
    cleanup();

    const us = open({ ...newDraft(), title: 'review friday 9:30' }, { now: NOW, locale: 'en-US' });
    us.onChange.mockClear();
    fireEvent.blur(screen.getByLabelText('Title'));
    expect(us.onChange).not.toHaveBeenCalled();
  });

  it("reads a numeric date in the locale's order", () => {
    const us = open({ ...newDraft(), title: 'pay rent 3/2 9am' }, { now: NOW, locale: 'en-US' });
    us.onChange.mockClear();
    fireEvent.blur(screen.getByLabelText('Title'));
    // 2 March 2027, 09:00 Zagreb (CET).
    expect((us.onChange.mock.calls[0]![0] as EventDraft).startMs).toBe(Date.UTC(2027, 2, 2, 8));
    cleanup();

    const gb = titled('pay rent 3/2 9am');
    gb.onChange.mockClear();
    fireEvent.blur(gb.title);
    // 3 February 2027.
    expect((gb.onChange.mock.calls[0]![0] as EventDraft).startMs).toBe(Date.UTC(2027, 1, 3, 8));
  });

  it('counts "next friday" in the week the calendar starts on', () => {
    /** Sunday 13 September 2026, 09:00 Zagreb. */
    const sunday = () => SEP_10 + 3 * 24 * 60 * MINUTE + 9 * 60 * MINUTE;
    const commit = (weekStartsOn: 0 | 1) => {
      const { onChange } = open(
        { ...newDraft(), title: 'retro next friday 3pm' },
        { now: sunday, weekStartsOn },
      );
      onChange.mockClear();
      fireEvent.blur(screen.getByLabelText('Title'));
      const startMs = (onChange.mock.calls[0]![0] as EventDraft).startMs;
      cleanup();
      return startMs;
    };

    // A Monday week has the Sunday at its end, so next week's Friday is the 18th; a Sunday
    // week has just begun, so it is the 25th.
    expect(commit(1)).toBe(SEP_10 + 8 * 24 * 60 * MINUTE + 15 * 60 * MINUTE);
    expect(commit(0)).toBe(SEP_10 + 15 * 24 * 60 * MINUTE + 15 * 60 * MINUTE);
  });

  it('turns all-day off rather than hiding the time it was just given', () => {
    const allDay = { ...newDraft(), allDay: true };
    const { onChange, title } = titled('standup tomorrow 3pm', allDay);
    onChange.mockClear();

    fireEvent.blur(title);

    expect((onChange.mock.calls[0]![0] as EventDraft).allDay).toBe(false);
  });
});

/**
 * Choices pop up (#657).
 *
 * Repeat, Alerts, Tags, Calendar and Colour once docked at the sheet's foot, then opened in place
 * under their rows (#350). Now each pops up as a card over the form, the way a wheel does: one
 * value set, then straight back. Invitees stays in place, a small form rather than one value.
 */
describe('choices pop up (#657)', () => {
  const form = () => screen.getByTestId('sheet-content');

  it('opens a choice list on the pop-up, named, and not in the form', () => {
    open(newDraft());
    fireEvent.click(reading('Repeat', 'Never'));

    const never = screen.getByRole('radio', { name: 'Repeat, Never' });
    expect(form().contains(never)).toBe(false);
    expect(screen.getByTestId('sheet-plane').contains(never)).toBe(true);
    expect(screen.getByTestId('sheet-plane').textContent).toContain('Repeat');
  });

  it('keeps one open at a time, and closes it with Done', () => {
    open(newDraft());

    fireEvent.click(reading('Alerts', 'None'));
    expect(screen.getByRole('checkbox', { name: 'Alerts, None' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Repeat, Never' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('checkbox', { name: 'Alerts, None' })).toBeNull();
    fireEvent.click(reading('Repeat', 'Never'));
    expect(screen.getByRole('radio', { name: 'Repeat, Never' })).toBeTruthy();
  });

  it('closes a single choice once it is made', () => {
    const { onChange } = open(newDraft());

    fireEvent.click(reading('Repeat', 'Never'));
    fireEvent.click(screen.getByRole('radio', { name: 'Repeat, Daily' }));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rrule: 'FREQ=DAILY' }));
    expect(screen.queryByTestId('sheet-plane')).toBeNull();
  });

  it('stays open while several are ticked', () => {
    open(newDraft());

    fireEvent.click(reading('Alerts', 'None'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 10 minutes before' }));

    expect(screen.getByRole('checkbox', { name: 'Alerts, 10 minutes before' })).toBeTruthy();
  });

  it('keeps Invitees in the form, under its row', () => {
    open(newDraft(), { canInvite: true });
    fireEvent.click(reading('Invitees', 'None'));

    expect(screen.queryByTestId('sheet-plane')).toBeNull();
    expect(form().contains(screen.getByLabelText('Invite by email'))).toBe(true);
  });
});

/**
 * What the sheet does not carry from one event to the next.
 *
 * Found on the device pass of 2026-09-09: the editor returns `null` for a `null` draft but stays
 * mounted, so the open picker survived closing the sheet and survived switching to a different
 * event — the next edit opened with a wheel already docked over a row nobody had asked about.
 */
describe('what the sheet forgets between events', () => {
  const plane = () => screen.queryByTestId('sheet-plane');

  it('opens with no picker docked', () => {
    open(newDraft());

    expect(plane()).toBeNull();
  });

  it('closes the picker when the sheet is closed', () => {
    const { rerender } = openFor(existingDraft());
    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    expect(plane()).toBeTruthy();

    // `null` is the sheet closing. The component stays mounted through it, which is the whole
    // reason this can go wrong.
    rerender(null as unknown as EventDraft);
    rerender(existingDraft());

    expect(plane()).toBeNull();
  });

  it('closes the picker when a different event is edited', () => {
    const { rerender } = openFor(existingDraft());
    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));
    expect(plane()).toBeTruthy();

    rerender({ ...existingDraft(), id: 'seed-2', title: 'Another thing' });

    expect(plane()).toBeNull();
  });

  it('keeps the picker open while its own wheel is being used', () => {
    // Every spin hands back a new draft for the same event. Resetting on that would close the
    // picker under the finger using it.
    const { rerender } = openFor(existingDraft());
    fireEvent.click(reading('Day', 'Thu, 10 Sept 2026'));

    rerender({ ...existingDraft(), startMs: existingDraft().startMs + 24 * 60 * MINUTE });

    expect(plane()).toBeTruthy();
  });

  it('reads a sentence again in the next new event, after a cancelled one (#552)', () => {
    const sentence = { ...newDraft(), title: 'Team sync friday 14:00 for 1h' };
    const { rerender, onChange } = openFor(sentence, { now: () => SEP_10 + 9 * 60 * MINUTE });
    fireEvent.blur(screen.getByLabelText('Title'));
    expect(onChange).toHaveBeenCalledTimes(1);

    // Cancelled: the sheet closes, and the next new event is given the same sentence.
    rerender(null as unknown as EventDraft);
    rerender(sentence);
    onChange.mockClear();
    fireEvent.blur(screen.getByLabelText('Title'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect((onChange.mock.calls[0]![0] as EventDraft).title).toBe('Team sync');
  });
});

/**
 * Taking back a sentence (FR-12, NFR-9's other half).
 *
 * A parse rewrites Title, Day, Starts, Ends and Location in one movement, and until this existed
 * the only way back was to set all five again by hand. The strip is the `Notice` the NFR-9 write
 * failure uses — one component, two configurations — so what is tested here is the *offer*: when
 * it stands, what it restores, and when it retires.
 */
describe('taking back a sentence', () => {
  const NOW = () => SEP_10 + 9 * 60 * MINUTE;

  /** The sheet kept mounted, so the parsed draft can be handed back the way a caller would. */
  function parsed(text: string, base = newDraft()) {
    const props = openFor({ ...base, title: text }, { now: NOW });
    fireEvent.blur(screen.getByLabelText('Title'));
    const applied = props.onChange.mock.calls[0]?.[0] as EventDraft | undefined;
    if (applied !== undefined) props.rerender(applied);
    return { ...props, applied };
  }

  const undo = () => screen.queryByRole('button', { name: 'Undo' });

  it('offers nothing until a sentence has actually been read', () => {
    openFor(newDraft(), { now: NOW });

    expect(undo()).toBeNull();
  });

  it('offers to take it back once the sentence has rewritten the rows', () => {
    parsed('standup tomorrow 3pm');

    expect(undo()).toBeTruthy();
    expect(screen.getByText('Title read as a sentence.')).toBeTruthy();
  });

  it('offers nothing when the sentence had no day and time in it', () => {
    // A partial parse changes nothing, so there is nothing to take back — and a strip offering
    // to undo an edit that never happened is worse than no strip.
    parsed('lunch at Franck');

    expect(undo()).toBeNull();
  });

  it('puts back every row the sentence overwrote, not only the title', () => {
    const before = { ...newDraft(), title: 'review tomorrow 14:00 for 45m at Room 3' };
    const { onChange } = parsed(before.title);
    onChange.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    const restored = onChange.mock.calls[0]![0] as EventDraft;
    expect(restored.title).toBe(before.title);
    expect(restored.startMs).toBe(before.startMs);
    expect(restored.endMs).toBe(before.endMs);
    expect(restored.location).toBe(before.location);
  });

  it('retires the offer once the draft has moved on', () => {
    // The strip lasts exactly as long as the parse is the last thing that happened. Any other
    // edit retires it, because undoing then would silently discard that edit too.
    const { rerender, applied } = parsed('standup tomorrow 3pm');

    rerender({ ...(applied as EventDraft), notes: 'bring the laptop' });

    expect(undo()).toBeNull();
  });

  it('stops offering once it has been taken back', () => {
    const { rerender, onChange } = parsed('standup tomorrow 3pm');

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    rerender(onChange.mock.calls.at(-1)![0] as EventDraft);

    expect(undo()).toBeNull();
  });

  it('does not read the restored sentence again on the next commit', () => {
    // Undo means the parse was not wanted. Re-reading the title it put back would simply do it
    // again on the next blur, which is the one thing the user has just said no to.
    const { rerender, onChange } = parsed('standup tomorrow 3pm');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    rerender(onChange.mock.calls.at(-1)![0] as EventDraft);
    onChange.mockClear();

    fireEvent.blur(screen.getByLabelText('Title'));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('alerts (FR-6)', () => {
  it('closes the timing group with a row that reads None until one is asked for', () => {
    open(newDraft());

    expect(reading('Alerts', 'None')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('opens its list on a pop-up that names it (#657)', () => {
    open(newDraft());

    fireEvent.click(reading('Alerts', 'None'));
    // Its row is behind the card, so the card says what it sets.
    expect(screen.getByTestId('sheet-plane').textContent).toContain('Alerts');
    expect(screen.getByRole('checkbox', { name: 'Alerts, 10 minutes before' })).toBeTruthy();
  });

  it('reports the alert pressed without holding it, like every other row', () => {
    const { onChange } = open(newDraft());

    fireEvent.click(reading('Alerts', 'None'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 30 minutes before' }));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ alerts: [30] }));
  });

  it('collapses more than one for the eye and names them all for the ear', () => {
    open({ ...newDraft(), alerts: [10, 1440] });

    // The row is one line at 390dp; the accessible name is not a line at all.
    expect(screen.getByText('10 minutes before +1')).toBeTruthy();
    expect(reading('Alerts', '10 minutes before, 1 day before')).toBeTruthy();
  });

  it('offers an all-day event days at a stated hour, not minutes before midnight', () => {
    open({ ...newDraft(), allDay: true }, { workingStartHour: 7 });

    fireEvent.click(reading('Alerts', 'None'));
    expect(screen.getByRole('checkbox', { name: 'Alerts, On the day, 07:00' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Alerts, 10 minutes before' })).toBeNull();
  });

  it('stays open across the all-day switch, unlike the two clock rows', () => {
    // Day and Alerts exist on both kinds of event, so neither is closed by the switch. Starts
    // and Ends are not on the sheet at all once it is thrown, so they have to be.
    const draft = { ...newDraft(), alerts: [30] };
    const { rerender } = openFor(draft);

    fireEvent.click(reading('Alerts', '30 minutes before'));
    rerender({ ...draft, allDay: true, alerts: [-540] });

    expect(screen.getByRole('checkbox', { name: 'Alerts, On the day, 09:00' })).toBeTruthy();
  });

  it('moves the alerts onto offsets an all-day event can have, rather than dropping them', () => {
    // 30 minutes before local midnight is 23:30 the night before, which is nothing anyone
    // chose. The nearest thing an all-day event can mean is "on the day".
    const { onChange } = open({ ...newDraft(), alerts: [30] });

    fireEvent.click(screen.getByRole('switch', { name: 'All-day' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ allDay: true, alerts: [-540] }),
    );
  });
});

/**
 * An alert that arrives as an alarm (#49).
 *
 * The flag is the event's and applies to all of its alerts, so it is set where the alerts are —
 * on the docked plane, below the list rather than inside it. What these pin is the composition:
 * that it is not a ninth offset, that it is not on the form, and that the row the plane belongs
 * to reads it back once the plane has closed.
 */
describe('an alarm rather than a notification (#49)', () => {
  describe('on a platform that cannot deliver one', () => {
    it('does not offer the switch', () => {
      // The owner's call (2026-09-10): a platform that cannot sound an alarm should not draw the
      // control. Offering it and explaining the gap in Settings was the previous answer, and the
      // worse one — it asked the reader to learn a limitation somewhere other than where they
      // met it.
      open(newDraft(), { canAlarm: false });
      fireEvent.click(reading('Alerts', 'None'));

      expect(screen.queryByRole('switch', { name: 'Alarm' })).toBeNull();
    });

    it('keeps an alarm that was set on a platform that can', () => {
      // **The line this whole prop turns on.** An event created on Android and opened on an
      // iPhone must not lose its alarm just because the sheet has nowhere to show it. Editing
      // anything else has to leave the flag exactly where it was.
      const { onChange } = open({ ...newDraft(), alerts: [10], alarm: true }, { canAlarm: false });
      // The reading does not name the alarm here — that is the test below — so open by offset.
      fireEvent.click(reading('Alerts', '10 minutes before'));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 30 minutes before' }));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ alarm: true }));
    });

    it('does not name an alarm the reader cannot see', () => {
      // The flag survives, but the reading stops announcing it: a row that says `Alarm, …` on a
      // sheet with no alarm control describes a property the reader can neither find nor change.
      open({ ...newDraft(), alerts: [10], alarm: true }, { canAlarm: false });

      expect(reading('Alerts', '10 minutes before')).toBeTruthy();
      expect(screen.queryByText(/Alarm, 10 minutes before/)).toBeNull();
    });
  });

  it('is on the alerts plane and nowhere else on the sheet', () => {
    // Not a row of the form: an alarm with no alerts is nothing, so the control belongs with
    // the thing that gives it something to do rather than beside Location and Notes.
    open(newDraft());
    expect(screen.queryByRole('switch', { name: 'Alarm' })).toBeNull();

    fireEvent.click(reading('Alerts', 'None'));

    expect(screen.getByRole('switch', { name: 'Alarm' })).toBeTruthy();
  });

  it('is a switch, not a ninth row of the list it sits under', () => {
    // The offsets compose — two of them is two alerts. The alarm composes with nothing, so
    // dressing it as a peer of theirs would claim it were one.
    open(newDraft());
    fireEvent.click(reading('Alerts', 'None'));

    expect(screen.queryByRole('checkbox', { name: 'Alerts, Alarm' })).toBeNull();
  });

  it('reports the flag without holding it, like every other control here', () => {
    const { onChange } = open({ ...newDraft(), alerts: [10], alarm: true });

    fireEvent.click(reading('Alerts', 'Alarm, 10 minutes before'));
    fireEvent.click(screen.getByRole('switch', { name: 'Alarm' }));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ alarm: false }));
  });

  it('is off on a new event, and there is no setting that changes that', () => {
    const { onChange } = open(newDraft());
    fireEvent.click(reading('Alerts', 'None'));

    fireEvent.click(screen.getByRole('switch', { name: 'Alarm' }));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ alarm: true }));
  });

  it('is read back by the row once the plane has closed', () => {
    open({ ...newDraft(), alerts: [10, 1440], alarm: true });

    expect(screen.getByText('Alarm, 10 minutes before +1')).toBeTruthy();
    expect(reading('Alerts', 'Alarm, 10 minutes before, 1 day before')).toBeTruthy();
  });

  it('is not read back when there are no alerts for it to sound', () => {
    open({ ...newDraft(), alarm: true });

    expect(reading('Alerts', 'None')).toBeTruthy();
  });

  it('survives the all-day switch, because it is about neither clock', () => {
    const { onChange } = open({ ...newDraft(), alerts: [30], alarm: true });

    fireEvent.click(screen.getByRole('switch', { name: 'All-day' }));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ alarm: true }));
  });

  it('does not outlive the event it was set on', () => {
    // The plane is sheet-local state and was already keyed on the event (device pass,
    // 2026-09-09). The alarm is not: it is the draft's, so it arrives and leaves with it.
    const first = { ...newDraft(), alerts: [10], alarm: true };
    const { rerender } = openFor(first);

    rerender({ ...existingDraft(), alerts: [10], alarm: false });

    expect(reading('Alerts', '10 minutes before')).toBeTruthy();
    expect(screen.queryByText('Alarm, 10 minutes before')).toBeNull();
  });
});

describe('being told, and the permission the phone holds (#97)', () => {
  const SENTENCE = "This phone won't deliver alerts for Kairos. The ones you set here are kept.";

  it('draws the controls whatever the phone says, because denying degrades delivery', () => {
    // The finding: with notifications denied the alarm setting could not be reached at all, so
    // somebody who denied, set nothing, and granted it later ended with no alarm and no way to
    // have known.
    open(newDraft(), { notifying: 'denied' });

    fireEvent.click(reading('Alerts', 'None'));
    expect(screen.getByRole('checkbox', { name: 'Alerts, 10 minutes before' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Alarm' })).toBeTruthy();
  });

  it('asks the phone the moment the event starts asking to be told', () => {
    const onAskedToBeTold = vi.fn();
    open(newDraft(), { notifying: 'undetermined', onAskedToBeTold });

    fireEvent.click(reading('Alerts', 'None'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 30 minutes before' }));

    expect(onAskedToBeTold).toHaveBeenCalledTimes(1);
  });

  it('asks on the alarm too, which is the same event asking to be told', () => {
    const onAskedToBeTold = vi.fn();
    open(newDraft(), { notifying: 'undetermined', onAskedToBeTold });

    fireEvent.click(reading('Alerts', 'None'));
    fireEvent.click(screen.getByRole('switch', { name: 'Alarm' }));

    expect(onAskedToBeTold).toHaveBeenCalledTimes(1);
  });

  it('does not ask again for a second alert, which is not a second question', () => {
    const onAskedToBeTold = vi.fn();
    open({ ...newDraft(), alerts: [10] }, { notifying: 'undetermined', onAskedToBeTold });

    fireEvent.click(reading('Alerts', '10 minutes before'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 30 minutes before' }));

    expect(onAskedToBeTold).not.toHaveBeenCalled();
  });

  it('asks on Save for an event that opened with its alerts, if the phone never was (#824)', () => {
    // The finding: a new event opens with the default alerts already set, so no change crosses
    // from none to one, the phone was never asked, and the alert never arrived.
    const onAskedToBeTold = vi.fn();
    const props = open(
      { ...newDraft(), alerts: [0] },
      { notifying: 'undetermined', onAskedToBeTold },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onAskedToBeTold).toHaveBeenCalledTimes(1);
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  it('does not ask on Save once the phone has answered, or for an event with nothing to tell', () => {
    const onAskedToBeTold = vi.fn();
    open({ ...newDraft(), alerts: [0] }, { notifying: 'granted', onAskedToBeTold });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    cleanup();
    open({ ...newDraft(), alerts: [0] }, { notifying: 'denied', onAskedToBeTold });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    cleanup();
    open(newDraft(), { notifying: 'undetermined', onAskedToBeTold });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onAskedToBeTold).not.toHaveBeenCalled();
  });

  it('says so where the phone will not be asked again, and offers the one way out', () => {
    const onOpenNotificationSettings = vi.fn();
    open({ ...newDraft(), alerts: [10] }, { notifying: 'denied', onOpenNotificationSettings });

    expect(screen.getByText(SENTENCE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(onOpenNotificationSettings).toHaveBeenCalledTimes(1);
  });

  it('says nothing while the event is asking for nothing', () => {
    // A draft with no alerts on a phone with notifications off is not a problem, and a sheet
    // that said so every time it opened is a sheet nobody reads the strip of.
    open(newDraft(), { notifying: 'denied' });

    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it('says nothing while the prompt is still to come', () => {
    open({ ...newDraft(), alerts: [10] }, { notifying: 'undetermined' });

    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it('says nothing on a target that has no notifications to permit', () => {
    // The web one. Settings already says alerts are kept with the event and delivered on the
    // phone, and that is a fact about the target rather than about this event.
    open({ ...newDraft(), alerts: [10] }, { notifying: 'unsupported' });

    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it('lets the undo have the slot first, because it is the one with a deadline', () => {
    // The parse has to be handed back the way a caller would, or the sheet is still showing the
    // draft it was given and the offer has already retired itself.
    const props = openFor(
      { ...newDraft(), alerts: [10], title: 'standup tomorrow 3pm' },
      { notifying: 'denied', now: () => SEP_10 + 9 * 60 * MINUTE },
    );
    expect(screen.getByText(SENTENCE)).toBeTruthy();

    fireEvent.blur(screen.getByLabelText('Title'));
    props.rerender(props.onChange.mock.calls[0]![0] as EventDraft);

    expect(screen.getByText('Title read as a sentence.')).toBeTruthy();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });
});

describe('repeating (FR-5)', () => {
  /** Rows of the repeat plane, by what they read. */
  function choice(name: string): HTMLElement {
    return screen.getByRole('radio', { name: 'Repeat, ' + name });
  }

  it('sits between the end and the alerts, reading Never for a new event', () => {
    open(newDraft());

    const names = screen
      .getAllByRole('button')
      .map((node) => node.getAttribute('aria-label') ?? '');
    const ends = names.findIndex((name) => name.startsWith('End time, '));
    const repeat = names.indexOf('Repeat, Never');
    const alerts = names.findIndex((name) => name.startsWith('Alerts, '));
    expect(repeat).toBeGreaterThan(ends);
    expect(repeat).toBeLessThan(alerts);
  });

  it('opens in place, offering the five choices said against the event’s own day', () => {
    open(newDraft());

    fireEvent.click(reading('Repeat', 'Never'));

    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(choice('Never').getAttribute('aria-checked')).toBe('true');
    // 10 September 2026 is a Thursday.
    expect(choice('Daily')).toBeTruthy();
    expect(choice('Weekly on Thursday')).toBeTruthy();
    expect(choice('Monthly on day 10')).toBeTruthy();
    expect(choice('Yearly on 10 September')).toBeTruthy();
  });

  it('offers Yearly, and reads a yearly event back by it (#350)', () => {
    const { onChange } = open(newDraft());

    fireEvent.click(reading('Repeat', 'Never'));
    fireEvent.click(choice('Yearly on 10 September'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rrule: 'FREQ=YEARLY' }));
    cleanup();

    open({ ...newDraft(), rrule: 'FREQ=YEARLY' });
    expect(reading('Repeat', 'Yearly on 10 September')).toBeTruthy();
  });

  it('reports the rule of the choice pressed without holding it', () => {
    const { onChange } = open(newDraft());

    fireEvent.click(reading('Repeat', 'Never'));
    fireEvent.click(choice('Weekly on Thursday'));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rrule: 'FREQ=WEEKLY' }));
  });

  it('reads a repeating event back by its choice', () => {
    open({ ...newDraft(), rrule: 'FREQ=MONTHLY' });

    expect(reading('Repeat', 'Monthly on day 10')).toBeTruthy();
  });

  describe('a rule the four choices cannot say', () => {
    const custom = () => ({ ...existingDraft(), rrule: 'FREQ=WEEKLY;BYDAY=MO,WE' });

    it('reads Custom, and is shown held on the plane with a word on what happens to it', () => {
      open(custom());

      fireEvent.click(reading('Repeat', 'Custom'));

      expect(choice('Custom').getAttribute('aria-checked')).toBe('true');
      expect(choice('Never').getAttribute('aria-checked')).toBe('false');
      expect(screen.getByText(/kept as it is/i)).toBeTruthy();
    });

    it('is replaced only when another choice is pressed', () => {
      const { onChange } = open(custom());

      fireEvent.click(reading('Repeat', 'Custom'));
      fireEvent.click(choice('Custom'));
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.click(choice('Daily'));
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rrule: 'FREQ=DAILY' }));
    });
  });

  describe('editing a series', () => {
    it('is titled as a repeating event, and only when it is one', () => {
      open({ ...existingDraft(), rrule: 'FREQ=WEEKLY' }, { onDelete: vi.fn() });
      expect(screen.getByText('Edit repeating event')).toBeTruthy();
      cleanup();

      open({ ...newDraft(), rrule: 'FREQ=WEEKLY' });
      expect(screen.getByText('New event')).toBeTruthy();
      cleanup();

      open(existingDraft());
      expect(screen.getByText('Edit event')).toBeTruthy();
    });
  });

  /** Which occurrences a save or a delete applies to (#116), asked on the docked plane. */
  describe('choosing which occurrences', () => {
    const ALL = ['this', 'following', 'all'];
    const series = () => ({ ...existingDraft(), rrule: 'FREQ=WEEKLY' });

    it('asks on Save rather than saving, and saves to the one pressed', () => {
      const { onSave } = open(series(), { saveScopes: ALL });

      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByText('Save changes to')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Save changes to, This and following' }));
      expect(onSave).toHaveBeenCalledWith('following');
    });

    it('asks on Delete, offering only what it was given', () => {
      const onDelete = vi.fn();
      open(series(), { onDelete, deleteScopes: ['this', 'all'] });

      fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
      expect(onDelete).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: 'Delete, This and following' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Delete, This event' }));
      expect(onDelete).toHaveBeenCalledWith('this');
    });

    it('does nothing when the question is put away, and keeps the edit open', () => {
      // Not `Cancel`: the footer's Cancel throws the whole edit away, and the same word on the
      // plane doing something gentler would be two meanings on one screen.
      const { onSave, onDismiss } = open(series(), { saveScopes: ALL });

      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));

      expect(onSave).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();
      expect(screen.queryByText('Save changes to')).toBeNull();
    });

    it('saves nothing on a tap outside the question, and goes back to the edit (#657)', () => {
      const { onSave, onDismiss } = open(series(), { saveScopes: ALL });

      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));

      expect(onSave).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();
      expect(screen.queryByTestId('sheet-plane')).toBeNull();
      expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    });

    it('saves at once when there is only one answer', () => {
      const { onSave } = open(series(), { saveScopes: ['all'] });

      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      expect(onSave).toHaveBeenCalledWith('all');
    });
  });
});

/**
 * An event's own colour and its tags (FR-13, ADR-010).
 *
 * Both are rows that disclose the docked plane, like Repeat and Alerts: the colour a palette with
 * the calendar's colour as its zero, the tags a list of the ones this calendar already uses with
 * a field to add another.
 */
describe('its own colour and tags (FR-13)', () => {
  const GREEN = '#15803D';

  function swatch(name: string): HTMLElement {
    return screen.getByRole('radio', { name: 'Colour, ' + name });
  }

  function tag(name: string): HTMLElement {
    return screen.getByRole('checkbox', { name: 'Tags, ' + name });
  }

  it('reads the calendar’s colour, and no tags, on a new event', () => {
    open(newDraft());

    expect(reading('Colour', 'Calendar colour')).toBeTruthy();
    expect(reading('Tags', 'None')).toBeTruthy();
  });

  it('puts the colour on the calendar line’s dot, and the tags after the notes, closing the form', () => {
    open(newDraft());

    const names = screen
      .getAllByRole('button')
      .map((node) => node.getAttribute('aria-label') ?? '');
    const alerts = names.findIndex((name) => name.startsWith('Alerts, '));
    const colour = names.indexOf('Colour, Calendar colour');
    const tags = names.indexOf('Tags, None');
    expect(colour).toBeGreaterThan(-1);
    expect(colour).toBeLessThan(alerts);
    expect(tags).toBeGreaterThan(alerts);
  });

  it('makes the dot a 24px target on the web, where hitSlop does not reach (#735)', () => {
    open(newDraft());

    // The 16px dot and the padding round it; the margin takes the padding back, so it sits put.
    const target = getComputedStyle(reading('Colour', 'Calendar colour'));
    expect(16 + 2 * parseFloat(target.paddingTop)).toBeGreaterThanOrEqual(24);
    expect(16 + 2 * parseFloat(target.paddingLeft)).toBeGreaterThanOrEqual(24);
    expect(target.marginLeft).toBe(`-${target.paddingLeft}`);
  });

  it('discloses the palette, with the calendar’s colour chosen until another is', () => {
    open(newDraft());

    fireEvent.click(reading('Colour', 'Calendar colour'));

    // On a pop-up titled with what it sets, since the dot that opened it is behind (#657).
    expect(screen.getByTestId('sheet-plane').textContent).toContain('Colour');
    // The zero, then the ten.
    expect(screen.getAllByRole('radio')).toHaveLength(11);
    expect(swatch('Calendar colour').getAttribute('aria-checked')).toBe('true');
    expect(swatch('Green').getAttribute('aria-checked')).toBe('false');
  });

  it('draws the event in the colour pressed', () => {
    const { onChange } = open(newDraft());

    fireEvent.click(reading('Colour', 'Calendar colour'));
    fireEvent.click(swatch('Green'));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ ownColour: GREEN, colour: GREEN }),
    );
  });

  it('puts it back in its calendar’s colour, which the store alone could not know', () => {
    const { onChange } = open(
      { ...newDraft(), ownColour: GREEN, colour: GREEN },
      { calendarColour: '#3B82F6' },
    );

    fireEvent.click(reading('Colour', 'Green'));
    fireEvent.click(swatch('Calendar colour'));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ ownColour: null, colour: '#3B82F6' }),
    );
  });

  it('keeps a colour from elsewhere that the palette does not have, and says so', () => {
    open({ ...newDraft(), ownColour: '#123456', colour: '#123456' });

    fireEvent.click(reading('Colour', 'Custom'));

    expect(swatch('Current colour').getAttribute('aria-checked')).toBe('true');
  });

  it('offers the tags the calendar already uses, and ticks the ones this event has', () => {
    open({ ...newDraft(), tags: ['Exam'] }, { knownTags: ['Exam', 'Maths'] });

    fireEvent.click(reading('Tags', 'Exam'));

    expect(tag('Exam').getAttribute('aria-checked')).toBe('true');
    expect(tag('Maths').getAttribute('aria-checked')).toBe('false');
    expect(tag('None').getAttribute('aria-checked')).toBe('false');
  });

  it('adds and removes a tag with a press', () => {
    const { onChange } = open({ ...newDraft(), tags: ['Exam'] }, { knownTags: ['Exam', 'Maths'] });

    fireEvent.click(reading('Tags', 'Exam'));
    fireEvent.click(tag('Maths'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tags: ['Exam', 'Maths'] }));

    fireEvent.click(tag('Exam'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tags: [] }));
  });

  it('adds a new one from the field, tidied, and not a second spelling of one it has', () => {
    const { onChange } = open({ ...newDraft(), tags: ['Exam'] });

    fireEvent.click(reading('Tags', 'Exam'));
    const field = screen.getByLabelText('New tag');
    fireEvent.change(field, { target: { value: '  Paper 2 ' } });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ tags: ['Exam', 'Paper 2'] }),
    );

    onChange.mockClear();
    fireEvent.change(field, { target: { value: 'exam' } });
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ tags: ['Exam', 'exam'] }));
  });

  it('clears the field once a tag is added from it', () => {
    openFor({ ...newDraft() });

    fireEvent.click(reading('Tags', 'None'));
    const field = screen.getByLabelText('New tag') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'Exam' } });
    fireEvent.blur(field);

    expect(field.value).toBe('');
  });

  it('takes every tag off with None', () => {
    const { onChange } = open({ ...newDraft(), tags: ['Exam', 'Maths'] });

    fireEvent.click(reading('Tags', 'Exam, Maths'));
    fireEvent.click(tag('None'));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tags: [] }));
  });

  it('draws neither row where they cannot be kept, and leaves what the event has alone', () => {
    const { onChange, onSave } = open(
      { ...newDraft(), ownColour: GREEN, colour: GREEN, tags: ['Exam'] },
      { canColourAndTag: false },
    );

    expect(screen.queryByRole('button', { name: /^Colour, / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Tags, / })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(onSave).toHaveBeenCalled();
  });
});

/**
 * An event that overlaps another says so (FR-2, #165).
 *
 * The strip is the one place it is said: on the sheet where the times are being set, which is the
 * moment the reader can do something about it.
 */
describe('a clash with another event (FR-2)', () => {
  const standup = {
    title: 'Standup',
    startMs: SEP_10 + 15 * 60 * MINUTE,
    endMs: SEP_10 + 15.5 * 60 * MINUTE,
  };

  it('says nothing while the event overlaps nothing', () => {
    open(newDraft(), { clashes: [] });

    expect(screen.queryByText(/^Overlaps/)).toBeNull();
  });

  it('names what it overlaps, in the quiet configuration', () => {
    open(newDraft(), { clashes: [standup] });

    const strip = screen.getByText('Overlaps Standup, 15:00 – 15:30.');
    expect(strip).toBeTruthy();
    // A clash is not a failure: nothing went wrong, and nothing is lost.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('gives the ear every one of them where the eye gets a count', () => {
    const paper = {
      title: 'Paper 2',
      startMs: SEP_10 + 15 * 60 * MINUTE,
      endMs: SEP_10 + 16 * 60 * MINUTE,
    };
    open(newDraft(), { clashes: [standup, paper] });

    expect(screen.getByText('Overlaps Standup, 15:00 – 15:30, and 1 more.')).toBeTruthy();
    expect(
      screen.getByLabelText('Overlaps Standup, 15:00 – 15:30; Paper 2, 15:00 – 16:00.'),
    ).toBeTruthy();
  });

  it('has no action, because the way out is the rows above it', () => {
    open(newDraft(), { clashes: [standup] });

    // Every button on the sheet belongs to the form or the footer; the strip offers none.
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('gives the slot to the undo, which is the one with a deadline', () => {
    const { onChange, rerender } = openFor(
      { ...newDraft(), title: 'lunch tomorrow 1pm' },
      { clashes: [standup] },
    );

    fireEvent.blur(screen.getByLabelText('Title'));
    rerender(onChange.mock.calls[0]![0] as EventDraft);

    expect(screen.getByText('Title read as a sentence.')).toBeTruthy();
    expect(screen.queryByText(/^Overlaps/)).toBeNull();
  });
});

/**
 * Who the event invites (FR-8, #308): a row that discloses the docked plane, built like Tags — a
 * field above a checklist of this event's people and everyone else it has invited before.
 */
describe('who it invites (FR-8)', () => {
  const ANA = { email: 'ana@example.com', rsvp: 'accepted' as const };
  const BEN = { email: 'ben@example.com', rsvp: 'needs_action' as const };

  function person(email: string): HTMLElement {
    return screen.getByRole('checkbox', { name: new RegExp(`^Invitees, ${email}`) });
  }

  it('is not offered unless the calendar can send an invitation, and leaves the list alone', () => {
    const { onChange } = open({ ...newDraft(), invitees: [ANA] });

    expect(screen.queryByRole('button', { name: /^Invitees, / })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reads None on a new event, after the notes and before what the event is filed as', () => {
    open(newDraft(), { canInvite: true });

    const names = screen
      .getAllByRole('button')
      .map((node) => node.getAttribute('aria-label') ?? '');
    const invitees = names.indexOf('Invitees, None');
    expect(invitees).toBeGreaterThan(-1);
    expect(invitees).toBeLessThan(names.indexOf('Tags, None'));
    expect(invitees).toBeGreaterThan(names.indexOf('Notes, None'));
  });

  it('counts the people and who accepted on the row, and says each of them to the ear', () => {
    open({ ...newDraft(), invitees: [ANA, BEN] }, { canInvite: true });

    expect(screen.getByText('2 people · 1 accepted')).toBeTruthy();
    expect(
      reading('Invitees', 'ana@example.com, accepted; ben@example.com, awaiting'),
    ).toBeTruthy();
  });

  it('lists this event’s people with their replies, then the rest it could invite', () => {
    open(
      { ...newDraft(), invitees: [ANA, BEN] },
      { canInvite: true, knownInvitees: ['ana@example.com', 'cy@example.com'] },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Invitees, / }));

    expect(person('ana@example.com').getAttribute('aria-checked')).toBe('true');
    expect(person('ana@example.com').getAttribute('aria-label')).toBe(
      'Invitees, ana@example.com, accepted',
    );
    expect(screen.getByText('Awaiting')).toBeTruthy();
    expect(person('cy@example.com').getAttribute('aria-checked')).toBe('false');
    // No zero: taking everyone off in one press would uninvite a whole meeting.
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('invites an address typed into the field, awaiting a reply, and clears the field', () => {
    const { onChange } = open(newDraft(), { canInvite: true });

    fireEvent.click(reading('Invitees', 'None'));
    const field = screen.getByLabelText('Invite by email') as HTMLInputElement;
    fireEvent.change(field, { target: { value: ' Ben@Example.com ' } });
    fireEvent.blur(field);

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ invitees: [BEN] }));
    expect(field.value).toBe('');
  });

  it('refuses what is not an address, says why, and keeps it in the field to be corrected', () => {
    const { onChange } = open(newDraft(), { canInvite: true });

    fireEvent.click(reading('Invitees', 'None'));
    const field = screen.getByLabelText('Invite by email') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'ben@example' } });
    fireEvent.blur(field);

    expect(onChange).not.toHaveBeenCalled();
    expect(field.value).toBe('ben@example');
    expect(screen.getByText('“ben@example” isn’t a complete email address.')).toBeTruthy();

    fireEvent.change(field, { target: { value: 'ben@example.' } });
    expect(screen.queryByText('“ben@example” isn’t a complete email address.')).toBeNull();
  });

  it('takes someone off, and invites someone from before, with a press', () => {
    const { onChange } = open(
      { ...newDraft(), invitees: [ANA] },
      { canInvite: true, knownInvitees: ['cy@example.com'] },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Invitees, / }));
    fireEvent.click(person('cy@example.com'));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        invitees: [ANA, { email: 'cy@example.com', rsvp: 'needs_action' }],
      }),
    );

    fireEvent.click(person('ana@example.com'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ invitees: [] }));
  });
});
