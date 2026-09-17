/**
 * Which events the one being edited overlaps (FR-2, #165).
 *
 * `packages/core`'s `detectConflicts` decides what an overlap is; what this file owns is what it
 * is asked about — the draft on screen against the occurrences the board would draw, which is
 * where a repeating event, a cancelled week and a week changed on its own all have to be right.
 */
import { describe, expect, it } from 'vitest';
import { draftFromEvent } from '@kairos/ui';
import type { EventDraft } from '@kairos/ui';
import { clashesWith } from '../src/conflicts';
import type { StoredEvent } from '../src/calendar-store';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/**
 * Monday 14 September 2026, 09:00 in Zagreb (CEST).
 *
 * Deliberately clear of the 25 October changeover: every week counted below is `+ 7 * DAY` of
 * plain milliseconds, which is only the same wall-clock hour while the offset holds. The DST
 * arithmetic itself is `occurrences.ts`'s and is covered there.
 */
const MON_0900 = Date.UTC(2026, 8, 14, 7);

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'standup',
    title: 'Standup',
    startMs: MON_0900,
    endMs: MON_0900 + HOUR / 2,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
    ...overrides,
  };
}

/** A draft for an event being written, over the span given. */
function draft(startMs: number, endMs: number, overrides: Partial<EventDraft> = {}): EventDraft {
  return {
    ...draftFromEvent({
      id: 'draft',
      title: 'Paper 2',
      startMs,
      endMs,
      allDay: false,
      colour: '#3B82F6',
    }),
    id: null,
    ...overrides,
  };
}

const titles = (clashes: readonly { title: string }[]) => clashes.map((it) => it.title);

describe('what the event being edited overlaps', () => {
  it('finds an event it runs over', () => {
    const clashes = clashesWith(draft(MON_0900, MON_0900 + HOUR), [event()], ZAGREB);

    expect(clashes).toEqual([{ title: 'Standup', startMs: MON_0900, endMs: MON_0900 + HOUR / 2 }]);
  });

  it('does not count one that merely touches it, at either end', () => {
    const before = draft(MON_0900 + HOUR / 2, MON_0900 + HOUR);
    const after = draft(MON_0900 - HOUR, MON_0900);

    expect(clashesWith(before, [event()], ZAGREB)).toEqual([]);
    expect(clashesWith(after, [event()], ZAGREB)).toEqual([]);
  });

  it('ignores all-day events, and says nothing about an all-day draft (ADR-008)', () => {
    const holiday = event({ id: 'h', title: 'Holiday', allDay: true, endMs: MON_0900 + DAY });

    expect(clashesWith(draft(MON_0900, MON_0900 + HOUR), [holiday], ZAGREB)).toEqual([]);
    expect(
      clashesWith(draft(MON_0900, MON_0900 + DAY, { allDay: true }), [event()], ZAGREB),
    ).toEqual([]);
  });

  it('never reports the event being edited against itself', () => {
    const stored = event();
    const editing = draft(MON_0900, MON_0900 + HOUR, { id: 'standup' });

    expect(clashesWith(editing, [stored], ZAGREB)).toEqual([]);
  });

  it('counts the occurrence of a repeating event that falls on the day being edited', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });
    const thirdWeek = MON_0900 + 14 * DAY;

    expect(titles(clashesWith(draft(thirdWeek, thirdWeek + HOUR), [weekly], ZAGREB))).toEqual([
      'Standup',
    ]);
  });

  it('says nothing about a week that was cancelled, or about one moved away (#116, ADR-008)', () => {
    const secondWeek = MON_0900 + 7 * DAY;
    const cancelled = event({ rrule: 'FREQ=WEEKLY', exdates: [secondWeek] });
    const moved = event({
      id: 'moved',
      rrule: 'FREQ=WEEKLY',
      overrides: [{ at: secondWeek, patch: { startMs: secondWeek + 5 * HOUR } }],
    });

    expect(clashesWith(draft(secondWeek, secondWeek + HOUR), [cancelled], ZAGREB)).toEqual([]);
    expect(clashesWith(draft(secondWeek, secondWeek + HOUR), [moved], ZAGREB)).toEqual([]);
  });

  it('reports a week moved on to the draft’s own hour, under the name it carries', () => {
    const secondWeek = MON_0900 + 7 * DAY;
    const moved = event({
      rrule: 'FREQ=WEEKLY',
      overrides: [
        { at: secondWeek, patch: { title: 'Standup, long', endMs: secondWeek + 2 * HOUR } },
      ],
    });

    expect(
      titles(clashesWith(draft(secondWeek + HOUR, secondWeek + 1.5 * HOUR), [moved], ZAGREB)),
    ).toEqual(['Standup, long']);
  });

  it('puts the nearest first, so the sentence names the one a reader looks for', () => {
    const later = event({
      id: 'later',
      title: 'Review',
      startMs: MON_0900 + HOUR,
      endMs: MON_0900 + 2 * HOUR,
    });

    expect(
      titles(clashesWith(draft(MON_0900, MON_0900 + 3 * HOUR), [event(), later], ZAGREB)),
    ).toEqual(['Standup', 'Review']);
  });
});
