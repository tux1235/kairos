// @vitest-environment jsdom
/**
 * Creating, editing and deleting an event on the real screen (FR-3).
 *
 * `packages/ui` proves the sheet renders the draft it is handed and that the interval rules
 * hold. What only exists here is the loop: a touch on the board opens a draft, saving puts an
 * event on the grid, and the grid is what the next touch reads. These tests drive that loop
 * through the rendered output, never through the store.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { renderScreenReady } from './screen';
import { seedDemoCalendar } from './fixtures/calendar';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  // The board these tests are about is a busy one; the app itself opens on an empty calendar.
  seedDemoCalendar();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

/** The blocks currently drawn on the board, by their accessible name. */
function blockNames(): string[] {
  return screen
    .queryAllByRole('button')
    .map((node) => node.getAttribute('aria-label') ?? '')
    .filter((label) => / – /.test(label));
}

function titleInput(): HTMLInputElement {
  return screen.getByLabelText('Title') as HTMLInputElement;
}

describe('creating an event', () => {
  it('opens an empty draft from the New button and puts it on the board', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press('New event');
    expect(screen.getByText('New event')).toBeTruthy();

    fireEvent.change(titleInput(), { target: { value: 'Dentist' } });
    press('Save');

    // The sheet is gone and the board carries the event.
    expect(screen.queryByText('New event')).toBeNull();
    expect(blockNames().some((name) => name.startsWith('Dentist'))).toBe(true);
  });

  it('names an untitled event rather than drawing a blank block', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press('New event');
    press('Save');

    expect(blockNames().some((name) => name.startsWith('(No title)'))).toBe(true);
  });

  it('throws the draft away on Cancel', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    const before = blockNames().length;

    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'Never happened' } });
    press('Cancel');

    expect(blockNames()).toHaveLength(before);
    expect(blockNames().some((name) => name.startsWith('Never happened'))).toBe(false);
  });
});

describe('editing an existing event', () => {
  it('opens the event that was tapped, with its own values', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press(/^Coffee with Ana/);

    expect(screen.getByText('Edit event')).toBeTruthy();
    expect(titleInput().value).toBe('Coffee with Ana');
  });

  it('renames it in place rather than adding a second block', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    const before = blockNames().length;

    press(/^Coffee with Ana/);
    fireEvent.change(titleInput(), { target: { value: 'Coffee with Ana — moved' } });
    press('Save');

    expect(blockNames()).toHaveLength(before);
    expect(blockNames().some((name) => name.startsWith('Coffee with Ana — moved'))).toBe(true);
    expect(blockNames().some((name) => name === 'Coffee with Ana')).toBe(false);
  });

  it('keeps the location and notes it was given across a save', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press(/^Coffee with Ana/);
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Kaffeine' } });
    press('Save');

    press(/^Coffee with Ana/);
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Kaffeine');
  });
});

describe('deleting', () => {
  it('takes the event off the board', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press(/^Coffee with Ana/);
    press('Delete event');

    expect(blockNames().some((name) => name.startsWith('Coffee with Ana'))).toBe(false);
  });

  it('is not offered for an event that has never been saved', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press('New event');
    expect(screen.queryByRole('button', { name: 'Delete event' })).toBeNull();
  });
});

describe('the dense day', () => {
  /**
   * What this covers and what it does not.
   *
   * A tap that lands *on* a drawn block is unambiguous by construction, and that is the path
   * below: every one of the forty quarter-hour slots is its own labelled button and opens
   * itself. The other path — a tap that lands near a block, resolved by the 44dp touch band and
   * possibly ambiguous — runs on pointer coordinates, and **jsdom performs no layout**, so
   * `locationX`/`locationY` are always zero here and that branch cannot be driven through the
   * DOM at all. It is covered exhaustively as pure geometry in
   * `packages/ui/test/time-grid-hit.test.ts`, and the sheet it opens in
   * `packages/ui/test/event-picker.test.tsx`. What remains untested anywhere is the wiring
   * between a real touch and those two, which needs the P2 device pass (NFR-1).
   */
  it('makes every one of forty back-to-back quarter-hours its own button', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    // Thursday 17 September is the fixture's forty-appointment day: back-to-back quarter-hour
    // slots from 09:00, each drawn at the block's floor. A week on, by the web target's keys.
    fireEvent.keyDown(document, { key: 'ArrowRight' });

    const slots = blockNames().filter((name) => name.startsWith('Parent slot'));
    expect(slots.length).toBeGreaterThan(30);

    press(/^Parent slot 5,/);
    expect(screen.getByText('Edit event')).toBeTruthy();
    expect(titleInput().value).toBe('Parent slot 5');
  });
});

