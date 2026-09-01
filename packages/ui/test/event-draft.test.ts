/**
 * The rules that keep an event a valid interval while it is being edited.
 *
 * The interesting cases are all time-zone cases, because that is where a calendar editor
 * usually breaks: an all-day event that is 24 hours long on a 23-hour day, and a step that
 * quietly becomes a wall-clock step instead of a real one.
 */
import { describe, expect, it } from 'vitest';
import {
  SLOT_MINUTES,
  UNTITLED,
  canShiftEnd,
  draftAtSlot,
  draftFromEvent,
  setAllDay,
  shiftEnd,
  shiftStart,
  toEvent,
} from '../src/calendar/event-draft';
import type { EventDraft } from '../src/calendar/event-draft';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;

/** Local Zagreb midnight on an ordinary CEST day. */
const SEP_10 = Date.UTC(2026, 8, 9, 22);

function draft(overrides: Partial<EventDraft> = {}): EventDraft {
  return { ...draftAtSlot(SEP_10, 15 * 60, '#3B82F6'), ...overrides };
}

describe('a new draft', () => {
  it('starts on the slot it was created from and runs the default duration', () => {
    const created = draftAtSlot(SEP_10, 15 * 60, '#3B82F6');

    expect(created.id).toBeNull();
    expect(created.startMs).toBe(SEP_10 + 15 * 60 * MINUTE);
    expect((created.endMs - created.startMs) / MINUTE).toBe(30);
  });
});

describe('moving the start', () => {
  it('takes the end with it, because the event moved rather than stretched', () => {
    const moved = shiftStart(draft(), SLOT_MINUTES);

    expect((moved.endMs - moved.startMs) / MINUTE).toBe(30);
    expect(moved.startMs).toBe(SEP_10 + (15 * 60 + 15) * MINUTE);
  });

  it('steps by real minutes across a spring-forward boundary, not by wall-clock ones', () => {
    // 29 March 2026, 01:45 local. An hour later on the wall clock is 03:45, not 02:45 — the
    // hour does not exist. Stepping the instant is what makes that come out right.
    const before = Date.UTC(2026, 2, 29, 0, 45);
    const stepped = shiftStart(draft({ startMs: before, endMs: before + 30 * MINUTE }), 60);

    expect(stepped.startMs - before).toBe(60 * MINUTE);
    const reading = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: ZAGREB,
    }).format(new Date(stepped.startMs));
    expect(reading).toBe('03:45');
  });
});

describe('moving the end', () => {
  it('changes the duration and leaves the start alone', () => {
    const stretched = shiftEnd(draft(), SLOT_MINUTES);

    expect((stretched.endMs - stretched.startMs) / MINUTE).toBe(45);
    expect(stretched.startMs).toBe(draft().startMs);
  });

  it('refuses the step that would cross the start, rather than reporting it afterwards', () => {
    // A 30-minute event can give back one slot and no more.
    const shortened = shiftEnd(draft(), -SLOT_MINUTES);
    expect((shortened.endMs - shortened.startMs) / MINUTE).toBe(SLOT_MINUTES);

    expect(canShiftEnd(shortened, -SLOT_MINUTES)).toBe(false);
    expect(canShiftEnd(shortened, SLOT_MINUTES)).toBe(true);
    // And if it is called anyway it clamps rather than inverting the interval.
    expect(shiftEnd(shortened, -SLOT_MINUTES).endMs).toBe(shortened.endMs);
  });
});

describe('all-day', () => {
  it('takes the whole local day, resolved through the zone', () => {
    const whole = setAllDay(draft(), true, ZAGREB);

    expect(whole.allDay).toBe(true);
    expect(whole.startMs).toBe(SEP_10);
    expect((whole.endMs - whole.startMs) / 3_600_000).toBe(24);
  });

  it('is 23 hours long on a spring-forward day, not 24', () => {
    // The bug this test exists for: adding 24 hours to local midnight lands at 01:00 the next
    // day on a short day, so the event bleeds into a day it was never on.
    const march29 = Date.UTC(2026, 2, 28, 23);
    const whole = setAllDay(draft({ startMs: march29, endMs: march29 + MINUTE }), true, ZAGREB);

    expect((whole.endMs - whole.startMs) / 3_600_000).toBe(23);
  });

  it('is 25 hours long on a fall-back day', () => {
    const october25 = Date.UTC(2026, 9, 24, 22);
    const whole = setAllDay(draft({ startMs: october25, endMs: october25 + MINUTE }), true, ZAGREB);

    expect((whole.endMs - whole.startMs) / 3_600_000).toBe(25);
  });

  it('returns to a plain morning slot when switched off', () => {
    const back = setAllDay(setAllDay(draft(), true, ZAGREB), false, ZAGREB);

    expect(back.allDay).toBe(false);
    expect((back.endMs - back.startMs) / MINUTE).toBe(30);
    const reading = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: ZAGREB,
    }).format(new Date(back.startMs));
    expect(reading).toBe('09:00');
  });

  it('is a no-op when it is already in the state asked for', () => {
    const once = setAllDay(draft(), true, ZAGREB);
    expect(setAllDay(once, true, ZAGREB)).toBe(once);
  });
});

describe('saving', () => {
  it('names an untitled event rather than putting a blank row on the board', () => {
    expect(toEvent(draft({ title: '   ' }), 'local-1').title).toBe(UNTITLED);
    expect(toEvent(draft({ title: '  Coffee  ' }), 'local-1').title).toBe('Coffee');
  });

  it('keeps the id it already had, and takes the offered one only when it has none', () => {
    expect(toEvent(draft(), 'local-1').id).toBe('local-1');
    expect(toEvent(draft({ id: 'seed-9' }), 'local-1').id).toBe('seed-9');
  });

  it('round-trips an existing event without touching its colour', () => {
    const event = toEvent(draft({ title: 'Standup', colour: '#10B981' }), 'local-2');
    const reopened = draftFromEvent(event, 'Room 3', 'Bring the roadmap');

    expect(reopened.id).toBe('local-2');
    expect(reopened.colour).toBe('#10B981');
    expect(reopened.location).toBe('Room 3');
    expect(reopened.notes).toBe('Bring the roadmap');
  });
});
