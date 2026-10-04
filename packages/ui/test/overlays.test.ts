/**
 * Overlays as the builders see them (D-3, #470): somebody else's schedule kept apart from the
 * person's own — its own lane on the time grid, one summary per day in a month cell and an agenda
 * day — and a touch beside a lane resolved honestly.
 */
import { describe, expect, it } from 'vitest';
import { buildAgenda } from '../src/calendar/agenda';
import { buildMonthGrid } from '../src/calendar/month-grid';
import type { GridEvent } from '../src/calendar/month-grid';
import {
  compareOverlays,
  overlayDayLabel,
  overlayDayTitle,
  splitOverlays,
} from '../src/calendar/overlays';
import type { Overlay } from '../src/calendar/overlays';
import { buildTimeGrid } from '../src/calendar/time-grid';
import { hitColumn } from '../src/calendar/time-grid-hit';
import { trackLanes } from '../src/calendar/TimeGridView';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Local Zagreb midnight, Monday 14 September 2026 (CEST). */
const MON = Date.UTC(2026, 8, 13, 22);

const SCHOOL: Overlay = { id: 'school', name: 'Gimnazija', colour: '#0D9488' };
const ROTA: Overlay = { id: 'rota', name: 'Rota', colour: '#DB2777' };
const HOLIDAYS: Overlay = { id: 'holidays', name: 'Holidays', colour: '#B7791F' };

function event(partial: Partial<GridEvent> & Pick<GridEvent, 'id'>): GridEvent {
  const startMs = partial.startMs ?? MON + 9 * HOUR;
  return {
    title: partial.id,
    allDay: false,
    colour: partial.overlay?.colour ?? '#3B82F6',
    endMs: startMs + HOUR,
    ...partial,
    startMs,
  };
}

function lesson(id: string, hour: number, day = 0, overlay = SCHOOL): GridEvent {
  return event({ id, overlay, startMs: MON + day * 24 * HOUR + hour * HOUR });
}

const options = { minBlockMinutes: 15, minTouchMinutes: 40 };

describe('splitting a day', () => {
  it('keeps the person’s own apart, and each overlay together, in the order given', () => {
    const { own, overlays } = splitOverlays([
      lesson('maths', 8),
      event({ id: 'standup' }),
      lesson('shift', 9, 0, ROTA),
      lesson('physics', 10),
    ]);

    expect(own.map((it) => it.id)).toEqual(['standup']);
    expect(overlays.map((it) => it.overlay.id)).toEqual(['school', 'rota']);
    expect(overlays[0]!.events.map((it) => it.id)).toEqual(['maths', 'physics']);
  });

  it('orders overlays by name, so a track keeps its place from day to day', () => {
    expect([ROTA, HOLIDAYS, SCHOOL].sort(compareOverlays).map((it) => it.name)).toEqual([
      'Gimnazija',
      'Holidays',
      'Rota',
    ]);
  });

  it('reads one event as itself and several as the overlay', () => {
    const one = { overlay: HOLIDAYS, events: [event({ id: 'x', title: 'Christmas Day' })] };
    const seven = { overlay: SCHOOL, events: [1, 2, 3].map((n) => lesson('l' + n, 7 + n)) };

    expect(overlayDayTitle(one)).toBe('Christmas Day');
    expect(overlayDayLabel(one)).toBe('Holidays: Christmas Day');
    expect(overlayDayTitle(seven)).toBe('Gimnazija');
    expect(overlayDayLabel(seven)).toBe('Gimnazija: 3 events');
  });
});