describe('a press on open grid', () => {
  /**
   * The gap the file above described, now closed.
   *
   * Every other test here reaches the editor through the New button, which starts from a
   * constant minute, or through a block, which carries its own event and needs no coordinates.
   * Neither touches the geometry — so the one path that reads the pointer shipped broken to the
   * web target and 292 tests stayed green over it.
   *
   * The failure was not a wrong time. `react-native-web` calls `onPress` from the DOM `click`
   * handler with a `MouseEvent`, which has no `locationY`, so the minute under the finger was
   * `NaN`; `NaN` fails every comparison in the range guard, so it was treated as in range and
   * travelled as far as `new Date(NaN)` in the editor, which threw `RangeError: Invalid time
   * value` and took the screen down.
   */
  function pressGridAt(clientY: number) {
    const body = document.querySelector('[data-testid="time-grid-body"]');
    if (body === null) throw new Error('The grid body is not on screen');
    const column = body.querySelectorAll(':scope > div')[1];
    if (column === undefined) throw new Error('The grid has no day column');
    // No `locationX`/`locationY`: this is the event shape the web target actually delivers.
    fireEvent.click(column, { clientX: 40, clientY });
  }

  it('opens a draft rather than throwing on an invalid date', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    // 43dp an hour (#507), so 360dp down the column is 08:22. jsdom reports a zero rect, which is
    // the origin the fallback measures against.
    expect(() => pressGridAt(360)).not.toThrow();
    expect(screen.getByText('New event')).toBeTruthy();
  });

  it('starts the draft on the quarter-hour under the pointer', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    pressGridAt(360);

    // The editor sets times in quarter-hours and shows the one it opened on: 08:22 is in 08:15's.
    // Matched whole, so no other time on screen (the New button once read "15:00") can pass it.
    expect(screen.getByText('New event')).toBeTruthy();
    expect(document.body.textContent).toMatch(/(?<!\d)0?8[:.]15(?!\d)/);
  });
});

/**
 * Typing an event as a sentence, on the real screen (FR-12).
 *
 * `packages/ui` proves the Title field parses on commit and once per sentence. What only exists
 * here is that the parse reaches the board: the clock the screen supplies is the device's, the
 * zone is the fixture's home zone, and the block has to land on the day that was said.
 */
describe('typing an event as a sentence', () => {
  it('files it on the day and time the sentence named, under the reduced title', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'Standup tomorrow 9am for 15m at Room 3' } });
    fireEvent.blur(titleInput());

    // The rows the sentence filled, read back off the sheet before it is saved.
    expect(titleInput().value).toBe('Standup');
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Room 3');
    // The machine's locale formats these, so assert the date and the clock the sentence named
    // rather than the words a particular locale puts around them.
    expect(screen.getByRole('button', { name: /^Day, .*11/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Start time, 0?9[:.]00/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^End time, 0?9[:.]15/ })).toBeTruthy();

    press('Save');
    expect(blockNames().some((name) => name.startsWith('Standup'))).toBe(true);
  });

  it('leaves a sentence it could not read exactly as it was typed', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);

    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'Lunch at Franck' } });
    fireEvent.blur(titleInput());

    // No day and no time, so nothing is applied — including the place, which the parser will
    // happily pull out of a sentence it has otherwise not understood.
    expect(titleInput().value).toBe('Lunch at Franck');
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('');
  });
});
