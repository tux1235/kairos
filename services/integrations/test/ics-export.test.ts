import { describe, expect, it } from 'vitest';
import { eventToVevent, calendarToIcs } from '../src/ics-export.js';
import type { StoredEvent } from '@kairos/db';

const NOW = new Date('2026-09-10T12:00:00.000Z');

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: '00000000-0000-4000-8000-000000000201',
    calendar_id: 'cal-1',
    title: 'Coffee with Ana',
    start_utc: '2026-09-10T13:00:00.000Z',
    end_utc: '2026-09-10T13:45:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: null,
    location: null,
    notes: null,
    url: null,
    busy_status: 'busy',
    alerts: [],
    alarm: false,
    colour: null,
    tags: [],
    ...overrides,
  };
}

// Split on the RFC 5545 line ending so an assertion sees one property per line, unfolded.
function lines(vevent: string): string[] {
  return vevent.split('\r\n');
}

describe('eventToVevent', () => {
  it('wraps a timed event in BEGIN/END and carries the required properties', () => {
    const vevent = eventToVevent(event(), NOW);
    const ls = lines(vevent);
    expect(ls[0]).toBe('BEGIN:VEVENT');
    expect(ls.at(-1)).toBe('END:VEVENT');
    expect(ls).toContain('UID:00000000-0000-4000-8000-000000000201@kairos.app');
    expect(ls).toContain('SUMMARY:Coffee with Ana');
    expect(ls).toContain('DTSTAMP:20260910T120000Z');
  });

  it('exports the stored uid verbatim when one is set, instead of deriving one from the row id', () => {
    // ADR-009 decision 2: an event carrying a cross-provider uid (an earlier ICS import, or
    // #157's Google sync) must round-trip with that same identity, not a fresh kairos.app one.
    const ls = lines(eventToVevent(event({ uid: 'abc123@google.com' }), NOW));
    expect(ls).toContain('UID:abc123@google.com');
    expect(ls.find((line) => line.startsWith('UID:'))).not.toContain('@kairos.app');
  });

  it('falls back to deriving a uid from the row id when none is stored', () => {
    const ls = lines(eventToVevent(event({ uid: null }), NOW));
    expect(ls).toContain('UID:00000000-0000-4000-8000-000000000201@kairos.app');
  });

  it('carries a timed event in local wall-clock time with a TZID, not a bare UTC instant', () => {
    // 13:00Z on 10 Sep 2026 is 15:00 in Europe/Zagreb (CEST, +2) — a naive Z-suffixed DTSTART
    // would read 13:00 in every reader's calendar, which is the wrong time in the zone the event
    // was authored in.
    const ls = lines(eventToVevent(event(), NOW));
    expect(ls).toContain('DTSTART;TZID=Europe/Zagreb:20260910T150000');
    expect(ls).toContain('DTEND;TZID=Europe/Zagreb:20260910T154500');
  });

  it("carries an all-day event as VALUE=DATE, in the event's own zone", () => {
    // Same fixture as packages/db's seed: 31 Oct 23:00Z -> 1 Nov 23:00Z is 1 Nov in Europe/Zagreb
    // (CET, +1), not 31 Oct — the instant alone doesn't say that, the zone does.
    const ls = lines(
      eventToVevent(
        event({
          all_day: true,
          start_utc: '2026-10-31T23:00:00.000Z',
          end_utc: '2026-11-01T23:00:00.000Z',
        }),
        NOW,
      ),
    );
    expect(ls).toContain('DTSTART;VALUE=DATE:20261101');
    expect(ls).toContain('DTEND;VALUE=DATE:20261102');
  });

  it('omits LOCATION, DESCRIPTION and URL when null, includes them when present', () => {
    const withoutOptional = lines(eventToVevent(event(), NOW));
    expect(withoutOptional.some((l) => l.startsWith('LOCATION'))).toBe(false);
    expect(withoutOptional.some((l) => l.startsWith('DESCRIPTION'))).toBe(false);
    expect(withoutOptional.some((l) => l.startsWith('URL'))).toBe(false);

    const withOptional = lines(
      eventToVevent(
        event({ location: 'Kaffeine', notes: 'Bring the laptop', url: 'https://kairos.app/e/1' }),
        NOW,
      ),
    );
    expect(withOptional).toContain('LOCATION:Kaffeine');
    expect(withOptional).toContain('DESCRIPTION:Bring the laptop');
    expect(withOptional).toContain('URL:https://kairos.app/e/1');
  });

  it('escapes commas, semicolons and newlines in free text', () => {
    const ls = lines(eventToVevent(event({ title: 'Standup; sync, notes\nsecond line' }), NOW));
    expect(ls).toContain('SUMMARY:Standup\\; sync\\, notes\\nsecond line');
  });

  it('passes a stored RRULE through verbatim — packages/core owns its shape, not this file', () => {
    const ls = lines(eventToVevent(event({ rrule: 'FREQ=WEEKLY;BYDAY=MO' }), NOW));
    expect(ls).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
  });

  it.each([
    ['busy', 'TRANSP:OPAQUE', 'STATUS:CONFIRMED'],
    ['tentative', 'TRANSP:OPAQUE', 'STATUS:TENTATIVE'],
    ['free', 'TRANSP:TRANSPARENT', 'STATUS:CONFIRMED'],
  ] as const)('maps busy_status %s to %s / %s', (busyStatus, transp, status) => {
    const ls = lines(eventToVevent(event({ busy_status: busyStatus }), NOW));
    expect(ls).toContain(transp);
    expect(ls).toContain(status);
  });

  it('emits no VALARM when there are no alerts', () => {
    const ls = lines(eventToVevent(event(), NOW));
    expect(ls.some((l) => l === 'BEGIN:VALARM')).toBe(false);
  });

  it('emits one VALARM per alert, TRIGGER the signed offset before DTSTART', () => {
    const ls = lines(eventToVevent(event({ alerts: [15, 0, -30] }), NOW));
    expect(ls).toContain('TRIGGER:-PT15M');
    expect(ls).toContain('TRIGGER:PT0M');
    expect(ls).toContain('TRIGGER:PT30M'); // -30 = 30 minutes after start
    expect(ls.filter((l) => l === 'BEGIN:VALARM')).toHaveLength(3);
  });

  it('uses ACTION:DISPLAY with a DESCRIPTION when the event carries no alarm', () => {
    const ls = lines(eventToVevent(event({ alerts: [10] }), NOW));
    expect(ls).toContain('ACTION:DISPLAY');
    expect(ls).toContain(`DESCRIPTION:${event().title}`);
    expect(ls).not.toContain('ACTION:AUDIO');
  });

  it('uses ACTION:AUDIO with no DESCRIPTION when the event carries the alarm flag', () => {
    const ls = lines(eventToVevent(event({ alerts: [10], alarm: true }), NOW));
    expect(ls).toContain('ACTION:AUDIO');
    expect(ls).not.toContain('ACTION:DISPLAY');
    const valarmStart = ls.indexOf('BEGIN:VALARM');
    const valarmEnd = ls.indexOf('END:VALARM');
    expect(ls.slice(valarmStart, valarmEnd).some((l) => l.startsWith('DESCRIPTION'))).toBe(false);
  });

  it('folds a content line longer than 75 octets, continuation lines leading with one space', () => {
    const longTitle = 'A'.repeat(120);
    const ls = lines(eventToVevent(event({ title: longTitle }), NOW));
    const summaryStart = ls.findIndex((l) => l.startsWith('SUMMARY:'));
    expect(ls[summaryStart]!.length).toBe(75);
    expect(ls[summaryStart + 1]!.startsWith(' ')).toBe(true);
    // Unfolded, the property round-trips: strip the CRLF+space the fold inserted.
    const unfolded = ls[summaryStart]! + ls[summaryStart + 1]!.slice(1);
    expect(unfolded).toBe(`SUMMARY:${longTitle}`);
  });
});

describe('calendarToIcs', () => {
  it('wraps events in one VCALENDAR with the required top-level properties', () => {
    const ics = calendarToIcs('Personal', [event(), event({ id: 'second' })], NOW);
    const ls = ics.split('\r\n');
    expect(ls[0]).toBe('BEGIN:VCALENDAR');
    expect(ls).toContain('VERSION:2.0');
    expect(ls).toContain('X-WR-CALNAME:Personal');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    // Trailing CRLF after the final END:VCALENDAR, per convention.
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('produces an empty-but-valid calendar for no events', () => {
    const ics = calendarToIcs('Empty', [], NOW);
    expect(ics).not.toContain('VEVENT');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
  });
});
