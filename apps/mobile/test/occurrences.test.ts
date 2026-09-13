/**
 * A repeating event, drawn as its occurrences (FR-5, #115).
 *
 * The expansion itself is `packages/core`'s and is covered there by the golden files (NFR-3).
 * What is tested here is the part this client owns: which window is expanded, what an
 * occurrence is called so the board can tell it from its series, how an all-day occurrence
 * keeps a whole local day across a DST change, and how an edit made on one occurrence moves the
 * series it belongs to.
 */
import { describe, expect, it } from 'vitest';
import { draftFromEvent } from '@kairos/ui';
import { nextOccurrence, occurrenceOf, occurrencesIn, seriesDraft } from '../src/occurrences';
import type { StoredEvent } from '../src/calendar-store';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Monday 19 October 2026, 09:00 in Zagreb (CEST, +2). The clocks go back on Sunday the 25th. */
const MON_19_OCT_0900 = Date.UTC(2026, 9, 19, 7);

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'standup',
    title: 'Standup',
    startMs: MON_19_OCT_0900,
    endMs: MON_19_OCT_0900 + HOUR / 4,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    rrule: null,
    ...overrides,
  };
}

describe('occurrencesIn', () => {
  it('passes an event that does not repeat through untouched', () => {
    const single = event();

    expect(occurrencesIn([single], 0, Date.UTC(2030, 0, 1), ZAGREB)).toEqual([single]);
  });

  it('draws a weekly event once a week, at the same wall-clock time across the DST change', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });

    const drawn = occurrencesIn([weekly], MON_19_OCT_0900, MON_19_OCT_0900 + 21 * DAY, ZAGREB);

    expect(drawn.map((it) => it.startMs)).toEqual([
      Date.UTC(2026, 9, 19, 7), // 09:00 CEST
      Date.UTC(2026, 9, 26, 8), // 09:00 CET — an hour later in UTC, the same on the wall
      Date.UTC(2026, 10, 2, 8),
    ]);
    // Every occurrence keeps the series' length and everything else about it.
    for (const it of drawn) {
      expect(it.endMs - it.startMs).toBe(HOUR / 4);
      expect(it.title).toBe('Standup');
      expect(it.rrule).toBe('FREQ=WEEKLY');
    }
  });

  it('names each occurrence apart from its series and from the others', () => {
    const drawn = occurrencesIn(
      [event({ rrule: 'FREQ=DAILY' })],
      MON_19_OCT_0900,
      MON_19_OCT_0900 + 3 * DAY,
      ZAGREB,
    );

    const ids = drawn.map((it) => it.id);
    expect(new Set(ids).size).toBe(3);
    for (const it of drawn) {
      expect(occurrenceOf(it.id)).toEqual({ seriesId: 'standup', startMs: it.startMs });
    }
  });

  it('reads a plain event id as no occurrence', () => {
    expect(occurrenceOf('standup')).toBeNull();
    expect(occurrenceOf('00000000-0000-4000-8000-000000000202')).toBeNull();
  });

  it('never throws on a rule with no end: the window bounds it', () => {
    const forever = event({ rrule: 'FREQ=DAILY' });
    const from = Date.UTC(2027, 0, 1);

    const drawn = occurrencesIn([forever], from, from + 7 * DAY, ZAGREB);

    expect(drawn).toHaveLength(7);
  });

  it('includes an occurrence that started before the window and is still running', () => {
    // A three-hour overnight block that begins at 23:00 the night before the window opens.
    const overnight = event({
      startMs: Date.UTC(2026, 9, 18, 21),
      endMs: Date.UTC(2026, 9, 19, 0),
      rrule: 'FREQ=DAILY',
    });

    const drawn = occurrencesIn(
      [overnight],
      Date.UTC(2026, 9, 19, 22),
      Date.UTC(2026, 9, 20, 22),
      ZAGREB,
    );

    expect(drawn.map((it) => it.startMs)).toEqual([
      Date.UTC(2026, 9, 19, 21),
      Date.UTC(2026, 9, 20, 21),
    ]);
  });

  it('draws nothing of a series that starts after the window', () => {
    expect(occurrencesIn([event({ rrule: 'FREQ=WEEKLY' })], 0, MON_19_OCT_0900, ZAGREB)).toEqual(
      [],
    );
  });

  it('honours the rule as written, not only the presets', () => {
    const drawn = occurrencesIn(
      [event({ rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3' })],
      MON_19_OCT_0900,
      MON_19_OCT_0900 + 30 * DAY,
      ZAGREB,
    );

    expect(drawn.map((it) => it.startMs)).toEqual([
      Date.UTC(2026, 9, 19, 7),
      Date.UTC(2026, 9, 21, 7),
      Date.UTC(2026, 9, 26, 8),
    ]);
  });

  it('keeps an all-day occurrence a whole local day, 25 hours on the day the clocks go back', () => {
    const allDay = event({
      startMs: Date.UTC(2026, 9, 23, 22), // Sat 24 Oct, local midnight
      endMs: Date.UTC(2026, 9, 24, 22),
      allDay: true,
      rrule: 'FREQ=DAILY',
    });

    const drawn = occurrencesIn(
      [allDay],
      Date.UTC(2026, 9, 23, 22),
      Date.UTC(2026, 9, 26, 23),
      ZAGREB,
    );

    expect(drawn.map((it) => [it.startMs, it.endMs])).toEqual([
      [Date.UTC(2026, 9, 23, 22), Date.UTC(2026, 9, 24, 22)],
      [Date.UTC(2026, 9, 24, 22), Date.UTC(2026, 9, 25, 23)],
      [Date.UTC(2026, 9, 25, 23), Date.UTC(2026, 9, 26, 23)],
    ]);
  });

  it('draws a rule the engine cannot read as the event it was stored as, rather than dropping it', () => {
    // FREQ=HOURLY is refused by `parseRRule`. Hiding the appointment would be the worse failure.
    const unreadable = event({ rrule: 'FREQ=HOURLY' });

    expect(occurrencesIn([unreadable], 0, Date.UTC(2030, 0, 1), ZAGREB)).toEqual([unreadable]);
  });
});

describe('nextOccurrence', () => {
  it('is the event itself when it does not repeat', () => {
    const single = event();

    expect(nextOccurrence(single, Date.UTC(2027, 0, 1), ZAGREB)).toBe(single);
  });

  it('is the first occurrence still to come, for search to list', () => {
    const now = Date.UTC(2026, 10, 4, 12); // Wednesday 4 November

    const next = nextOccurrence(event({ rrule: 'FREQ=WEEKLY' }), now, ZAGREB);

    expect(next.startMs).toBe(Date.UTC(2026, 10, 9, 8));
    expect(occurrenceOf(next.id)?.seriesId).toBe('standup');
  });

  it('is the series as stored once every occurrence is over', () => {
    const ended = event({ rrule: 'FREQ=DAILY;COUNT=2' });

    expect(nextOccurrence(ended, Date.UTC(2027, 0, 1), ZAGREB)).toBe(ended);
  });
});

describe('seriesDraft — an edit made on one occurrence', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY' });
  const third = Date.UTC(2026, 10, 2, 8); // Mon 2 Nov, 09:00 CET

  function opened(startMs: number) {
    return draftFromEvent(
      { ...weekly, startMs, endMs: startMs + HOUR / 4 },
      '',
      '',
      [],
      false,
      weekly.rrule,
    );
  }

  it('saves nothing new about the time when only the title changed', () => {
    const edited = { ...opened(third), id: 'standup', title: 'Team standup' };

    const saved = seriesDraft(edited, third, weekly);

    expect(saved.startMs).toBe(weekly.startMs);
    expect(saved.endMs).toBe(weekly.endMs);
    expect(saved.title).toBe('Team standup');
  });

  it('moves the whole series by what the occurrence was moved by', () => {
    const edited = {
      ...opened(third),
      id: 'standup',
      startMs: third + HOUR,
      endMs: third + 1.5 * HOUR,
    };

    const saved = seriesDraft(edited, third, weekly);

    expect(saved.startMs).toBe(weekly.startMs + HOUR);
    expect(saved.endMs - saved.startMs).toBe(HOUR / 2);
  });

  it('saves the event where it was shown once it stops repeating', () => {
    const edited = { ...opened(third), id: 'standup', rrule: null };

    const saved = seriesDraft(edited, third, weekly);

    expect(saved.startMs).toBe(third);
    expect(saved.rrule).toBeNull();
  });
});
