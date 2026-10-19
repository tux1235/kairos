import { describe, expect, it } from 'vitest';
import {
  detectClashes,
  detectInvalidatedSessions,
  detectTightTravel,
  zonedToInstant,
} from '../src/index.js';
import type { EventSeries, RadarEvent } from '../src/index.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const ALL = ['propose_new_time', 'shorten', 'delegate', 'decline'];
const AS_ORGANISER = ['propose_new_time', 'shorten'];
const AS_INVITEE = ['propose_new_time', 'delegate', 'decline'];

describe('detectClashes', () => {
  // A weekly Monday 10:00 Zagreb stand-up from 5 Oct 2026, and a one-off six weeks later.
  const standUp: EventSeries = {
    id: 'stand-up',
    dtstart: { year: 2026, month: 10, day: 5, hour: 10, minute: 0, second: 0 },
    timeZone: 'Europe/Zagreb',
    durationMs: 30 * MINUTE,
    allDay: false,
    busyStatus: 'busy',
    rule: { freq: 'WEEKLY', interval: 1, wkst: 1 },
    organiser: true,
  };
  const dentist: EventSeries = {
    id: 'dentist',
    dtstart: { year: 2026, month: 11, day: 16, hour: 10, minute: 15, second: 0 },
    timeZone: 'Europe/Zagreb',
    durationMs: HOUR,
    allDay: false,
    busyStatus: 'busy',
    organiser: false,
  };
  const window = {
    rangeStart: Date.UTC(2026, 9, 3),
    rangeEnd: Date.UTC(2026, 9, 3) + 8 * 7 * DAY,
  };

  it("names the one occurrence a new commitment six weeks out clashes with (#466's check)", () => {
    // 16 Nov is after the DST change: 10:00 CET is 09:00Z.
    const occurrence = zonedToInstant({ ...standUp.dtstart, month: 11, day: 16 }, 'Europe/Zagreb');
    expect(occurrence).toBe(Date.UTC(2026, 10, 16, 9));
    expect(detectClashes([standUp, dentist], window)).toEqual([
      {
        kind: 'clash',
        overlap: { startMs: occurrence + 15 * MINUTE, endMs: occurrence + 30 * MINUTE },
        events: [
          {
            eventId: 'dentist',
            occurrenceStartMs: occurrence + 15 * MINUTE,
            resolutions: AS_INVITEE,
          },
          { eventId: 'stand-up', occurrenceStartMs: occurrence, resolutions: AS_ORGANISER },
        ],
      },
    ]);
  });

  it('offers every resolution when it is not known who organised the event', () => {
    const [alert] = detectClashes(
      [
        { ...standUp, organiser: undefined },
        { ...dentist, organiser: undefined },
      ],
      window,
    );
    expect(alert!.events.map((e) => e.resolutions)).toEqual([ALL, ALL]);
  });

  it('finds nothing outside the look-ahead window', () => {
    expect(
      detectClashes([standUp, dentist], { ...window, rangeEnd: Date.UTC(2026, 10, 15) }),
    ).toEqual([]);
  });
});

describe('detectTightTravel', () => {
  const at = (hours: number) => Date.UTC(2026, 5, 1) + hours * HOUR;
  const event = (
    id: string,
    from: number,
    to: number,
    location: string | null,
    organiser?: boolean,
  ): RadarEvent => ({
    id,
    startMs: at(from),
    endMs: at(to),
    allDay: false,
    busyStatus: 'busy',
    location,
    organiser,
  });

  it('flags back-to-back events in places further apart than the gap allows', () => {
    expect(
      detectTightTravel(
        [event('b', 11, 12, 'Vukovarska 58', false), event('a', 10, 10.75, 'Ilica 1', true)],
        40,
      ),
    ).toEqual([
      {
        kind: 'tight_travel',
        gapMinutes: 15,
        travelMinutes: 40,
        events: [
          { eventId: 'a', occurrenceStartMs: at(10), resolutions: AS_ORGANISER },
          { eventId: 'b', occurrenceStartMs: at(11), resolutions: AS_INVITEE },
        ],
      },
    ]);
  });

  it('is quiet when the gap is enough, the place is the same, or the events overlap', () => {
    const quiet = [
      [event('a', 9, 10, 'Ilica 1'), event('b', 11, 12, 'Vukovarska 58')], // an hour is enough
      [event('a', 9, 10, 'Ilica 1'), event('b', 10, 11, 'ILICA 1')], // same place
      [event('a', 9, 10.5, 'Ilica 1'), event('b', 10, 11, 'Vukovarska 58')], // a clash, not travel
    ];
    for (const events of quiet) expect(detectTightTravel(events, 40)).toEqual([]);
  });

  it('measures from the last place, across an event with none, and only over busy timed events', () => {
    expect(
      detectTightTravel(
        [
          event('a', 9, 10, 'Ilica 1'),
          event('call', 10, 10.5, null),
          { ...event('lunch', 10.5, 10.75, 'Tkalčića 7'), busyStatus: 'free' },
          event('b', 10.75, 11, 'Vukovarska 58'),
        ],
        60,
      ).map((alert) => [alert.events.map((e) => e.eventId), alert.gapMinutes]),
    ).toEqual([[['a', 'b'], 45]]);
  });

  it('still flags a trip across midnight — free time starts each day afresh, the radar does not (#549)', () => {
    expect(
      detectTightTravel(
        [event('late', 23, 23.75, 'Ilica 1'), event('after', 24, 25, 'Vukovarska 58')],
        30,
      ).map((alert) => alert.events.map((e) => e.eventId)),
    ).toEqual([['late', 'after']]);
  });

  it('refuses a travel time that is not positive', () => {
    expect(() => detectTightTravel([], 0)).toThrow(RangeError);
  });
});

describe('detectInvalidatedSessions', () => {
  const at = (hours: number) => Date.UTC(2026, 5, 1) + hours * HOUR;
  const sessions = [
    { sessionId: 'maths', participantIds: ['ana', 'bo'], startMs: at(9), endMs: at(11) },
    { sessionId: 'physics', participantIds: ['bo'], startMs: at(12), endMs: at(13) },
  ];

  it('flags a participant who has since become busy in a published session', () => {
    expect(
      detectInvalidatedSessions(sessions, {
        ana: [
          { startMs: at(10.5), endMs: at(12) },
          { startMs: at(8), endMs: at(9.25) },
        ],
        bo: [{ startMs: at(11), endMs: at(12) }], // touches both sessions, overlaps neither
      }),
    ).toEqual([
      {
        kind: 'schedule_invalidated',
        sessionId: 'maths',
        participantId: 'ana',
        busy: [
          { startMs: at(9), endMs: at(9.25) },
          { startMs: at(10.5), endMs: at(11) },
        ],
        resolutions: ['propose_new_time'],
      },
    ]);
  });

  it('is quiet for a participant with no busy time given', () => {
    expect(detectInvalidatedSessions(sessions, {})).toEqual([]);
  });
});
