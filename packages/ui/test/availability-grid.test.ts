import { describe, expect, it } from 'vitest';
import {
  busySummary,
  decodeSlots,
  encodeSlots,
  layoutAvailability,
  markCell,
  paintCell,
  toggleCell,
  toggleDay,
  toggleMarkCell,
  toggleMarkDay,
  type AvailabilityLink,
} from '../src/availability/availability-grid';

/** Mon 5 – Fri 9 October 2026 in Zagreb (UTC+2), 08:00–12:00 each day. */
const link: AvailabilityLink = {
  jobName: 'Exam week',
  horizon: { start: '2026-10-04T22:00:00Z', end: '2026-10-09T22:00:00Z', tz: 'Europe/Zagreb' },
  window: { start: '08:00', end: '12:00' },
  slotMinutes: 30,
};
const BEFORE = Date.parse('2026-10-01T00:00:00Z');

describe('layoutAvailability', () => {
  it('offers only the window, one row per slot, one column per day', () => {
    const layout = layoutAvailability(link, 'Europe/Zagreb', 1, BEFORE);
    expect(layout.slotCount).toBe(5 * 48);
    expect(layout.rows).toEqual([480, 510, 540, 570, 600, 630, 660, 690]);
    expect(layout.weeks).toHaveLength(1);
    expect(layout.weeks[0]!.days.map((d) => d.key)).toEqual([
      '2026-10-05',
      '2026-10-06',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
    ]);
    // 08:00 Zagreb on the first day is slot 16 from local midnight.
    expect(layout.weeks[0]!.days[0]!.cells.get(480)).toEqual({ slots: [16], past: false });
    expect(layout.weeks[0]!.days[0]!.cells.get(690)).toEqual({ slots: [23], past: false });
    expect(layout.weeks[0]!.days[0]!.cells.has(720)).toBe(false);
  });

  it("draws the window in the viewer's own zone", () => {
    const layout = layoutAvailability(link, 'Europe/London', 1, BEFORE);
    expect(layout.rows[0]).toBe(420); // 08:00 Zagreb is 07:00 London
    expect(layout.rows.at(-1)).toBe(630);
  });

  it('splits a window that crosses the viewer’s midnight across two days', () => {
    // 08:00–12:00 Zagreb is 15:00–19:00 in Tokyo: no crossing. Use Honolulu (UTC−10): 20:00–00:00.
    const layout = layoutAvailability(
      { ...link, window: { start: '08:00', end: '13:00' } },
      'Pacific/Honolulu',
      1,
      BEFORE,
    );
    // 12:00–13:00 Zagreb is 00:00–01:00 the next Honolulu day.
    expect(layout.rows).toContain(0);
    expect(layout.rows).toContain(1200);
    const days = layout.weeks.flatMap((w) => w.days.map((d) => d.key));
    expect(days[0]).toBe('2026-10-04');
    expect(days.at(-1)).toBe('2026-10-09');
  });

  it('pages a long horizon by the week the viewer starts on', () => {
    const twoWeeks = { ...link, horizon: { ...link.horizon, end: '2026-10-18T22:00:00Z' } };
    const monday = layoutAvailability(twoWeeks, 'Europe/Zagreb', 1, BEFORE);
    expect(monday.weeks.map((w) => w.days.length)).toEqual([7, 7]);
    const sunday = layoutAvailability(twoWeeks, 'Europe/Zagreb', 0, BEFORE);
    // Sun 4 Oct is outside the horizon, so the first Sunday week holds Mon 5 – Sat 10.
    expect(sunday.weeks.map((w) => w.days.length)).toEqual([6, 7, 1]);
    expect(sunday.weeks[2]!.days[0]!.key).toBe('2026-10-18');
  });

  it('marks slots that have already begun as past', () => {
    const now = Date.parse('2026-10-05T07:15:00Z'); // 09:15 Zagreb, Monday
    const day = layoutAvailability(link, 'Europe/Zagreb', 1, now).weeks[0]!.days[0]!;
    expect(day.cells.get(510)!.past).toBe(true);
    expect(day.cells.get(540)!.past).toBe(true); // 09:00–09:30 has begun
    expect(day.cells.get(570)!.past).toBe(false);
  });

  it('keeps both slots of a repeated hour in one cell on a fall-back night', () => {
    const night: AvailabilityLink = {
      ...link,
      horizon: { start: '2026-10-24T22:00:00Z', end: '2026-10-25T23:00:00Z', tz: 'Europe/Zagreb' },
      window: { start: '02:00', end: '03:00' },
    };
    const day = layoutAvailability(night, 'Europe/Zagreb', 1, BEFORE).weeks[0]!.days[0]!;
    // 02:00–03:00 happens twice on 25 October: four slots in two rows.
    expect(day.cells.get(120)!.slots).toHaveLength(2);
    expect(day.cells.get(150)!.slots).toHaveLength(2);
  });
});

