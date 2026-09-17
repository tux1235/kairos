/**
 * The rules that keep an event a valid interval while it is being edited.
 *
 * The interesting cases are all time-zone cases, because that is where a calendar editor
 * usually breaks: an all-day event that is 24 hours long on a 23-hour day, and a wall-clock
 * time that has to be resolved through a zone rather than by adding milliseconds.
 */
import { describe, expect, it } from 'vitest';
import {
  UNTITLED,
  applyParsedText,
  draftAtSlot,
  draftFromEvent,
  endTime,
  setAllDay,
  setDate,
  setEndTime,
  setStartTime,
  startDate,
  startTime,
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

  it('does not repeat (FR-5)', () => {
    expect(draftAtSlot(SEP_10, 15 * 60, '#3B82F6').rrule).toBeNull();
  });

  it('takes its calendar’s colour and has no tags (FR-13)', () => {
    const created = draftAtSlot(SEP_10, 15 * 60, '#3B82F6');

    expect(created.ownColour).toBeNull();
    expect(created.tags).toEqual([]);
  });
});

describe('reading a draft back', () => {
  it('reports the wall-clock fields the wheels are set from', () => {
    const it15 = draft();

    expect(startTime(it15, ZAGREB)).toEqual({ hour: 15, minute: 0 });
    expect(endTime(it15, ZAGREB)).toEqual({ hour: 15, minute: 30 });
    expect(startDate(it15, ZAGREB)).toEqual({ year: 2026, month: 9, day: 10 });
  });

  it('reads them in the zone it is given, not the one the machine is in', () => {
    // The same instant is the previous day in Los Angeles. A calendar that read the machine's
    // zone here would show a different date to the one it drew the event on.
    expect(startDate(draft(), 'America/Los_Angeles')).toEqual({ year: 2026, month: 9, day: 10 });
    expect(startTime(draft(), 'America/Los_Angeles')).toEqual({ hour: 6, minute: 0 });
  });
});

describe('setting the start time', () => {
  it('keeps the length, because the event moved rather than stretched', () => {
    const moved = setStartTime(draft(), { hour: 9, minute: 7 }, ZAGREB);

    expect((moved.endMs - moved.startMs) / MINUTE).toBe(30);
    expect(startTime(moved, ZAGREB)).toEqual({ hour: 9, minute: 7 });
  });

  it('sets a minute, not a quarter of an hour', () => {
    // The whole reason the stepper was replaced: 09:07 was not a time this editor could express.
    const odd = setStartTime(draft(), { hour: 9, minute: 7 }, ZAGREB);

    expect(odd.startMs).toBe(Date.UTC(2026, 8, 10, 7, 7));
  });

  it('resolves the reading through the zone, so a skipped hour lands after the gap', () => {
    // 29 March 2026: 02:30 local does not exist in Zagreb. `compatible` disambiguation pushes
    // it past the gap rather than inventing an instant that no clock in the zone ever showed.
    const springForward = Date.UTC(2026, 2, 28, 23);
    const set = setStartTime(
      draft({ startMs: springForward, endMs: springForward + 30 * MINUTE }),
      { hour: 2, minute: 30 },
      ZAGREB,
    );

    expect(startTime(set, ZAGREB)).toEqual({ hour: 3, minute: 30 });
  });
});

describe('setting the end time', () => {
  it('changes the length and leaves the start alone', () => {
    const stretched = setEndTime(draft(), { hour: 16, minute: 45 }, ZAGREB);

    expect((stretched.endMs - stretched.startMs) / MINUTE).toBe(105);
    expect(stretched.startMs).toBe(draft().startMs);
  });

  it('reads an end at or before its start as the next day, which is what it means', () => {
    // 15:00 to 01:00 is an event that runs past midnight — the ordinary reading, and the one
    // the sheet already labels with the end's own date. Nothing has to refuse anything.
    const overnight = setEndTime(draft(), { hour: 1, minute: 0 }, ZAGREB);

    expect(endTime(overnight, ZAGREB)).toEqual({ hour: 1, minute: 0 });
    expect(overnight.endMs).toBeGreaterThan(overnight.startMs);
    expect((overnight.endMs - overnight.startMs) / MINUTE).toBe(10 * 60);
  });

  it('never leaves an end on its own start', () => {
    const same = setEndTime(draft(), { hour: 15, minute: 0 }, ZAGREB);

    expect(same.endMs).toBeGreaterThan(same.startMs);
  });
});

