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
import type { CalendarChoiceListProps } from '../src/calendar/CalendarChoiceList';
import { EventEditor } from '../src/calendar/EventEditor';
import { inkFor } from '../src/tokens';
import { draftAtSlot, draftFromEvent } from '../src/calendar/event-draft';
import type { EventDraft } from '../src/calendar/event-draft';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Local Zagreb midnight, 10 September 2026 (CEST) — `event-editor.test.tsx`'s own bench. */
const SEP_10 = Date.UTC(2026, 8, 9, 22);

const PERSONAL = { id: 'c1', name: 'Personal', colour: '#3B82F6' };
const WORK = { id: 'c2', name: 'Work', colour: '#15803D' };
const CALENDARS = [PERSONAL, WORK];

/** #250: the same name in two connected accounts — the case a colour mark cannot answer. */
const TWO_WORKS = [
  { id: 'c1', name: 'Work', colour: '#3B82F6', account: 'maya@gmail.com' },
  { id: 'c2', name: 'Work', colour: '#15803D', account: 'maya.work@company.com' },
  { id: 'c3', name: 'Birthdays', colour: '#B7791F', account: 'maya@gmail.com' },
];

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
  function list(
    value: string | null,
    onChange = vi.fn(),
    calendars: CalendarChoiceListProps['calendars'] = CALENDARS,
  ) {
    renderBoard(
      <CalendarChoiceList
        label="Calendar"
        calendars={calendars}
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

  // #250, found on a device: two calendars named `matijat2004@gmail.com` drew as two adjacent,
  // identical rows with two identical accessible names. The mark is a colour, not a name (NFR-6).
  it('says which account a repeated name belongs to, in words and to the ear', () => {
    list(null, vi.fn(), TWO_WORKS);

    expect(screen.getByRole('radio', { name: 'Calendar, Work, maya@gmail.com' })).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: 'Calendar, Work, maya.work@company.com' }),
    ).toBeTruthy();
    // Both readings are on screen, not only in the accessible name.
    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
    expect(screen.getByText('maya.work@company.com')).toBeTruthy();
  });

  it('leaves a calendar whose name is its own unqualified', () => {
    list(null, vi.fn(), TWO_WORKS);

    // `Birthdays` is in an account too, and says nothing about it: nine redundant lines to
    // disambiguate two is the noise this rule exists to avoid.
    expect(screen.getByRole('radio', { name: 'Calendar, Birthdays' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Birthdays, / })).toBeNull();
  });

  it('still reports the right calendar when two carry one name', () => {
    const onChange = list(null, vi.fn(), TWO_WORKS);

    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Work, maya.work@company.com' }));
    expect(onChange).toHaveBeenCalledWith('c2');
  });

  it('qualifies the chosen row too, rather than losing the reading under the wash', () => {
    list('c1', vi.fn(), TWO_WORKS);

    const row = screen.getByRole('radio', { name: 'Calendar, Work, maya@gmail.com' });
    expect(row.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('maya@gmail.com')).toBeTruthy();
  });

  it('says nothing about an account it was given none for', () => {
    list(null, vi.fn(), [
      { id: 'c1', name: 'Work', colour: '#3B82F6' },
      { id: 'c2', name: 'Work', colour: '#15803D' },
    ]);

    // Two rows, one name, nothing to tell them apart — the honest reading is the bare name rather
    // than an invented one. The caller is what knows where a calendar came from.
    expect(screen.getAllByRole('radio', { name: 'Calendar, Work' })).toHaveLength(2);
  });
});

