import { describe, expect, it } from 'vitest';
import {
  computeBusyIntervals,
  computeFreeIntervals,
  computeTrueFreeTime,
  findFreeSlots,
  freeTimePreferences,
} from '../src/index.js';
import type { FreeTimeOptions, Interval, LocatedEvent } from '../src/index.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function event(
  id: string,
  startMs: number,
  endMs: number,
  location?: string | null,
  busyStatus: LocatedEvent['busyStatus'] = 'busy',
  allDay = false,
): LocatedEvent {
  return { id, startMs, endMs, allDay, busyStatus, location };
}

/** Mulberry32: deterministic, so a failing property names a seed that reproduces it. */
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Monday 1 June 2026, UTC: wall clock and instants line up, so the arithmetic reads plainly.
const MON = Date.UTC(2026, 5, 1);
const at = (hours: number) => MON + hours * HOUR;
const monday = { rangeStart: MON, rangeEnd: MON + DAY };
const weekdays = {
  mon: [['09:00', '17:00']],
  tue: [['09:00', '17:00']],
  wed: [['09:00', '17:00']],
  thu: [['09:00', '17:00']],
  fri: [['09:00', '17:00']],
} as const;

describe('computeTrueFreeTime', () => {
  it("shortens the gap between meetings in different places by the travel time (#464's check)", () => {
    const result = computeTrueFreeTime(
      [event('a', at(10), at(10.5), 'Ilica 1'), event('b', at(11), at(12), 'Vukovarska 58')],
      monday,
      { timeZone: 'UTC', workingHours: weekdays, travelMinutes: 20 },
    );
    expect(result.free).toEqual([
      { startMs: at(9), endMs: at(10) },
      { startMs: at(10.5), endMs: at(11) - 20 * MINUTE },
      { startMs: at(12), endMs: at(17) },
    ]);
    expect(result.removed).toContainEqual({
      startMs: at(11) - 20 * MINUTE,
      endMs: at(11),
      reason: 'travel',
    });
    expect(result.travelBasis).toBe('fixed');
  });

  it('labels every removed piece once, and partitions the range with the free time', () => {
    const result = computeTrueFreeTime([event('a', at(10), at(11))], monday, {
      timeZone: 'UTC',
      workingHours: weekdays,
      bufferMinutes: 15,
    });
    expect(result.removed).toEqual([
      { startMs: at(0), endMs: at(9), reason: 'outside_hours' },
      { startMs: at(9.75), endMs: at(10), reason: 'buffer' },
      { startMs: at(10), endMs: at(11), reason: 'busy' },
      { startMs: at(11), endMs: at(11.25), reason: 'buffer' },
      { startMs: at(17), endMs: at(24), reason: 'outside_hours' },
    ]);
  });

  describe('working hours', () => {
    it('reads them in the person’s zone, across the October DST change', () => {
      // Sunday 25 Oct 2026 Europe/Zagreb leaves CEST (+02:00) for CET (+01:00).
      const range = { rangeStart: Date.UTC(2026, 9, 23, 0), rangeEnd: Date.UTC(2026, 9, 27, 0) };
      const { free } = computeTrueFreeTime([], range, {
        timeZone: 'Europe/Zagreb',
        workingHours: weekdays,
      });
      expect(free).toEqual([
        { startMs: Date.UTC(2026, 9, 23, 7), endMs: Date.UTC(2026, 9, 23, 15) }, // Fri, CEST
        { startMs: Date.UTC(2026, 9, 26, 8), endMs: Date.UTC(2026, 9, 26, 16) }, // Mon, CET
      ]);
    });

    it('takes several ranges a day, and a range ending at 24:00', () => {
      const { free } = computeTrueFreeTime([], monday, {
        timeZone: 'UTC',
        workingHours: {
          mon: [
            ['20:00', '24:00'],
            ['08:00', '12:00'],
          ],
        },
      });
      expect(free).toEqual([
        { startMs: at(8), endMs: at(12) },
        { startMs: at(20), endMs: at(24) },
      ]);
    });

    it('treats a day left out as a day off, and no hours at all as no limit', () => {
      const sunday = { rangeStart: MON - DAY, rangeEnd: MON };
      expect(
        computeTrueFreeTime([], sunday, { timeZone: 'UTC', workingHours: weekdays }).free,
      ).toEqual([]);
      // The DB's default `working_hours` is `{}`: not set, which limits nothing.
      for (const workingHours of [undefined, {}]) {
        expect(computeTrueFreeTime([], sunday, { timeZone: 'UTC', workingHours }).free).toEqual([
          { startMs: MON - DAY, endMs: MON },
        ]);
      }
    });

    it('refuses a malformed range', () => {
      const bad = (range: [string, string]) => () =>
        computeTrueFreeTime([], monday, { timeZone: 'UTC', workingHours: { mon: [range] } });
      expect(bad(['17:00', '09:00'])).toThrow(RangeError);
      expect(bad(['09:00', '09:00'])).toThrow(RangeError);
      expect(bad(['9:00', '17:00'])).toThrow(RangeError);
      expect(bad(['09:00', '24:01'])).toThrow(RangeError);
    });
  });

  describe('buffers', () => {
    it('pads each busy event, and outside hours wins where they overlap', () => {
      const { removed } = computeTrueFreeTime([event('a', at(9), at(10))], monday, {
        timeZone: 'UTC',
        workingHours: weekdays,
        bufferMinutes: 30,
      });
      expect(removed.filter((x) => x.reason === 'buffer')).toEqual([
        { startMs: at(10), endMs: at(10.5), reason: 'buffer' },
      ]);
    });

    it('never pads a free or tentative event, or an all-day one', () => {
      const result = computeTrueFreeTime(
        [
          event('f', at(10), at(11), null, 'free'),
          event('t', at(12), at(13), null, 'tentative'),
          event('d', MON, MON + DAY, null, 'busy', true),
        ],
        { rangeStart: MON, rangeEnd: MON + 2 * DAY },
        { timeZone: 'UTC', bufferMinutes: 30 },
      );
      expect(result.removed).toEqual([{ startMs: MON, endMs: MON + DAY, reason: 'busy' }]);
    });
  });

  describe('travel', () => {
    const options: FreeTimeOptions = { timeZone: 'UTC', travelMinutes: 30 };

    it('needs two different places — the same place, spelled loosely, is no trip', () => {
      const { removed } = computeTrueFreeTime(
        [event('a', at(10), at(11), 'Ilica 1'), event('b', at(12), at(13), '  ilica 1 ')],
        monday,
        options,
      );
      expect(removed.some((x) => x.reason === 'travel')).toBe(false);
    });

    it('needs a place on both — an event with none neither starts nor ends a trip', () => {
      const { removed } = computeTrueFreeTime(
        [event('a', at(10), at(11), ''), event('b', at(12), at(13), 'Ilica 1')],
        monday,
        options,
      );
      expect(removed.some((x) => x.reason === 'travel')).toBe(false);
    });

    it('measures from the last place, across an event with no place in between', () => {
      const { removed } = computeTrueFreeTime(
        [
          event('a', at(9), at(10), 'Ilica 1'),
          event('call', at(10), at(11), null),
          event('b', at(13), at(14), 'Vukovarska 58'),
        ],
        monday,
        options,
      );
      expect(removed.filter((x) => x.reason === 'travel')).toEqual([
        { startMs: at(12.5), endMs: at(13), reason: 'travel' },
      ]);
    });

    // #549: there is no home location, so a day's first event has no trip, whatever the last
    // place was the day before. Days are the person's own (`timeZone`), not UTC's.
    describe("a day's first event (#549)", () => {
      const zagreb: FreeTimeOptions = { timeZone: 'Europe/Zagreb', travelMinutes: 30 };
      const trips = (events: LocatedEvent[], range: { rangeStart: number; rangeEnd: number }) =>
        computeTrueFreeTime(events, range, zagreb).removed.filter((x) => x.reason === 'travel');

      it('has no trip after an evening somewhere else', () => {
        // Office 19:00–21:00 Monday, Gym 07:00 Tuesday (CEST, UTC+2).
        const office = event('office', at(17), at(19), 'Office');
        const gym = event('gym', at(29), at(30), 'Gym');
        expect(trips([office, gym], { rangeStart: MON, rangeEnd: MON + 2 * DAY })).toEqual([]);
      });

      it('has no trip a week later either', () => {
        const gym = event('gym', at(16), at(17), 'Gym');
        const home = event('home', at(7 * 24 + 8), at(7 * 24 + 9), 'Home');
        expect(trips([gym, home], { rangeStart: MON, rangeEnd: MON + 8 * DAY })).toEqual([]);
      });

      it("counts the day in the person's zone: 23:30 and 00:30 local are different days", () => {
        // 21:30Z and 22:30Z on Monday: one UTC day, but Zagreb's midnight falls between them.
        const late = event('late', at(21.5), at(21.75), 'Office');
        const after = event('after', at(22.5), at(23), 'Gym');
        expect(trips([late, after], { rangeStart: MON, rangeEnd: MON + 2 * DAY })).toEqual([]);
      });

      it('has no trip across the DST night, and trips again later that day', () => {
        // Saturday 28 March 2026, 21:00 CET; Sunday 29 March, 09:00 and 11:00 CEST.
        const saturday = event(
          'sat',
          Date.UTC(2026, 2, 28, 20),
          Date.UTC(2026, 2, 28, 21),
          'Office',
        );
        const morning = event('am', Date.UTC(2026, 2, 29, 7), Date.UTC(2026, 2, 29, 8), 'Gym');
        const noon = event('noon', Date.UTC(2026, 2, 29, 9), Date.UTC(2026, 2, 29, 10), 'Office');
        const range = { rangeStart: Date.UTC(2026, 2, 28), rangeEnd: Date.UTC(2026, 2, 30) };
        expect(trips([saturday, morning, noon], range)).toEqual([
          {
            startMs: Date.UTC(2026, 2, 29, 8, 30),
            endMs: Date.UTC(2026, 2, 29, 9),
            reason: 'travel',
          },
        ]);
      });
    });

    it('takes the whole gap when the gap is shorter than the trip, never the meeting', () => {
      const { removed, free } = computeTrueFreeTime(
        [event('a', at(10), at(11), 'Ilica 1'), event('b', at(11.25), at(12), 'Vukovarska 58')],
        monday,
        options,
      );
      expect(removed.filter((x) => x.reason === 'travel')).toEqual([
        { startMs: at(11), endMs: at(11.25), reason: 'travel' },
      ]);
      expect(free).toEqual([
        { startMs: at(0), endMs: at(10) },
        { startMs: at(12), endMs: at(24) },
      ]);
    });
  });

  describe('recovery', () => {
    const options: FreeTimeOptions = {
      timeZone: 'UTC',
      recovery: { afterBusyMinutes: 180, restMinutes: 30 },
    };

    it('rests after a run of back-to-back busy time at least as long as the rule says', () => {
      const { removed } = computeTrueFreeTime(
        [event('a', at(9), at(10)), event('b', at(10), at(11.5)), event('c', at(11), at(12))],
        monday,
        options,
      );
      expect(removed.filter((x) => x.reason === 'recovery')).toEqual([
        { startMs: at(12), endMs: at(12.5), reason: 'recovery' },
      ]);
    });

    it('does not rest after a shorter run', () => {
      const { removed } = computeTrueFreeTime(
        [event('a', at(9), at(10)), event('b', at(10.25), at(12))],
        monday,
        options,
      );
      expect(removed.some((x) => x.reason === 'recovery')).toBe(false);
    });
  });

  it('refuses negative or non-finite minutes, and an empty range', () => {
    const run = (options: Partial<FreeTimeOptions>) => () =>
      computeTrueFreeTime([], monday, { timeZone: 'UTC', ...options });
    expect(run({ bufferMinutes: -1 })).toThrow(RangeError);
    expect(run({ travelMinutes: Number.NaN })).toThrow(RangeError);
    expect(run({ recovery: { afterBusyMinutes: 0, restMinutes: 10 } })).toThrow(RangeError);
    expect(run({ recovery: { afterBusyMinutes: 60, restMinutes: -5 } })).toThrow(RangeError);
    expect(() =>
      computeTrueFreeTime([], { rangeStart: MON, rangeEnd: MON }, { timeZone: 'UTC' }),
    ).toThrow(RangeError);
  });

  it('property: free and removed partition the range; busy is exactly the busy time', () => {
    const places = ['Ilica 1', 'Vukovarska 58', null];
    const zones = ['UTC', 'Europe/Zagreb', 'America/New_York', 'Australia/Lord_Howe'];
    for (let seed = 1; seed <= 150; seed++) {
      const random = prng(seed);
      const int = (n: number) => Math.floor(random() * n);
      const rangeStart = Date.UTC(2026, 9, 20 + int(10), int(24));
      const range = { rangeStart, rangeEnd: rangeStart + DAY + int(3 * DAY) };
      const events = Array.from({ length: int(12) }, (_, i) => {
        const start = rangeStart - 6 * HOUR + int((4 * DAY) / MINUTE) * MINUTE;
        return event(
          `e${i}`,
          start,
          start + int(4 * 60) * MINUTE,
          places[int(3)],
          (['busy', 'busy', 'free', 'tentative'] as const)[int(4)],
          random() < 0.1,
        );
      });
      const options: FreeTimeOptions = {
        timeZone: zones[int(zones.length)]!,
        workingHours: random() < 0.7 ? weekdays : undefined,
        bufferMinutes: int(30),
        travelMinutes: int(60),
        recovery:
          random() < 0.5 ? { afterBusyMinutes: 60 + int(180), restMinutes: int(45) } : undefined,
      };
      const { free, removed } = computeTrueFreeTime(events, range, options);

      const all: Interval[] = [...free, ...removed].sort((a, b) => a.startMs - b.startMs);
      expect(all[0]?.startMs, `seed ${seed}`).toBe(range.rangeStart);
      expect(all.at(-1)?.endMs, `seed ${seed}`).toBe(range.rangeEnd);
      all.forEach((piece, i) => {
        expect(piece.startMs).toBeLessThan(piece.endMs);
        if (i > 0) expect(piece.startMs, `seed ${seed}`).toBe(all[i - 1]!.endMs);
      });
      const busy = removed
        .filter((x) => x.reason === 'busy')
        .map(({ startMs, endMs }) => ({ startMs, endMs }));
      expect(busy, `seed ${seed}`).toEqual(computeBusyIntervals(events, range));
    }
  });

  it('property: with nothing declared, true free time is plain free time', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const random = prng(seed);
      const events = Array.from({ length: Math.floor(random() * 10) }, (_, i) => {
        const start = MON + Math.floor(random() * DAY);
        return event(`e${i}`, start, start + Math.floor(random() * 3 * HOUR), 'x');
      });
      const plain = computeFreeIntervals(computeBusyIntervals(events, monday), monday);
      expect(computeTrueFreeTime(events, monday, { timeZone: 'UTC' }).free).toEqual(plain);
    }
  });
});

