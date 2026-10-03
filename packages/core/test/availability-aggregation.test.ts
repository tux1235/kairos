import { describe, expect, it } from 'vitest';
import {
  aggregateAvailability,
  closedTime,
  decodeSlotBitmap,
  isSlotOffered,
  slotCount,
  slotsToBusy,
  unionIntervals,
} from '../src/index.js';
import type { Interval, SlotGrid } from '../src/index.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** #457's wire format, written independently of the decoder: MSB first, padded to bytes, base64. */
function encode(busy: Iterable<number>, count: number): string {
  const bytes = new Uint8Array(Math.ceil(count / 8));
  for (const index of busy) bytes[index >> 3]! |= 0x80 >> (index & 7);
  return Buffer.from(bytes).toString('base64');
}

function covers(intervals: readonly Interval[], t: number): boolean {
  return intervals.some((interval) => interval.startMs <= t && t < interval.endMs);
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

const ZONES = [
  'UTC',
  'Europe/Zagreb',
  'America/New_York',
  'Asia/Kathmandu', // +05:45: slots never start on a wall-clock half hour
  'Australia/Lord_Howe', // a 30-minute DST shift
];

/** A grid across a DST change in one of ZONES, sometimes with a ragged tail and no window. */
function randomGrid(random: () => number): SlotGrid {
  const int = (n: number) => Math.floor(random() * n);
  const slotMinutes = [15, 30, 60][int(3)]!;
  const startMs = Date.UTC(2026, 9, 20 + int(10), int(24), int(4) * 15);
  const endMs = startMs + int(4 * DAY) + int(90) * MINUTE + HOUR;
  const timeZone = ZONES[int(ZONES.length)]!;
  if (random() < 0.2) return { startMs, endMs, timeZone, slotMinutes };
  const from = int(23 * 4) * 15;
  const to = Math.min(24 * 60, from + 15 + int(24 * 60 - from));
  const clock = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { startMs, endMs, timeZone, slotMinutes, window: { start: clock(from), end: clock(to) } };
}

describe('unionIntervals', () => {
  const range = { rangeStart: 0, rangeEnd: 10 * HOUR };

  it('merges overlapping and touching intervals, in any input order', () => {
    expect(
      unionIntervals(
        [
          { startMs: 5 * HOUR, endMs: 6 * HOUR },
          { startMs: HOUR, endMs: 3 * HOUR },
          { startMs: 2 * HOUR, endMs: 4 * HOUR },
          { startMs: 4 * HOUR, endMs: 5 * HOUR },
          { startMs: 8 * HOUR, endMs: 9 * HOUR },
        ],
        range,
      ),
    ).toEqual([
      { startMs: HOUR, endMs: 6 * HOUR },
      { startMs: 8 * HOUR, endMs: 9 * HOUR },
    ]);
  });

  it('clips to the range and drops what falls outside it or is empty', () => {
    expect(
      unionIntervals(
        [
          { startMs: -2 * HOUR, endMs: HOUR },
          { startMs: 9 * HOUR, endMs: 12 * HOUR },
          { startMs: 11 * HOUR, endMs: 12 * HOUR },
          { startMs: 3 * HOUR, endMs: 3 * HOUR },
        ],
        range,
      ),
    ).toEqual([
      { startMs: 0, endMs: HOUR },
      { startMs: 9 * HOUR, endMs: 10 * HOUR },
    ]);
  });

  it('refuses an interval that ends before it starts, and an empty range', () => {
    expect(() => unionIntervals([{ startMs: 2, endMs: 1 }], range)).toThrow(RangeError);
    expect(() => unionIntervals([], { rangeStart: 1, rangeEnd: 1 })).toThrow(RangeError);
  });

  it('property: sorted, disjoint, untouching, inside the range, covering exactly the inputs', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = prng(seed);
      const inputs = Array.from({ length: Math.floor(random() * 12) }, () => {
        const a = Math.floor(random() * 14 * HOUR) - 2 * HOUR;
        return { startMs: a, endMs: a + Math.floor(random() * 3 * HOUR) };
      });
      const result = unionIntervals(inputs, range);

      result.forEach((interval, i) => {
        expect(interval.startMs).toBeLessThan(interval.endMs);
        expect(interval.startMs).toBeGreaterThanOrEqual(range.rangeStart);
        expect(interval.endMs).toBeLessThanOrEqual(range.rangeEnd);
        if (i > 0) expect(interval.startMs).toBeGreaterThan(result[i - 1]!.endMs);
      });
      const probes = inputs.flatMap((x) => [x.startMs - 1, x.startMs, x.endMs - 1, x.endMs]);
      for (const t of probes.filter((p) => p >= range.rangeStart && p < range.rangeEnd)) {
        expect(covers(result, t), `seed ${seed}, t ${t}`).toBe(covers(inputs, t));
      }
    }
  });
});

