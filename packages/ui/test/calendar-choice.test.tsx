// @vitest-environment jsdom
/**
 * Which calendar an event is in (#236, FR-2): the editor's Calendar row and the plane it opens.
 *
 * The row is the one in the third group that is not gated on `canColourAndTag` — a calendar is
 * always choosable, and `Colour`'s zero reads `Calendar colour`, so the two have to agree about
 * which calendar that is.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard, rgb } from './board';
import { CalendarChoiceList } from '../src/calendar/CalendarChoiceList';
import { EventEditor } from '../src/calendar/EventEditor';
import { draftAtSlot, draftFromEvent } from '../src/calendar/event-draft';
import type { EventDraft } from '../src/calendar/event-draft';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Local Zagreb midnight, 10 September 2026 (CEST) — `event-editor.test.tsx`'s own bench. */
const SEP_10 = Date.UTC(2026, 8, 9, 22);

const PERSONAL = { id: 'c1', name: 'Personal', colour: '#3B82F6' };
const WORK = { id: 'c2', name: 'Work', colour: '#15803D' };
const CALENDARS = [PERSONAL, WORK];

function open(draft: EventDraft | null, overrides: Record<string, unknown> = {}) {
  const props = {
    draft,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDismiss: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
    calendars: CALENDARS,
    ...overrides,
  };
  renderBoard(<EventEditor {...props} />);
  return props;
}

/** A reading is the control that discloses its own picker: `Calendar, Work`. */
function reading(name: string, value: string): HTMLElement {
  return screen.getByRole('button', { name: `${name}, ${value}` });
}

const newDraft = () => draftAtSlot(SEP_10, 15 * 60, '#3B82F6');
const draftIn = (calendarId: string | null) => ({ ...newDraft(), calendarId });

describe('the calendar choice list', () => {
  function list(value: string | null, onChange = vi.fn()) {
    renderBoard(
      <CalendarChoiceList
        label="Calendar"
        calendars={CALENDARS}
        value={value}
        onChange={onChange}
      />,
    );
    return onChange;
  }

  it('names every calendar, so the choice is never the mark alone', () => {
    list(null);

    expect(screen.getByRole('radio', { name: 'Calendar, Personal' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Calendar, Work' })).toBeTruthy();
  });

  it('tells the ear which one is chosen', () => {
    list('c2');

    expect(screen.getByRole('radio', { name: 'Calendar, Work' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(
      screen.getByRole('radio', { name: 'Calendar, Personal' }).getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('reports the calendar pressed', () => {
    const onChange = list(null);

    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Work' }));
    expect(onChange).toHaveBeenCalledWith('c2');
  });

  it('says nothing when the calendar already chosen is pressed again', () => {
    const onChange = list('c2');

    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Work' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('states a calendar’s colour as a mark and never as the row’s ground', () => {
    list('c2');

    // The chosen row is a loaded member, so its ground is `field` — not the calendar's hue, which
    // arrives from user data and cannot promise a contrast ratio behind a label.
    const row = screen.getByRole('radio', { name: 'Calendar, Work' });
    expect(row.style.backgroundColor).not.toBe(rgb(WORK.colour));
  });
});

describe('the editor’s Calendar row', () => {
  it('reads the calendar the event is in', () => {
    open(draftIn('c2'));
    expect(reading('Calendar', 'Work')).toBeTruthy();
  });

  it('reads Default before one is chosen, rather than naming a calendar it cannot know', () => {
    open(draftIn(null));
    expect(reading('Calendar', 'Default')).toBeTruthy();
  });

  it('puts the chosen calendar on the draft', () => {
    const props = open(draftIn(null));

    fireEvent.click(reading('Calendar', 'Default'));
    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Work' }));

    expect(props.onChange).toHaveBeenCalledWith(expect.objectContaining({ calendarId: 'c2' }));
  });

  it('opens one picker at a time, so the sheet stays a form', () => {
    open(draftIn('c1'));

    fireEvent.click(reading('Calendar', 'Personal'));
    expect(screen.getByRole('radio', { name: 'Calendar, Work' })).toBeTruthy();

    fireEvent.click(reading('Colour', 'Calendar colour'));
    expect(screen.queryByRole('radio', { name: 'Calendar, Work' })).toBeNull();
  });

  it('leaves the row out where there is nothing to choose between', () => {
    open(draftIn(null), { calendars: [] });
    expect(screen.queryByRole('button', { name: /^Calendar, / })).toBeNull();
  });

  it('keeps the calendar offered where this store cannot keep colour and tags', () => {
    open(draftIn(null), { canColourAndTag: false });

    expect(reading('Calendar', 'Default')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Colour, / })).toBeNull();
  });

  it('carries an existing event’s calendar into the draft it opens on', () => {
    const event = {
      id: 'e1',
      title: 'Standup',
      startMs: SEP_10 + 9 * 3_600_000,
      endMs: SEP_10 + 10 * 3_600_000,
      allDay: false,
      colour: '#3B82F6',
    };

    expect(draftFromEvent(event, '', '', [], false, null, null, [], 'c2').calendarId).toBe('c2');
  });

  it('opens a new event on no calendar, so the store’s default still decides', () => {
    expect(newDraft().calendarId).toBeNull();
  });
});