describe('the bitmap', () => {
  it('sets bit i from the most significant end, 1 = busy, padded to whole bytes', () => {
    expect(encodeSlots(new Set([0, 9]), 16)).toBe(
      btoa(String.fromCharCode(0b10000000, 0b01000000)),
    );
    expect(encodeSlots(new Set(), 10)).toBe(btoa('\0\0'));
  });

  it('round-trips and ignores bits past the slot count', () => {
    const busy = new Set([16, 17, 23, 239]);
    expect(decodeSlots(encodeSlots(busy, 240), 240)).toEqual(busy);
    expect(decodeSlots(btoa('\xff'), 3)).toEqual(new Set([0, 1, 2]));
  });
});

describe('marking', () => {
  const layout = layoutAvailability(link, 'Europe/Zagreb', 1, BEFORE);
  const monday = layout.weeks[0]!.days[0]!;
  const cell = monday.cells.get(480)!;

  it('toggles a cell and paints one to a chosen state', () => {
    const once = toggleCell(new Set(), cell);
    expect(once).toEqual(new Set([16]));
    expect(toggleCell(once, cell)).toEqual(new Set());
    expect(paintCell(once, cell, true)).toBe(once);
    expect(paintCell(once, cell, false)).toEqual(new Set());
  });

  it('marks a whole day busy, or clears it once it is all busy', () => {
    const all = toggleDay(new Set([16]), monday);
    expect(all).toEqual(new Set([16, 17, 18, 19, 20, 21, 22, 23]));
    expect(toggleDay(all, monday)).toEqual(new Set());
  });

  it('leaves past cells alone when marking a day', () => {
    const now = Date.parse('2026-10-05T07:15:00Z');
    const live = layoutAvailability(link, 'Europe/Zagreb', 1, now).weeks[0]!.days[0]!;
    expect(toggleDay(new Set(), live)).toEqual(new Set([19, 20, 21, 22, 23]));
  });
});

describe('marking rather not (#383)', () => {
  const layout = layoutAvailability(link, 'Europe/Zagreb', 1, BEFORE);
  const monday = layout.weeks[0]!.days[0]!;
  const cell = monday.cells.get(480)!;
  const none = { busy: new Set<number>(), avoid: new Set<number>() };

  it('toggles a cell rather not, and back to free', () => {
    const once = toggleMarkCell(none, cell, 'avoid');
    expect(once).toEqual({ busy: new Set(), avoid: new Set([16]) });
    expect(toggleMarkCell(once, cell, 'avoid')).toEqual(none);
  });

  it('turns a busy cell rather not, and a rather-not cell busy: one mark a cell', () => {
    const busy = { busy: new Set([16]), avoid: new Set<number>() };
    expect(toggleMarkCell(busy, cell, 'avoid')).toEqual({ busy: new Set(), avoid: new Set([16]) });
    const avoided = { busy: new Set<number>(), avoid: new Set([16]) };
    expect(toggleMarkCell(avoided, cell, 'busy')).toEqual({
      busy: new Set([16]),
      avoid: new Set(),
    });
  });

  it('hands back the same marks when painting changes nothing', () => {
    const avoided = { busy: new Set<number>(), avoid: new Set([16]) };
    expect(markCell(avoided, cell, 'avoid', true)).toBe(avoided);
    expect(markCell(none, cell, 'avoid', false)).toBe(none);
  });

  it('marks a whole day rather not, or clears it once it all is', () => {
    const all = toggleMarkDay({ busy: new Set([16]), avoid: new Set<number>() }, monday, 'avoid');
    expect(all).toEqual({ busy: new Set(), avoid: new Set([16, 17, 18, 19, 20, 21, 22, 23]) });
    expect(toggleMarkDay(all, monday, 'avoid')).toEqual(none);
  });
});

describe('busySummary', () => {
  const layout = layoutAvailability(link, 'Europe/Zagreb', 1, BEFORE);

  it('counts busy time and the days it falls on', () => {
    expect(busySummary(new Set([16, 17, 18, 64]), layout)).toEqual({ minutes: 120, days: 2 });
    expect(busySummary(new Set(), layout)).toEqual({ minutes: 0, days: 0 });
  });

  it('ignores bits outside the window', () => {
    expect(busySummary(new Set([0, 1]), layout)).toEqual({ minutes: 0, days: 0 });
  });
});