describe('setting the date', () => {
  it('carries the time of day and the length across', () => {
    const moved = setDate(draft(), { year: 2026, month: 12, day: 1 }, ZAGREB);

    expect(startDate(moved, ZAGREB)).toEqual({ year: 2026, month: 12, day: 1 });
    expect(startTime(moved, ZAGREB)).toEqual({ hour: 15, minute: 0 });
    expect((moved.endMs - moved.startMs) / MINUTE).toBe(30);
  });

  it('keeps the wall-clock time across a change of offset, not the instant', () => {
    // 1 December is CET; 10 September is CEST. Adding days of milliseconds would land the
    // meeting at 14:00 — the hour the clocks moved, which is not what "move it to December"
    // means to the person who set it for 15:00.
    const moved = setDate(draft(), { year: 2026, month: 12, day: 1 }, ZAGREB);

    expect(moved.startMs).toBe(Date.UTC(2026, 11, 1, 14));
    expect(startTime(moved, ZAGREB)).toEqual({ hour: 15, minute: 0 });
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

  it('reopens a repeating event with its rule, verbatim (FR-5)', () => {
    const event = toEvent(draft(), 'local-3');
    const reopened = draftFromEvent(event, '', '', [], false, 'FREQ=WEEKLY;BYDAY=MO,WE');

    expect(reopened.rrule).toBe('FREQ=WEEKLY;BYDAY=MO,WE');
    expect(draftFromEvent(event).rrule).toBeNull();
  });

  it('reopens an event with its own colour and its tags, and none where it has none (FR-13)', () => {
    const event = toEvent(draft(), 'local-4');
    const tags = ['Exam'];
    const reopened = draftFromEvent(event, '', '', [], false, null, '#15803D', tags);

    expect(reopened.ownColour).toBe('#15803D');
    expect(reopened.tags).toEqual(['Exam']);
    // A copy, so an edit to the draft cannot reach into the stored event.
    expect(reopened.tags).not.toBe(tags);
    expect(draftFromEvent(event).ownColour).toBeNull();
    expect(draftFromEvent(event).tags).toEqual([]);
  });
});

/**
 * Applying a parsed draft (FR-12).
 *
 * The parser's contract and the draft's invariant have to meet somewhere, and this is it. The
 * parser reports absolute instants and reports an end only when a duration was said out loud;
 * the draft has to stay a valid interval either way. The rule from #31 — apply only when
 * `startMs` is present — is what makes a half-understood sentence safe: it changes nothing.
 */
describe('applying a parsed draft', () => {
  const SEP_11_1500 = Date.UTC(2026, 8, 11, 13);

  it('leaves the draft untouched when no start was recognised', () => {
    const before = draft({ title: 'lunch at Franck' });

    // The parser still extracts a trailing location without a date or a time. Applying it on
    // its own would move a field the user cannot see they moved, on a sentence the parser
    // admits it did not understand.
    expect(applyParsedText(before, { title: 'lunch', location: 'Franck' })).toBe(before);
  });

  it('takes the start, the reduced title and the location when a start was recognised', () => {
    const applied = applyParsedText(draft({ title: 'standup tomorrow 3pm at the office' }), {
      title: 'standup',
      startMs: SEP_11_1500,
      location: 'the office',
    });

    expect(applied.title).toBe('standup');
    expect(applied.startMs).toBe(SEP_11_1500);
    expect(applied.location).toBe('the office');
    expect(startDate(applied, ZAGREB)).toEqual({ year: 2026, month: 9, day: 11 });
    expect(startTime(applied, ZAGREB)).toEqual({ hour: 15, minute: 0 });
  });

  it('keeps the length the draft already had when no duration was said', () => {
    const ninety = draft({ endMs: draft().startMs + 90 * MINUTE });

    const applied = applyParsedText(ninety, { title: 'review', startMs: SEP_11_1500 });

    expect((applied.endMs - applied.startMs) / MINUTE).toBe(90);
  });

  it('takes the parsed end when a duration was said', () => {
    const applied = applyParsedText(draft(), {
      title: 'review',
      startMs: SEP_11_1500,
      endMs: SEP_11_1500 + 45 * MINUTE,
    });

    expect((applied.endMs - applied.startMs) / MINUTE).toBe(45);
  });

  it('keeps a location the user typed when the sentence had none', () => {
    const withPlace = draft({ location: 'Room 3' });

    expect(applyParsedText(withPlace, { title: 'review', startMs: SEP_11_1500 }).location).toBe(
      'Room 3',
    );
  });

  it('turns all-day off, because a sentence with a clock time in it is not an all-day event', () => {
    // Left on, the parsed times would be real and the rows that show them hidden — the one
    // state this editor must never reach, an event that says something it will not display.
    const allDay = setAllDay(draft(), true, ZAGREB);

    const applied = applyParsedText(allDay, { title: 'standup', startMs: SEP_11_1500 });

    expect(applied.allDay).toBe(false);
    expect(startTime(applied, ZAGREB)).toEqual({ hour: 15, minute: 0 });
    // Not the whole day it used to be: an all-day draft's length is not a duration anyone chose.
    expect((applied.endMs - applied.startMs) / MINUTE).toBe(30);
  });

  it('never leaves an end that is not after its start', () => {
    const applied = applyParsedText(draft(), { title: '', startMs: SEP_11_1500 });

    expect(applied.endMs).toBeGreaterThan(applied.startMs);
  });
});
