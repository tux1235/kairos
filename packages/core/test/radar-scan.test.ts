/**
 * #466's scan layer: one pass over a look-ahead window, each alert carrying a stable id, and
 * the diff between two passes. The three detectors themselves are `conflict-radar.test.ts`.
 *
 * The ids are the point: "continuous background analysis" means scanning over and over, and a
 * radar that cannot tell a new problem from one already shown notifies about the same clash
 * every time it runs. An id survives everything that leaves the problem the same — the overlap
 * shrinking, the gap widening but still too tight, more busy time inside a session — and
 * changes when the problem is a different one.
 */
import { describe, expect, it } from 'vitest';
import { diffRadarAlerts, radarAlertId, scanRadar } from '../src/index.js';
import type { EventSeries, RadarEvent, RadarScanInput } from '../src/index.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const at = (hours: number) => Date.UTC(2026, 5, 1) + hours * HOUR;
const WINDOW = { rangeStart: Date.UTC(2026, 5, 1), rangeEnd: Date.UTC(2026, 5, 1) + 7 * DAY };

function located(
  id: string,
  from: number,
  to: number,
  location: string | null,
  organiser?: boolean,
): RadarEvent {
  return {
    id,
    startMs: at(from),
    endMs: at(to),
    allDay: false,
    busyStatus: 'busy',
    location,
    organiser,
  };
}

/** A one-off series at `hour` on 1 June 2026, UTC. */
function oneOff(id: string, hour: number, durationHours: number, organiser?: boolean): EventSeries {
  return {
    id,
    dtstart: { year: 2026, month: 6, day: 1, hour, minute: 0, second: 0 },
    timeZone: 'UTC',
    durationMs: durationHours * HOUR,
    allDay: false,
    busyStatus: 'busy',
    organiser,
  };
}