describe('the slot grid (#457)', () => {
  const grid: SlotGrid = {
    startMs: Date.UTC(2026, 5, 1),
    endMs: Date.UTC(2026, 5, 1) + DAY,
    timeZone: 'UTC',
    slotMinutes: 30,
    window: { start: '08:00', end: '20:00' },
  };

  it('counts whole slots only — a ragged tail is no slot', () => {
    expect(slotCount(grid)).toBe(48);
    expect(slotCount({ ...grid, endMs: grid.startMs + 100 * MINUTE })).toBe(3);
  });

  it('offers a slot only when it lies wholly inside the window', () => {
    expect(isSlotOffered(grid, 15)).toBe(false); // 07:30
    expect(isSlotOffered(grid, 16)).toBe(true); // 08:00
    expect(isSlotOffered(grid, 39)).toBe(true); // 19:30–20:00
    expect(isSlotOffered(grid, 40)).toBe(false); // 20:00
    expect(isSlotOffered({ ...grid, window: { start: '08:15', end: '20:00' } }, 16)).toBe(false);
  });

  it('lets a window end at 24:00, and offers the whole day without one', () => {
    expect(isSlotOffered({ ...grid, window: { start: '00:00', end: '24:00' } }, 47)).toBe(true);
    const open = { ...grid, window: undefined };
    expect(isSlotOffered(open, 0)).toBe(true);
    expect(isSlotOffered(open, 47)).toBe(true);
  });

  it('refuses a malformed grid', () => {
    const bad = (patch: Partial<SlotGrid>) => () => slotCount({ ...grid, ...patch });
    expect(bad({ endMs: grid.startMs })).toThrow(RangeError);
    expect(bad({ slotMinutes: 0 })).toThrow(RangeError);
    expect(bad({ slotMinutes: 7.5 })).toThrow(RangeError);
    expect(bad({ window: { start: '20:00', end: '08:00' } })).toThrow(RangeError);
    expect(bad({ window: { start: '08:00', end: '08:00' } })).toThrow(RangeError);
    expect(bad({ window: { start: '8:00', end: '20:00' } })).toThrow(RangeError);
    expect(bad({ window: { start: '08:00', end: '24:30' } })).toThrow(RangeError);
    expect(bad({ window: { start: '08:60', end: '20:00' } })).toThrow(RangeError);
    expect(() => isSlotOffered(grid, 48)).toThrow(RangeError);
    expect(() => isSlotOffered(grid, -1)).toThrow(RangeError);
  });

  it('decodes the bitmap, most significant bit first', () => {
    expect(decodeSlotBitmap(grid, encode([0, 7, 8, 47], 48))).toEqual(new Set([0, 7, 8, 47]));
    expect(decodeSlotBitmap({ ...grid, endMs: grid.startMs + 5 * 30 * MINUTE }, 'hA==')).toEqual(
      new Set([0]), // 0b10000100: bit 5 lies past the 5 slots, in the byte's padding: ignored
    );
  });

  it('refuses a bitmap of the wrong length or not base64', () => {
    expect(() => decodeSlotBitmap(grid, encode([], 40))).toThrow(RangeError);
    expect(() => decodeSlotBitmap(grid, encode([], 56))).toThrow(RangeError);
    expect(() => decodeSlotBitmap(grid, 'AAAAAAA')).toThrow(RangeError);
    expect(() => decodeSlotBitmap(grid, 'AAAA!AAA')).toThrow(RangeError);
    expect(() => decodeSlotBitmap(grid, 'AA=AAAAA')).toThrow(RangeError);
  });

  it('round-trips every bitmap length and padding', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const random = prng(seed);
      const count = 1 + Math.floor(random() * 300);
      const busy = new Set(
        Array.from({ length: Math.floor(random() * count) }, () => Math.floor(random() * count)),
      );
      const sized = { ...grid, endMs: grid.startMs + count * 30 * MINUTE, window: undefined };
      expect(decodeSlotBitmap(sized, encode(busy, count))).toEqual(busy);
    }
  });

  it('turns marked slots into merged busy intervals', () => {
    expect(slotsToBusy(grid, new Set([16, 17, 19]))).toEqual([
      { startMs: grid.startMs + 8 * HOUR, endMs: grid.startMs + 9 * HOUR },
      { startMs: grid.startMs + 9.5 * HOUR, endMs: grid.startMs + 10 * HOUR },
    ]);
  });

  it('ignores marked slots the window never offered — they mean nothing', () => {
    expect(slotsToBusy(grid, new Set([0, 47, 99]))).toEqual([]);
  });

  it('closes the time outside the window, and a ragged tail', () => {
    const ragged = { ...grid, endMs: grid.startMs + DAY + 20 * MINUTE };
    expect(closedTime(ragged)).toEqual([
      { startMs: grid.startMs, endMs: grid.startMs + 8 * HOUR },
      { startMs: grid.startMs + 20 * HOUR, endMs: ragged.endMs },
    ]);
    const open = { ...grid, window: undefined };
    expect(closedTime(open)).toEqual([]);
  });
});

