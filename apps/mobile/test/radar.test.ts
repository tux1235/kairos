/**
 * The conflict radar on the device (D-5, #471).
 *
 * Core finds the problems and names them (#466); this pins down what the board asks — its own
 * occurrences over the next sixty days — and which fixes each alert offers from this phone.
 */
import { describe, expect, it } from 'vitest';
import { describeRadarItem, radarFixLabel } from '@kairos/ui';
import { RADAR_DAYS, scanBoard } from '../src/radar';
import type { RadarInput } from '../src/radar';
import type { StoredEvent } from '../src/calendar-store';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Thursday 8 October 2026, 00:00 in Zagreb (CEST, UTC+2). */
const THU = Date.UTC(2026, 9, 7, 22);
const at = (hour: number, minute = 0) => THU + hour * HOUR + minute * MINUTE;
/** Six weeks on, past the 25 October changeover: 10:00 in Zagreb is then UTC+1's 09:00. */
const SIX_WEEKS = 6 * 7 * DAY + HOUR;

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'sync',
    title: 'Weekly sync',
    startMs: at(10),
    endMs: at(11),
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

function input(events: StoredEvent[], overrides: Partial<RadarInput> = {}): RadarInput {
  return {
    events,
    writable: () => true,
    ownAddresses: ['me@example.com'],
    invitation: () => null,
    travelMinutes: 30,
    timeZone: ZAGREB,
    nowMs: at(8),
    ...overrides,
  };
}

const series = event({ rrule: 'FREQ=WEEKLY' });
const dentist = event({
  id: 'dentist',
  title: 'Dentist',
  startMs: at(10, 30) + SIX_WEEKS,
  endMs: at(11, 30) + SIX_WEEKS,
});

describe('what the radar finds', () => {
  it('names the one occurrence of a weekly series that clashes six weeks out', () => {
    const items = scanBoard(input([series, dentist]));

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'clash',
      atMs: at(10, 30) + SIX_WEEKS,
      events: [
        { title: 'Weekly sync', startMs: at(10) + SIX_WEEKS },
        { title: 'Dentist', startMs: at(10, 30) + SIX_WEEKS },
      ],
    });
    expect(describeRadarItem(items[0]!, { timeZone: ZAGREB }).headline).toBe(
      'Weekly sync overlaps Dentist',
    );
  });

  it('keeps one id for the same problem across scans, so it is one alert', () => {
    const first = scanBoard(input([series, dentist]));
    const later = scanBoard(input([series, dentist], { nowMs: at(8) + DAY }));

    expect(later[0]!.id).toBe(first[0]!.id);
  });

  it('leaves a cancelled week out, the way the board does', () => {
    const cancelled = { ...series, exdates: [at(10) + SIX_WEEKS] };

    expect(scanBoard(input([cancelled, dentist]))).toEqual([]);
  });

  it('looks sixty days ahead and no further', () => {
    const far = event({ id: 'far', startMs: at(10, 30) + (RADAR_DAYS + 7) * DAY });
    const items = scanBoard(input([series, far]));

    expect(items).toEqual([]);
  });

  it('finds a trip there is no time for, and only with travel set', () => {
    const office = event({ id: 'standup', title: 'Standup', location: 'Home' });
    const client = event({
      id: 'client',
      title: 'Client',
      startMs: at(11, 10),
      endMs: at(12),
      location: 'Office',
    });

    const [item] = scanBoard(input([office, client]));
    expect(item).toMatchObject({ kind: 'tight_travel', gapMinutes: 10, travelMinutes: 30 });
    expect(describeRadarItem(item!, { timeZone: ZAGREB })).toMatchObject({
      headline: 'No time to get to Client',
      detail: '10 min after Standup, and the trip takes 30 min.',
    });

    expect(scanBoard(input([office, client], { travelMinutes: 0 }))).toEqual([]);
  });
});

describe('what can be done from here', () => {
  it('offers to move either event, and to end the first where the second begins', () => {
    const [item] = scanBoard(input([series, dentist]));

    expect(item!.fixes.map(radarFixLabel)).toEqual([
      'Move Weekly sync',
      'Move Dentist',
      'Shorten Weekly sync',
    ]);
    expect(item!.fixes[2]).toMatchObject({ kind: 'shorten', endMs: at(10, 30) + SIX_WEEKS });
    expect(item!.note).toBeNull();
  });

  it('offers nothing on an event the person was invited to, and says why', () => {
    const invited = { ...dentist, organiser: 'someone@example.com' };
    const [item] = scanBoard(input([series, invited]));

    expect(item!.fixes.map(radarFixLabel)).toEqual(['Move Weekly sync', 'Shorten Weekly sync']);
    expect(item!.note).toBe('You’re invited to Dentist, so only its organiser can move it.');
  });

  it('offers to decline an invitation it can answer, and to propose a time on Outlook (#583)', () => {
    const invited = { ...dentist, organiser: 'someone@example.com' };
    const reply = { email: 'me@example.com', rsvp: 'needs_action' as const, canPropose: false };
    const google = scanBoard(
      input([series, invited], { invitation: (it) => (it.id === 'dentist' ? reply : null) }),
    )[0]!;

    expect(google.fixes.map(radarFixLabel)).toEqual([
      'Move Weekly sync',
      'Shorten Weekly sync',
      'Decline Dentist',
    ]);
    expect(google.fixes[2]).toEqual({
      kind: 'decline',
      eventId: 'dentist',
      title: 'Dentist',
      email: 'me@example.com',
    });

    const outlook = scanBoard(
      input([series, invited], {
        invitation: (it) => (it.id === 'dentist' ? { ...reply, canPropose: true } : null),
      }),
    )[0]!;
    expect(outlook.fixes.map(radarFixLabel).slice(2)).toEqual([
      'Decline Dentist',
      'Propose a new time for Dentist',
    ]);
  });

  it('offers no Decline on an invitation already declined', () => {
    const invited = { ...dentist, organiser: 'someone@example.com' };
    const declined = { email: 'me@example.com', rsvp: 'declined' as const, canPropose: true };
    const [item] = scanBoard(
      input([series, invited], { invitation: (it) => (it.id === 'dentist' ? declined : null) }),
    );

    expect(item!.fixes.map(radarFixLabel).slice(2)).toEqual(['Propose a new time for Dentist']);
  });

  it('takes an organiser who is one of the person’s own addresses as theirs', () => {
    const mine = { ...dentist, organiser: 'Me@Example.com' };

    expect(scanBoard(input([series, mine]))[0]!.fixes).toHaveLength(3);
  });

  it('offers nothing on a calendar Kairos can only read', () => {
    const feed = { ...dentist, calendarId: 'feed' };
    const [item] = scanBoard(input([series, feed], { writable: (it) => it.calendarId !== 'feed' }));

    expect(item!.fixes.map((fix) => fix.title)).not.toContain('Dentist');
    expect(item!.note).toBe('Dentist is on a calendar Kairos can only read.');
  });

  it('moves the event there is no time to reach, or ends the one before in time to travel', () => {
    const standup = event({ id: 'standup', title: 'Standup', location: 'Home' });
    const client = event({
      id: 'client',
      title: 'Client',
      startMs: at(11, 10),
      endMs: at(12),
      location: 'Office',
    });
    const [item] = scanBoard(input([standup, client]));

    expect(item!.fixes.map(radarFixLabel)).toEqual(['Move Client', 'Shorten Standup']);
    expect(item!.fixes[1]!.endMs).toBe(at(10, 40));
  });
});