describe('findFreeSlots', () => {
  const free = [
    { startMs: at(9), endMs: at(9.5) },
    { startMs: at(10), endMs: at(12) },
    { startMs: at(14), endMs: at(17) },
  ];

  it('keeps the free intervals that hold the duration, earliest first', () => {
    expect(findFreeSlots(free, 60)).toEqual([
      { startMs: at(10), endMs: at(12) },
      { startMs: at(14), endMs: at(17) },
    ]);
  });

  it('looks only inside the given range', () => {
    expect(findFreeSlots(free, 60, { rangeStart: at(11.25), rangeEnd: at(15.5) })).toEqual([
      { startMs: at(14), endMs: at(15.5) }, // 11:15–12:00 is too short once clipped
    ]);
  });

  it('refuses a duration that is not positive', () => {
    expect(() => findFreeSlots(free, 0)).toThrow(RangeError);
  });
});

describe('freeTimePreferences', () => {
  it('avoids everything removed except busy time, which belongs in Participant.busy', () => {
    const result = computeTrueFreeTime([event('a', at(10), at(11))], monday, {
      timeZone: 'UTC',
      workingHours: weekdays,
      bufferMinutes: 15,
    });
    expect(freeTimePreferences(result)).toEqual([
      { startMs: at(0), endMs: at(9), score: -1 },
      { startMs: at(9.75), endMs: at(10), score: -1 },
      { startMs: at(11), endMs: at(11.25), score: -1 },
      { startMs: at(17), endMs: at(24), score: -1 },
    ]);
  });

  it('merges touching pieces of different reasons, and takes a weight', () => {
    // A buffer after the first meeting (11:00–11:15) meets the trip to the second (11:15–12:00).
    const result = computeTrueFreeTime(
      [event('a', at(10), at(11), 'Ilica 1'), event('b', at(12), at(13), 'Vukovarska 58')],
      monday,
      { timeZone: 'UTC', bufferMinutes: 15, travelMinutes: 45 },
    );
    expect(freeTimePreferences(result, -3)).toEqual([
      { startMs: at(9.75), endMs: at(10), score: -3 },
      { startMs: at(11), endMs: at(12), score: -3 },
      { startMs: at(13), endMs: at(13.25), score: -3 },
    ]);
  });

  it('refuses a score that would prefer rather than avoid', () => {
    const result = computeTrueFreeTime([], monday, { timeZone: 'UTC' });
    expect(() => freeTimePreferences(result, 0)).toThrow(RangeError);
  });
});