describe('the time grid’s tracks', () => {
  it('gives an overlay a lane of its own, so a lesson never narrows the person’s own event', () => {
    const grid = buildTimeGrid({
      start: '2026-09-14',
      dayCount: 1,
      timeZone: ZAGREB,
      events: [event({ id: 'standup' }), lesson('maths', 9)],
    });
    const column = grid.columns[0]!;

    expect(grid.tracks).toEqual([SCHOOL]);
    expect(column.timed.map((it) => [it.event.id, it.columnCount])).toEqual([['standup', 1]]);
    expect(column.tracks[0]!.map((it) => it.event.id)).toEqual(['maths']);
  });

  it('keeps every lane in every column, empty where the overlay has nothing that day', () => {
    const grid = buildTimeGrid({
      start: '2026-09-14',
      dayCount: 2,
      timeZone: ZAGREB,
      events: [lesson('maths', 9, 0), lesson('shift', 9, 1, ROTA)],
    });

    expect(grid.tracks.map((it) => it.id)).toEqual(['school', 'rota']);
    expect(grid.columns.map((column) => column.tracks.map((it) => it.length))).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  it('gives an overlay of only all-day events no lane, and puts its day after the person’s own', () => {
    const grid = buildTimeGrid({
      start: '2026-09-14',
      dayCount: 1,
      timeZone: ZAGREB,
      events: [
        event({
          id: 'holiday',
          overlay: HOLIDAYS,
          allDay: true,
          startMs: MON,
          endMs: MON + 24 * HOUR,
        }),
        event({ id: 'trip', allDay: true, startMs: MON, endMs: MON + 24 * HOUR }),
      ],
    });

    expect(grid.tracks).toEqual([]);
    expect(grid.columns[0]!.allDay.map((it) => it.id)).toEqual(['trip', 'holiday']);
  });

  it('lays out a track’s own overlaps within the track', () => {
    const grid = buildTimeGrid({
      start: '2026-09-14',
      dayCount: 1,
      timeZone: ZAGREB,
      events: [lesson('a', 9), lesson('b', 9)],
    });

    expect(grid.columns[0]!.tracks[0]!.map((it) => [it.column, it.columnCount])).toEqual([
      [0, 2],
      [1, 2],
    ]);
  });
});

describe('the lanes a column gives', () => {
  it('titles one or two lanes in a day column, at most 40% of it and 96dp each', () => {
    expect(trackLanes(330, 1)).toEqual({ ownWidth: 234, lane: 96, titled: true });
    expect(trackLanes(330, 2)).toEqual({ ownWidth: 198, lane: 66, titled: true });
  });

  it('draws a week’s lanes as rods only', () => {
    expect(trackLanes(43, 1)).toEqual({ ownWidth: 35, lane: 8, titled: false });
    expect(trackLanes(330, 3)).toEqual({ ownWidth: 306, lane: 8, titled: false });
  });

  it('leaves the whole column to the person’s own when there are no overlays', () => {
    expect(trackLanes(43, 0)).toEqual({ ownWidth: 43, lane: 0, titled: false });
  });
});

describe('a touch beside a lane', () => {
  const grid = buildTimeGrid({
    start: '2026-09-14',
    dayCount: 1,
    timeZone: ZAGREB,
    events: [event({ id: 'standup', startMs: MON + 9 * HOUR }), lesson('maths', 9)],
  });
  const column = grid.columns[0]!;
  // A 43dp week column: the person's own in 35dp, the school's lane in the last 8.
  const lanes = { ownWidth: 35, tracks: [{ from: 35, to: 43 }], reach: 8 };
  const nine = 9 * 60 + 30;

  it('opens a lesson from its lane', () => {
    expect(hitColumn(column, nine, 40, lanes, options).map((it) => it.event.id)).toEqual(['maths']);
  });

  it('asks when the touch is near both the person’s own event and a lesson', () => {
    expect(
      hitColumn(column, nine, 30, lanes, options)
        .map((it) => it.event.id)
        .sort(),
    ).toEqual(['maths', 'standup']);
  });

  it('reads a touch well clear of the lane as the person’s own', () => {
    expect(hitColumn(column, nine, 10, lanes, options).map((it) => it.event.id)).toEqual([
      'standup',
    ]);
  });

  it('touches no lane in a column not yet measured', () => {
    const unmeasured = { ownWidth: 0, tracks: [{ from: 0, to: 8 }], reach: 8 };
    expect(hitColumn(column, nine, 4, unmeasured, options).map((it) => it.event.id)).toEqual([
      'standup',
    ]);
  });
});

describe('a month cell and an agenda day', () => {
  const events = [
    event({ id: 'standup' }),
    lesson('maths', 8),
    lesson('physics', 10),
    event({
      id: 'xmas',
      title: 'Christmas Day',
      overlay: HOLIDAYS,
      allDay: true,
      startMs: MON,
      endMs: MON + 24 * HOUR,
    }),
  ];

  it('summarises each overlay once in a month cell, apart from the person’s own', () => {
    const grid = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, events });
    const cell = grid.weeks.flat().find((it) => it.key === '2026-09-14')!;

    expect(cell.events.map((it) => it.id)).toEqual(['standup']);
    expect(cell.overlays.map((it) => [it.overlay.id, it.events.length])).toEqual([
      ['school', 2],
      ['holidays', 1],
    ]);
  });

  it('summarises each overlay once in an agenda day, and draws a day holding only an overlay', () => {
    const days = buildAgenda({
      from: '2026-09-14',
      dayCount: 2,
      timeZone: ZAGREB,
      events: [...events, lesson('chemistry', 8, 1)],
    });

    expect(days.map((it) => it.key)).toEqual(['2026-09-14', '2026-09-15']);
    expect(days[0]!.events.map((it) => it.id)).toEqual(['standup']);
    expect(days[1]!.events).toEqual([]);
    expect(days[1]!.overlays.map((it) => it.events.map((e) => e.id))).toEqual([['chemistry']]);
  });
});
