import { describe, expect, it } from 'vitest';
import { scheduleToIcs, type PublishedScheduleIcs } from '../src/ics-export.js';
import { icsToEvents } from '../src/ics-import.js';

// #456: a published schedule as the VCALENDAR its feed serves.
function schedule(overrides: Partial<PublishedScheduleIcs> = {}): PublishedScheduleIcs {
  return {
    job_id: '00000000-0000-4000-8000-000000000456',
    version: 1,
    published_at: '2026-10-04T10:00:00.000Z',
    names: {
      name: 'Mock exams, 4.a',
      sessions: { s1: 'Maths', s2: 'Croatian; essay' },
      rooms: { r1: 'Room 12' },
    },
    assignments: [
      {
        session_id: 's1',
        start: '2026-10-12T07:00:00Z',
        end: '2026-10-12T08:30:00Z',
        resource_id: 'r1',
      },
      { session_id: 's2', start: '2026-10-13T09:00:00Z', end: '2026-10-13T11:00:00Z' },
    ],
    ...overrides,
  };
}

function vevents(ics: string): string[][] {
  return ics
    .replace(/\r\n /g, '')
    .split('BEGIN:VEVENT\r\n')
    .slice(1)
    .map((block) => block.split('\r\n'));
}

describe('scheduleToIcs (#456)', () => {
  it('writes one VEVENT per session, named, in its room, at its UTC instants', () => {
    const ics = scheduleToIcs(schedule());
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('X-WR-CALNAME:Mock exams\\, 4.a\r\n');

    const [maths, croatian] = vevents(ics);
    expect(maths).toEqual(
      expect.arrayContaining([
        'DTSTART:20261012T070000Z',
        'DTEND:20261012T083000Z',
        'SUMMARY:Maths',
        'LOCATION:Room 12',
      ]),
    );
    expect(croatian).toContain('SUMMARY:Croatian\\; essay');
    expect(croatian!.some((line) => line.startsWith('LOCATION'))).toBe(false);
  });

  it('keeps each session’s UID across versions, and counts the version in SEQUENCE', () => {
    const first = vevents(scheduleToIcs(schedule()))[0]!;
    const second = vevents(
      scheduleToIcs(
        schedule({
          version: 3,
          published_at: '2026-10-05T10:00:00.000Z',
          assignments: [
            { session_id: 's1', start: '2026-10-14T07:00:00Z', end: '2026-10-14T08:30:00Z' },
          ],
        }),
      ),
    )[0]!;
    const uid = (lines: string[]) => lines.find((line) => line.startsWith('UID:'));
    expect(uid(first)).toBe('UID:s1.00000000-0000-4000-8000-000000000456@kairos.app');
    expect(uid(second)).toBe(uid(first));
    expect(first).toContain('SEQUENCE:0');
    expect(second).toContain('SEQUENCE:2');
    expect(second).toContain('DTSTAMP:20261005T100000Z');
  });

  it('names a session or room it has no name for as the app does', () => {
    const ics = scheduleToIcs(schedule({ names: { name: '', sessions: {}, rooms: {} } }));
    expect(ics).toContain('X-WR-CALNAME:Kairos schedule\r\n');
    expect(ics).toContain('SUMMARY:Untitled session\r\n');
    expect(ics).toContain('LOCATION:Untitled room\r\n');
  });

  it('reads back through the app’s own importer as the same events', () => {
    const { events, skipped } = icsToEvents(scheduleToIcs(schedule()), 'cal-1', 'Europe/Zagreb');
    expect(skipped).toEqual([]);
    expect(events).toMatchObject([
      {
        title: 'Maths',
        location: 'Room 12',
        start_utc: '2026-10-12T07:00:00.000Z',
        end_utc: '2026-10-12T08:30:00.000Z',
      },
      { title: 'Croatian; essay', location: null },
    ]);
  });
});