describe('scanRadar', () => {
  it('finds nothing when it is given nothing', () => {
    expect(scanRadar({ window: WINDOW })).toEqual([]);
  });

  it('runs all three detectors in one pass, soonest problem first', () => {
    const input: RadarScanInput = {
      window: WINDOW,
      // A clash at 14:00.
      series: [oneOff('a', 14, 1, true), oneOff('b', 14.5, 1, false)],
      // A trip at 10:00 that cannot be made from the 09:00 event.
      travel: {
        events: [located('x', 9, 9.75, 'Ilica 1'), located('y', 10, 11, 'Vukovarska 58')],
        travelMinutes: 40,
      },
      // A session at 12:00 one participant is now busy in.
      published: {
        sessions: [{ sessionId: 'maths', participantIds: ['ana'], startMs: at(12), endMs: at(13) }],
        busy: { ana: [{ startMs: at(12.5), endMs: at(14) }] },
      },
    };
    expect(scanRadar(input).map((alert) => alert.kind)).toEqual([
      'tight_travel',
      'schedule_invalidated',
      'clash',
    ]);
  });

  it('gives every alert an id that says what the problem is about', () => {
    const [travel] = scanRadar({
      window: WINDOW,
      travel: {
        events: [located('x', 9, 9.75, 'Ilica 1'), located('y', 10, 11, 'Vukovarska 58')],
        travelMinutes: 40,
      },
    });
    expect(travel!.id).toBe(`tight_travel:x#${at(9)}|y#${at(10)}`);
    expect(radarAlertId(travel!)).toBe(travel!.id);
  });

  it('keeps an id stable while the problem stays the same one', () => {
    const scan = (travelMinutes: number) => {
      const [alert] = scanRadar({
        window: WINDOW,
        travel: {
          events: [located('x', 9, 9.75, 'Ilica 1'), located('y', 10, 11, 'Vukovarska 58')],
          travelMinutes,
        },
      });
      if (alert?.kind !== 'tight_travel') throw new Error('expected one tight_travel alert');
      return alert;
    };
    // A worse estimate of the trip is the same trip: the gap is in the alert, not its id.
    const tight = scan(40);
    const tighter = scan(90);
    expect(tighter.gapMinutes).toBe(tight.gapMinutes);
    expect(tighter.travelMinutes).not.toBe(tight.travelMinutes);
    expect(tighter.id).toBe(tight.id);
  });

  it('gives a different occurrence of the same series a different id', () => {
    const weekly: EventSeries = {
      ...oneOff('stand-up', 10, 0.5, true),
      rule: { freq: 'DAILY', interval: 1, wkst: 1 },
    };
    const ids = scanRadar({
      window: WINDOW,
      series: [
        weekly,
        oneOff('dentist', 10.25, 1, false),
        {
          ...oneOff('gym', 10.25, 1),
          dtstart: { year: 2026, month: 6, day: 3, hour: 10, minute: 15, second: 0 },
        },
      ],
    }).map((alert) => alert.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(2);
  });

  it('leaves out a trip already made and a session already over', () => {
    const input: RadarScanInput = {
      window: { rangeStart: at(12), rangeEnd: at(24) },
      travel: {
        events: [located('x', 9, 9.75, 'Ilica 1'), located('y', 10, 11, 'Vukovarska 58')],
        travelMinutes: 40,
      },
      published: {
        sessions: [{ sessionId: 'maths', participantIds: ['ana'], startMs: at(9), endMs: at(11) }],
        busy: { ana: [{ startMs: at(10), endMs: at(11) }] },
      },
    };
    expect(scanRadar(input)).toEqual([]);
  });

  // Both participants are busy from the moment the session starts, so nothing but the id
  // separates the two alerts — whichever way round the roster happens to be.
  it.each([
    ['bo', 'ana'],
    ['ana', 'bo'],
  ])(
    'breaks a tie on the id, so two problems at one instant keep an order (%s, %s)',
    (...roster) => {
      const input: RadarScanInput = {
        window: WINDOW,
        published: {
          sessions: [
            { sessionId: 'maths', participantIds: roster, startMs: at(12), endMs: at(13) },
          ],
          busy: {
            ana: [{ startMs: at(12), endMs: at(13) }],
            bo: [{ startMs: at(12), endMs: at(13) }],
          },
        },
      };
      expect(scanRadar(input).map((a) => a.id)).toEqual([
        'schedule_invalidated:maths|ana',
        'schedule_invalidated:maths|bo',
      ]);
      expect(scanRadar(input).map((a) => a.id)).toEqual(scanRadar(input).map((a) => a.id));
    },
  );
});

describe('diffRadarAlerts', () => {
  const alerts = scanRadar({
    window: WINDOW,
    series: [oneOff('a', 14, 1), oneOff('b', 14.5, 1)],
    travel: {
      events: [located('x', 9, 9.75, 'Ilica 1'), located('y', 10, 11, 'Vukovarska 58')],
      travelMinutes: 40,
    },
  });

  it('calls everything new on a first scan', () => {
    expect(diffRadarAlerts([], alerts)).toEqual({ appeared: alerts, resolved: [] });
  });

  it('says nothing is new when every alert has been seen', () => {
    expect(
      diffRadarAlerts(
        alerts.map((a) => a.id),
        alerts,
      ),
    ).toEqual({
      appeared: [],
      resolved: [],
    });
  });

  it('names the alert that has gone, so a notification can be withdrawn', () => {
    expect(
      diffRadarAlerts([...alerts.map((a) => a.id), 'clash:ghost#1|phantom#2'], alerts),
    ).toEqual({ appeared: [], resolved: ['clash:ghost#1|phantom#2'] });
  });

  it('reports a newly appeared alert in scan order and leaves the seen one alone', () => {
    const seen = [alerts[1]!.id];
    expect(diffRadarAlerts(seen, alerts)).toEqual({ appeared: [alerts[0]], resolved: [] });
  });
});