describe('the editor’s Calendar row', () => {
  it('reads the calendar the event is in', () => {
    open(draftIn('c2'));
    expect(reading('Calendar', 'Work')).toBeTruthy();
  });

  // #248, found on a device: the row read the literal word `Default` and the picker highlighted
  // no row, so nothing on screen said where a new event would actually go. It went to `Book club`,
  // the alphabetically-first writable calendar — correct, and impossible to predict from the UI.
  it('names the calendar a new event will go to, rather than the word Default', () => {
    open(draftIn(null), { defaultCalendarId: 'c1' });
    expect(reading('Calendar', 'Personal')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Calendar, Default' })).toBeNull();
  });

  it('highlights that calendar in the picker, as it already does for an existing event', () => {
    open(draftIn(null), { defaultCalendarId: 'c1' });

    fireEvent.click(reading('Calendar', 'Personal'));
    expect(
      screen.getByRole('radio', { name: 'Calendar, Personal' }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('draws that calendar’s own mark on the row, not the one below it', () => {
    open(draftIn(null), { defaultCalendarId: 'c2' });
    expect(reading('Calendar', 'Work')).toBeTruthy();
  });

  it('reads Default only while the store has not said which calendar it would pick', () => {
    // `defaultCalendarId` is null for the second or two before the calendar rows replicate down.
    // Naming a calendar there would be guessing, and it would be wrong as often as not.
    open(draftIn(null));
    expect(reading('Calendar', 'Default')).toBeTruthy();
  });

  it('reads Default rather than a calendar that has gone from the list', () => {
    open(draftIn(null), { defaultCalendarId: 'gone' });
    expect(reading('Calendar', 'Default')).toBeTruthy();
  });

  // Found on the live pass (2026-09-27): an event in a subscribed feed read `Default`. A feed —
  // like any calendar the provider only lets us read — is not among the calendars the editor may
  // save into, so it could not find the event's own; the caller names it instead.
  it('names a calendar it may not save into, which the caller knows and it does not', () => {
    open(draftIn('feed'), { calendarName: 'UK bank holidays', calendarColour: '#15803D' });
    expect(reading('Calendar', 'UK bank holidays')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Calendar, Default' })).toBeNull();
  });

  it('lets an explicit choice override the default it opened on', () => {
    const props = open(draftIn(null), { defaultCalendarId: 'c1' });

    fireEvent.click(reading('Calendar', 'Personal'));
    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Work' }));

    expect(props.onChange).toHaveBeenCalledWith(expect.objectContaining({ calendarId: 'c2' }));
  });

  it('puts the chosen calendar on the draft', () => {
    const props = open(draftIn(null));

    fireEvent.click(reading('Calendar', 'Default'));
    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Work' }));

    expect(props.onChange).toHaveBeenCalledWith(expect.objectContaining({ calendarId: 'c2' }));
  });

  // Pressing the row the default already highlights leaves the draft alone rather than writing
  // the same id onto it: the store resolves `null` to that very calendar, so there is nothing to
  // record, and a draft that changed would be an edit the person did not make.
  it('says nothing when the row the default highlights is pressed', () => {
    const props = open(draftIn(null), { defaultCalendarId: 'c1' });

    fireEvent.click(reading('Calendar', 'Personal'));
    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Personal' }));

    expect(props.onChange).not.toHaveBeenCalled();
  });

  it('opens one picker at a time, so the sheet stays a form', () => {
    open(draftIn('c1'));

    fireEvent.click(reading('Calendar', 'Personal'));
    expect(screen.getByRole('radio', { name: 'Calendar, Work' })).toBeTruthy();
    // The Colour dot is behind the pop-up until it closes (#657).
    expect(screen.queryByRole('button', { name: 'Colour, Calendar colour' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(reading('Colour', 'Calendar colour'));
    expect(screen.queryByRole('radio', { name: 'Calendar, Work' })).toBeNull();
  });

  it('leaves the row out where there is nothing to choose between', () => {
    open(draftIn(null), { calendars: [] });
    expect(screen.queryByRole('button', { name: /^Calendar, / })).toBeNull();
  });

  it('keeps the calendar offered where this store cannot keep colour and tags', () => {
    open(draftIn(null), { canColourAndTag: false, defaultCalendarId: 'c1' });

    expect(reading('Calendar', 'Personal')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Colour, / })).toBeNull();
  });

  // #250 on the row itself. The reading is one line and truncates, so appending the account to
  // what is drawn would cut off the only part that distinguishes it. `spokenValue` is where it
  // goes — the ear gets the whole thing, and the picker beneath draws it in full.
  it('names the account to the ear when the calendar it reads shares its name', () => {
    open(draftIn('c2'), { calendars: TWO_WORKS });

    expect(reading('Calendar', 'Work, maya.work@company.com')).toBeTruthy();
    expect(screen.getByText('Work')).toBeTruthy();
  });

  it('leaves the reading alone when the calendar’s name is its own', () => {
    open(draftIn('c3'), { calendars: TWO_WORKS });
    expect(reading('Calendar', 'Birthdays')).toBeTruthy();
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

/**
 * #260: `Calendar colour` draws the colour of the calendar the event is in.
 *
 * It drew a constant — Blue, whatever the calendar — so neither calendar here is Blue, and the
 * draft opens in Blue the way a new one does, so a constant cannot pass for the right answer.
 */
describe('the editor’s Calendar colour', () => {
  const VIOLET = { id: 'c1', name: 'Reading', colour: '#8B5CF6' };
  const TEAL = { id: 'c2', name: 'Swimming', colour: '#0D9488' };
  const TWO_COLOURS = [VIOLET, TEAL];

  /** Every colour filled inside a control — its swatch, on the row or on the plane's zero. */
  function drawn(control: HTMLElement): string[] {
    return Array.from(
      control.querySelectorAll<HTMLElement>('div'),
      (it) => it.style.backgroundColor,
    );
  }

  // The row's dot prints the colour as its riso ink; the plane names the colour itself.
  const colourRow = () => reading('Colour', 'Calendar colour');
  const printed = (hex: string) => rgb(inkFor(hex, 'light'));
  const zero = () => screen.getByRole('radio', { name: 'Colour, Calendar colour' });

  it('draws the calendar an existing event is in, on the row and on the plane', () => {
    open(draftIn('c2'), { calendars: TWO_COLOURS });

    expect(drawn(colourRow())).toContain(printed(TEAL.colour));
    fireEvent.click(colourRow());
    expect(drawn(zero())).toContain(rgb(TEAL.colour));
    expect(drawn(zero())).not.toContain(rgb('#3B82F6'));
  });

  it('draws the calendar a new event will go to', () => {
    open(draftIn(null), { calendars: TWO_COLOURS, defaultCalendarId: 'c2' });

    expect(drawn(colourRow())).toContain(printed(TEAL.colour));
    fireEvent.click(colourRow());
    expect(drawn(zero())).toContain(rgb(TEAL.colour));
  });

  it('puts the event back in that calendar’s colour, not a constant', () => {
    const GREEN = '#15803D';
    const props = open(
      { ...draftIn('c2'), ownColour: GREEN, colour: GREEN },
      { calendars: TWO_COLOURS },
    );

    fireEvent.click(reading('Colour', 'Green'));
    fireEvent.click(zero());

    expect(props.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ ownColour: null, colour: TEAL.colour }),
    );
  });

  it('follows the calendar when another is chosen, while the event has no colour of its own', () => {
    const props = open(draftIn('c2'), { calendars: TWO_COLOURS });

    fireEvent.click(reading('Calendar', 'Swimming'));
    fireEvent.click(screen.getByRole('radio', { name: 'Calendar, Reading' }));
    cleanup();
    const moved = props.onChange.mock.calls[0]?.[0] as EventDraft;
    open(moved, { calendars: TWO_COLOURS });

    expect(drawn(colourRow())).toContain(printed(VIOLET.colour));
    fireEvent.click(colourRow());
    expect(drawn(zero())).toContain(rgb(VIOLET.colour));
  });

  it('falls back to the colour the draft opened in for a calendar it was not given', () => {
    open({ ...draftIn('elsewhere'), colour: '#DB2777' }, { calendars: TWO_COLOURS });

    expect(drawn(colourRow())).toContain(printed('#DB2777'));
  });
});
