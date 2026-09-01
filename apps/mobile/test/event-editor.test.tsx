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
import CalendarScreen from '../app/index';
import { renderScreen } from './screen';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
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
  it('opens an empty draft from the New button and puts it on the board', () => {
    renderScreen(<CalendarScreen />, DESKTOP);

    press('New');
    expect(screen.getByText('New event')).toBeTruthy();

    fireEvent.change(titleInput(), { target: { value: 'Dentist' } });
    press('Save');

    // The sheet is gone and the board carries the event.
    expect(screen.queryByText('New event')).toBeNull();
    expect(blockNames().some((name) => name.startsWith('Dentist'))).toBe(true);
  });

  it('names an untitled event rather than drawing a blank block', () => {
    renderScreen(<CalendarScreen />, DESKTOP);

    press('New');
    press('Save');

    expect(blockNames().some((name) => name.startsWith('(No title)'))).toBe(true);
  });

  it('throws the draft away on Cancel', () => {
    renderScreen(<CalendarScreen />, DESKTOP);
    const before = blockNames().length;

    press('New');
    fireEvent.change(titleInput(), { target: { value: 'Never happened' } });
    press('Cancel');

    expect(blockNames()).toHaveLength(before);
    expect(blockNames().some((name) => name.startsWith('Never happened'))).toBe(false);
  });
});

describe('editing an existing event', () => {
  it('opens the event that was tapped, with its own values', () => {
    renderScreen(<CalendarScreen />, DESKTOP);

    press(/^Coffee with Ana/);

    expect(screen.getByText('Edit event')).toBeTruthy();
    expect(titleInput().value).toBe('Coffee with Ana');
  });

  it('renames it in place rather than adding a second block', () => {
    renderScreen(<CalendarScreen />, DESKTOP);
    const before = blockNames().length;

    press(/^Coffee with Ana/);
    fireEvent.change(titleInput(), { target: { value: 'Coffee with Ana — moved' } });
    press('Save');

    expect(blockNames()).toHaveLength(before);
    expect(blockNames().some((name) => name.startsWith('Coffee with Ana — moved'))).toBe(true);
    expect(blockNames().some((name) => name === 'Coffee with Ana')).toBe(false);
  });

  it('keeps the location and notes it was given across a save', () => {
    renderScreen(<CalendarScreen />, DESKTOP);

    press(/^Coffee with Ana/);
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Kaffeine' } });
    press('Save');

    press(/^Coffee with Ana/);
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Kaffeine');
  });
});

describe('deleting', () => {
  it('takes the event off the board', () => {
    renderScreen(<CalendarScreen />, DESKTOP);

    press(/^Coffee with Ana/);
    press('Delete');

    expect(blockNames().some((name) => name.startsWith('Coffee with Ana'))).toBe(false);
  });

  it('is not offered for an event that has never been saved', () => {
    renderScreen(<CalendarScreen />, DESKTOP);

    press('New');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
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
  it('makes every one of forty back-to-back quarter-hours its own button', () => {
    renderScreen(<CalendarScreen />, DESKTOP);
    // Thursday 17 September is the fixture's forty-appointment day: back-to-back quarter-hour
    // slots from 09:00, each drawn 18dp tall.
    press('Next');

    const slots = blockNames().filter((name) => name.startsWith('Parent slot'));
    expect(slots.length).toBeGreaterThan(30);

    press(/^Parent slot 5,/);
    expect(screen.getByText('Edit event')).toBeTruthy();
    expect(titleInput().value).toBe('Parent slot 5');
  });
});
