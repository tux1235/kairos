/**
 * The P0 development seed.
 *
 * It exists so `pnpm dev` gives every developer the same non-trivial data on first run, and so
 * Dev A can build against MSW fixtures containing the awkward cases from day one (SSD §7.3):
 * an all-day event, a recurring series, an event that crosses a DST boundary, and an event
 * authored in a different time zone from the user's home zone.
 *
 * P1 replaces this with SQL seeding against the real Supabase project; until then it is the
 * only data `services/api` serves.
 */

export interface SeedUser {
  id: string;
  email: string;
  display_name: string;
  home_tz: string;
  tier: 'free' | 'personal' | 'lifetime' | 'organisation' | 'institution';
}

export interface SeedCalendar {
  id: string;
  owner_id: string;
  source: 'local' | 'google' | 'microsoft' | 'caldav' | 'ics';
  name: string;
  colour: string;
  visible: boolean;
  writable: boolean;
  /** Somebody else's schedule laid over one's own (0026, #655, D-3): drawn as a track, never a clash. */
  overlay: boolean;
}

export interface SeedEvent {
  id: string;
  calendar_id: string;
  title: string;
  start_utc: string;
  end_utc: string;
  tz: string;
  all_day: boolean;
  rrule: string | null;
  location: string | null;
  busy_status: 'busy' | 'free' | 'tentative';
}

export const seedUser: SeedUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dev@kairos.local',
  display_name: 'Local Developer',
  home_tz: 'Europe/Zagreb',
  tier: 'free',
};

export const seedCalendars: SeedCalendar[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    owner_id: seedUser.id,
    source: 'local',
    name: 'Personal',
    colour: '#3B82F6',
    visible: true,
    writable: true,
    overlay: false,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    owner_id: seedUser.id,
    source: 'google',
    name: 'Work (mirrored)',
    colour: '#10B981',
    visible: true,
    // Mirrored from a provider: we do not own it (SSD §6.6).
    writable: false,
    overlay: false,
  },
];

const personal = seedCalendars[0]!.id;
const work = seedCalendars[1]!.id;

export const seedEvents: SeedEvent[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    calendar_id: personal,
    title: 'Coffee with Ana',
    // 15:00 Europe/Zagreb, CEST (+2).
    start_utc: '2026-09-10T13:00:00.000Z',
    end_utc: '2026-09-10T13:45:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: null,
    location: 'Kaffeine',
    busy_status: 'busy',
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    calendar_id: work,
    title: 'Weekly standup',
    // Recurring: instances are expanded by packages/core, never stored.
    start_utc: '2026-09-07T07:00:00.000Z',
    end_utc: '2026-09-07T07:15:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: 'FREQ=WEEKLY;BYDAY=MO',
    location: null,
    busy_status: 'busy',
  },
  {
    id: '00000000-0000-4000-8000-000000000203',
    calendar_id: personal,
    title: 'Public holiday',
    all_day: true,
    // An all-day event is a whole *local* day, stored as the UTC instants that day spans in tz.
    // 1 Nov 2026 in Europe/Zagreb is CET (+1), so the day runs 31 Oct 23:00Z → 1 Nov 23:00Z.
    // Writing 00:00Z–23:00Z here would put the holiday an hour into the wrong day — the classic
    // all-day-in-the-wrong-time-zone bug Dev A must be able to reproduce on demand.
    start_utc: '2026-10-31T23:00:00.000Z',
    end_utc: '2026-11-01T23:00:00.000Z',
    tz: 'Europe/Zagreb',
    rrule: null,
    location: null,
    busy_status: 'free',
  },
  {
    id: '00000000-0000-4000-8000-000000000204',
    calendar_id: work,
    title: 'Overnight deploy window (crosses the CEST→CET change)',
    // Europe/Zagreb clocks go back at 03:00 local on 2026-10-25. This event starts at 01:00
    // CEST and ends at 04:00 CET: three hours on the wall clock, four real hours of duration.
    // Any renderer that computes duration from local fields gets this wrong.
    start_utc: '2026-10-24T23:00:00.000Z',
    end_utc: '2026-10-25T03:00:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: null,
    location: null,
    busy_status: 'busy',
  },
  {
    id: '00000000-0000-4000-8000-000000000205',
    calendar_id: work,
    title: 'Call with New York',
    // Authored in a different zone from the user's home zone: 09:00 EDT, shown as 15:00 in Zagreb.
    start_utc: '2026-09-15T13:00:00.000Z',
    end_utc: '2026-09-15T14:00:00.000Z',
    tz: 'America/New_York',
    all_day: false,
    rrule: null,
    location: null,
    busy_status: 'busy',
  },
];