describe('a week crossing the October DST change, Europe/Zagreb', () => {
  // Thursday 22 Oct 00:00 CEST (+02:00) to Thursday 29 Oct 00:00 CET (+01:00): 7 days and an hour.
  const grid: SlotGrid = {
    startMs: Date.UTC(2026, 9, 21, 22),
    endMs: Date.UTC(2026, 9, 28, 23),
    timeZone: 'Europe/Zagreb',
    slotMinutes: 30,
    window: { start: '08:00', end: '20:00' },
  };

  it('has the extra hour in it', () => {
    expect(slotCount(grid)).toBe(7 * 48 + 2);
  });

  it('turns Tuesday 09:00–11:00, after the change, into one interval at the right instants', () => {
    // 27 Oct 09:00 CET is 08:00Z: 5 days and 10 real hours after the start, slot 260 — not the
    // 258 that counting 48 slots a day would give.
    const tuesday = [260, 261, 262, 263];
    expect(tuesday.every((slot) => isSlotOffered(grid, slot))).toBe(true);
    const [person] = aggregateAvailability(grid, [
      { id: 'ana', responses: [encode(tuesday, 338)] },
    ]);
    const busy = person!.busy.filter((x) => x.startMs >= Date.UTC(2026, 9, 27));
    expect(busy[0]).toEqual({
      startMs: Date.UTC(2026, 9, 27, 8),
      endMs: Date.UTC(2026, 9, 27, 10),
    });
  });

  it('closes Saturday 20:00 CEST to Sunday 08:00 CET: 13 real hours', () => {
    expect(closedTime(grid)).toContainEqual({
      startMs: Date.UTC(2026, 9, 24, 18),
      endMs: Date.UTC(2026, 9, 25, 7),
    });
  });
});

