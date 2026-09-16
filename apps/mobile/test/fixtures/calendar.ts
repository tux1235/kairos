/**
 * The demo calendar the tests build against (SSD §7.3: build against mocks, and exercise the
 * awkward cases from day one). **Tests only** — the app opens on an empty calendar.
 *
 * The five events below mirror `packages/db/src/seed.ts` value for value so the shell shows the
 * same data the API serves. They are copied rather than imported because `@kairos/db` reaches
 * for `node:fs` on import and cannot be bundled by Metro — tracked as an issue against Dev B
 * (expose a browser-safe `@kairos/db/seed` subpath). Until then the drift risk is real and this
 * comment is the warning.
 *
 * The 40-event day is Dev A's own: it exists to keep the density case honest and is not in the
 * shared seed.
 */
import type { GridEvent } from '@kairos/ui';
import { EVENTS_KEY } from '../../src/event-storage';

export const calendarColours = {
  personal: '#3B82F6',
  work: '#10B981',
} as const;

const seeded: GridEvent[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    title: 'Coffee with Ana',
    // 15:00 Europe/Zagreb, CEST (+2).
    startMs: Date.parse('2026-09-10T13:00:00.000Z'),
    endMs: Date.parse('2026-09-10T13:45:00.000Z'),
    allDay: false,
    colour: calendarColours.personal,
  },
  {
    id: '00000000-0000-4000-8000-000000000205',
    title: 'Design review',
    // The same day as the coffee, four hours earlier: an ordinary day with a morning and an
    // afternoon in it. Every other fixture day holds one timed event or forty back-to-back ones,
    // so until this existed the board had no gap *between* two appointments anywhere — which is
    // the one thing this design draws (the cord), and the most common shape a real day takes.
    // 09:30 Europe/Zagreb, CEST (+2).
    startMs: Date.parse('2026-09-10T07:30:00.000Z'),
    endMs: Date.parse('2026-09-10T08:30:00.000Z'),
    allDay: false,
    colour: calendarColours.work,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    title: 'Weekly standup',
    // Recurring in the seed (FREQ=WEEKLY;BYDAY=MO) — `seedRules` carries the rule, and the
    // board draws every Monday through `packages/core`'s engine (#115).
    startMs: Date.parse('2026-09-07T07:00:00.000Z'),
    endMs: Date.parse('2026-09-07T07:15:00.000Z'),
    allDay: false,
    colour: calendarColours.work,
  },
  {
    id: '00000000-0000-4000-8000-000000000203',
    title: 'Public holiday',
    // A whole local day: 1 Nov 2026 is CET (+1), so it runs 31 Oct 23:00Z → 1 Nov 23:00Z.
    startMs: Date.parse('2026-10-31T23:00:00.000Z'),
    endMs: Date.parse('2026-11-01T23:00:00.000Z'),
    allDay: true,
    colour: calendarColours.personal,
  },
  {
    id: '00000000-0000-4000-8000-000000000204',
    title: 'Overnight deploy window',
    // 01:00 CEST → 04:00 CET on 25 Oct: three hours on the wall clock, four real ones.
    startMs: Date.parse('2026-10-24T23:00:00.000Z'),
    endMs: Date.parse('2026-10-25T03:00:00.000Z'),
    allDay: false,
    colour: calendarColours.work,
  },
  {
    id: '00000000-0000-4000-8000-000000000205',
    title: 'Call with New York',
    // Authored 09:00 America/New_York; must render as 15:00 in the viewer's Zagreb day.
    startMs: Date.parse('2026-09-15T13:00:00.000Z'),
    endMs: Date.parse('2026-09-15T14:00:00.000Z'),
    allDay: false,
    colour: calendarColours.work,
  },
];

/** Thursday 17 September 2026, 09:00–19:00 Europe/Zagreb, in fifteen-minute slots. */
const denseDay: GridEvent[] = Array.from({ length: 40 }, (_, index) => {
  const start = Date.parse('2026-09-17T07:00:00.000Z') + index * 900_000;
  return {
    id: 'dense-' + String(index).padStart(2, '0'),
    title: 'Parent slot ' + (index + 1),
    startMs: start,
    endMs: start + 900_000,
    allDay: false,
    colour: calendarColours.work,
  };
});

export const fixtureEvents: GridEvent[] = [...seeded, ...denseDay];

/** The seed's recurrence rules, by event id. `GridEvent` has no rule; the stored event does. */
export const seedRules: Readonly<Record<string, string>> = {
  '00000000-0000-4000-8000-000000000202': 'FREQ=WEEKLY;BYDAY=MO',
};

/**
 * Put the demo calendar on this test's device, as a person who had been using it would have.
 *
 * The app opened on these events until 2026-09-16, when they were removed from it: a fresh device's
 * first edit wrote them to storage, and signing in then handed them to the account as though they
 * had been typed. The suites that are about a busy board still want one, so they write it here.
 */
export function seedDemoCalendar(): void {
  localStorage.setItem(
    EVENTS_KEY,
    JSON.stringify(
      fixtureEvents.map((event) => ({
        ...event,
        location: '',
        notes: '',
        alerts: [],
        alarm: false,
        rrule: seedRules[event.id] ?? null,
      })),
    ),
  );
}
