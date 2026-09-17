/**
 * Searching the calendar (FR-7).
 *
 * The interesting cases are the ones a Croatian team hits on day one — a query typed without
 * diacritics has to find the event that has them — and the ordering, which is the whole reason
 * a calendar search is not a list of matches: the answer to "when is the dentist" is one row,
 * and it is the next one, not the first one ever recorded.
 */
import { describe, expect, it } from 'vitest';
import { searchEvents } from '../src/calendar/search';
import type { SearchableEvent } from '../src/calendar/search';

/** Local Zagreb midnight, 10 September 2026 (CEST). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 11:00 on the 10th, the "now" every ordering case is read against. */
const NOW = SEP_10 + 11 * HOUR;

function event(overrides: Partial<SearchableEvent> & { id: string }): SearchableEvent {
  const startMs = overrides.startMs ?? SEP_10 + 9 * HOUR;
  return {
    title: 'Untitled',
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    // Derived, not defaulted: an event moved to next month whose end stayed put would be
    // "past" the moment it was written, and the ordering cases would prove nothing.
    endMs: startMs + HOUR,
    ...overrides,
    startMs,
  };
}

const ids = (results: readonly SearchableEvent[]) => results.map((found) => found.id);

describe('what matches', () => {
  const calendar = [
    event({ id: 'a', title: 'Coffee with Ana' }),
    event({ id: 'b', title: 'Standup', location: 'Room 3' }),
    event({ id: 'c', title: 'Retro', notes: 'bring the roadmap' }),
  ];

  it('finds a title, a location and a note alike', () => {
    expect(ids(searchEvents(calendar, 'ana', NOW))).toEqual(['a']);
    expect(ids(searchEvents(calendar, 'room', NOW))).toEqual(['b']);
    expect(ids(searchEvents(calendar, 'roadmap', NOW))).toEqual(['c']);
  });

  it('finds an event by its tags (FR-13)', () => {
    const tagged = [...calendar, event({ id: 'd', title: 'Paper 2', tags: ['Exam', 'Maths'] })];

    expect(ids(searchEvents(tagged, 'exam', NOW))).toEqual(['d']);
    expect(ids(searchEvents(tagged, 'maths paper', NOW))).toEqual(['d']);
  });

  it('ignores case', () => {
    expect(ids(searchEvents(calendar, 'COFFEE', NOW))).toEqual(['a']);
  });

  it('requires every word, in any field and in any order', () => {
    // "standup room" is one event described from two of its fields, not two searches.
    expect(ids(searchEvents(calendar, 'room standup', NOW))).toEqual(['b']);
    expect(ids(searchEvents(calendar, 'standup roadmap', NOW))).toEqual([]);
  });

  it('finds nothing for an empty or blank query, rather than everything', () => {
    // The surface shows a prompt at this point. Returning the whole calendar would make the
    // first keystroke look like a filter of something the user never asked to see.
    expect(searchEvents(calendar, '', NOW)).toEqual([]);
    expect(searchEvents(calendar, '   ', NOW)).toEqual([]);
  });
});

describe('diacritics', () => {
  // The team dogfooding this writes Croatian. A search that cannot find "Ćevapi" from "cevapi"
  // fails its own acceptance test on the first day, so folding is a requirement, not a nicety.
  const calendar = [
    event({ id: 'c', title: 'Ćevapi s Ivom' }),
    event({ id: 'd', title: 'Đurđevac izlet' }),
    event({ id: 's', title: 'Šišanje', location: 'Črnomerec' }),
  ];

  it('finds an accented word from an unaccented query', () => {
    expect(ids(searchEvents(calendar, 'cevapi', NOW))).toEqual(['c']);
    expect(ids(searchEvents(calendar, 'sisanje', NOW))).toEqual(['s']);
    expect(ids(searchEvents(calendar, 'crnomerec', NOW))).toEqual(['s']);
  });

  it('folds the letters Unicode decomposition does not', () => {
    // "đ" is its own letter, not d + a combining mark, so NFD leaves it whole. Without the
    // explicit fold this is the one Croatian word a normalising search still cannot find.
    expect(ids(searchEvents(calendar, 'durdevac', NOW))).toEqual(['d']);
  });

  it('still finds it when the query carries the accents', () => {
    expect(ids(searchEvents(calendar, 'ćevapi', NOW))).toEqual(['c']);
  });
});

describe('the order results come back in', () => {
  const calendar = [
    event({ id: 'last-week', title: 'Dentist', startMs: SEP_10 - 7 * DAY }),
    event({ id: 'next-month', title: 'Dentist', startMs: SEP_10 + 30 * DAY }),
    event({ id: 'yesterday', title: 'Dentist', startMs: SEP_10 - DAY }),
    event({ id: 'tomorrow', title: 'Dentist', startMs: SEP_10 + DAY }),
  ];

  it('puts what is still to come first, soonest first', () => {
    // "When is the dentist" is a question about the next one. Chronological-from-the-oldest
    // would answer it with the one that already happened.
    expect(ids(searchEvents(calendar, 'dentist', NOW)).slice(0, 2)).toEqual([
      'tomorrow',
      'next-month',
    ]);
  });

  it('puts the past behind it, most recent first', () => {
    expect(ids(searchEvents(calendar, 'dentist', NOW)).slice(2)).toEqual([
      'yesterday',
      'last-week',
    ]);
  });

  it('counts an event that is happening now as still to come', () => {
    // It has not finished, so it is not something the user is looking back at.
    const running = [
      event({ id: 'running', title: 'Workshop', startMs: NOW - HOUR, endMs: NOW + HOUR }),
      event({ id: 'later', title: 'Workshop', startMs: NOW + 2 * HOUR }),
      event({ id: 'over', title: 'Workshop', startMs: NOW - 3 * HOUR, endMs: NOW - 2 * HOUR }),
    ];

    expect(ids(searchEvents(running, 'workshop', NOW))).toEqual(['running', 'later', 'over']);
  });
});

describe('what it does not search', () => {
  it('does not match the id, which is not something a person typed', () => {
    expect(searchEvents([event({ id: 'local-7', title: 'Standup' })], 'local-7', NOW)).toEqual([]);
  });
});