describe('aggregateAvailability', () => {
  const grid: SlotGrid = {
    startMs: Date.UTC(2026, 5, 1),
    endMs: Date.UTC(2026, 5, 2),
    timeZone: 'UTC',
    slotMinutes: 30,
    window: { start: '08:00', end: '20:00' },
  };
  const at = (hours: number) => grid.startMs + hours * HOUR;
  const closed = [
    { startMs: at(0), endMs: at(8) },
    { startMs: at(20), endMs: at(24) },
  ];

  it('unions a link response with shared free/busy, clipped to the horizon', () => {
    const [person] = aggregateAvailability(grid, [
      {
        id: 'ana',
        responses: [encode([20, 21], 48)], // 10:00–11:00
        freeBusy: [
          { startMs: at(10.5), endMs: at(12) },
          { startMs: at(23), endMs: at(30) },
        ],
      },
    ]);
    expect(person).toEqual({
      id: 'ana',
      answered: true,
      busy: [
        { startMs: at(0), endMs: at(8) },
        { startMs: at(10), endMs: at(12) },
        { startMs: at(20), endMs: at(24) },
      ],
    });
  });

  it('unions several responses from one person', () => {
    const [person] = aggregateAvailability(grid, [
      { id: 'ana', responses: [encode([16], 48), encode([39], 48)] },
    ]);
    expect(person!.busy).toEqual([
      { startMs: at(0), endMs: at(8.5) },
      { startMs: at(19.5), endMs: at(24) },
    ]);
  });

  it('says a person who gave nothing has not answered: free throughout the window', () => {
    expect(aggregateAvailability(grid, [{ id: 'bo' }, { id: 'cy', responses: [] }])).toEqual([
      { id: 'bo', answered: false, busy: closed },
      { id: 'cy', answered: false, busy: closed },
    ]);
  });

  it('counts shared free/busy with nothing busy as an answer', () => {
    expect(aggregateAvailability(grid, [{ id: 'di', freeBusy: [] }])).toEqual([
      { id: 'di', answered: true, busy: closed },
    ]);
  });

  it('keeps the input order', () => {
    const ids = aggregateAvailability(grid, [{ id: 'z' }, { id: 'a' }, { id: 'm' }]).map(
      (p) => p.id,
    );
    expect(ids).toEqual(['z', 'a', 'm']);
  });

  it('refuses a response of the wrong length', () => {
    expect(() => aggregateAvailability(grid, [{ id: 'ana', responses: [encode([], 8)] }])).toThrow(
      RangeError,
    );
  });

  it('property: a moment is busy iff it is closed, or marked in an offered slot, or shared busy', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const random = prng(seed);
      const g = randomGrid(random);
      const count = slotCount(g);
      const responses = Array.from({ length: Math.floor(random() * 3) }, () =>
        encode(
          Array.from({ length: Math.floor(random() * count) }, () => Math.floor(random() * count)),
          count,
        ),
      );
      const freeBusy = Array.from({ length: Math.floor(random() * 4) }, () => {
        const a = g.startMs + Math.floor((random() * 1.2 - 0.1) * (g.endMs - g.startMs));
        return { startMs: a, endMs: a + Math.floor(random() * 6 * HOUR) };
      });
      const [person] = aggregateAvailability(g, [{ id: 'p', responses, freeBusy }]);
      const marked = new Set(responses.flatMap((r) => [...decodeSlotBitmap(g, r)]));
      const slotMs = g.slotMinutes * MINUTE;

      for (let index = 0; index < count; index++) {
        const t = g.startMs + index * slotMs + Math.floor(random() * slotMs);
        const expected = !isSlotOffered(g, index) || marked.has(index) || covers(freeBusy, t);
        expect(covers(person!.busy, t), `seed ${seed}, slot ${index}`).toBe(expected);
      }
      // The ragged tail is never offered.
      if (g.startMs + count * slotMs < g.endMs)
        expect(covers(person!.busy, g.endMs - 1)).toBe(true);
      expect(person!.busy.every((x) => x.startMs >= g.startMs && x.endMs <= g.endMs)).toBe(true);
    }
  });

  it('property: order and repetition of sources never change the answer', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const random = prng(seed);
      const g = randomGrid(random);
      const count = slotCount(g);
      const responses = [0, 1, 2].map(() =>
        encode(
          Array.from({ length: Math.floor(random() * 10) }, () => Math.floor(random() * count)),
          count,
        ),
      );
      const freeBusy = [0, 1, 2].map(() => {
        const a = g.startMs + Math.floor(random() * (g.endMs - g.startMs));
        return { startMs: a, endMs: a + HOUR };
      });
      const [forward] = aggregateAvailability(g, [{ id: 'p', responses, freeBusy }]);
      const [backward] = aggregateAvailability(g, [
        {
          id: 'p',
          responses: [...responses, responses[0]!].reverse(),
          freeBusy: [...freeBusy].reverse(),
        },
      ]);
      expect(backward, `seed ${seed}`).toEqual(forward);
    }
  });
});
