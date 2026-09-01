import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { instantToZoned } from '@kairos/core';
import {
  MIGRATIONS_DIR,
  listMigrations,
  seedCalendars,
  seedEvents,
  seedUser,
} from '../src/index.js';

const migrations = listMigrations();

function read(name: string): string {
  return readFileSync(join(MIGRATIONS_DIR, name), 'utf8');
}

describe('migration hygiene (SSD §7.3)', () => {
  it('has at least the initial migration', () => {
    expect(migrations.length).toBeGreaterThan(0);
  });

  it('numbers every migration with a unique, zero-padded, gapless sequence', () => {
    const numbers = migrations.map((name) => {
      const match = /^(\d{4})_[a-z0-9_]+\.sql$/.exec(name);
      expect(match, `bad migration filename: ${name}`).not.toBeNull();
      return Number(match![1]);
    });
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });

  it.each(migrations)('%s contains no destructive statements', (name) => {
    // Additive-only within a phase. Destructive changes batch to a phase boundary and are
    // signed off by all three developers — this test is the enforcement, not a convention.
    const sql = read(name)
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .toLowerCase();

    const destructive = [
      /\bdrop\s+table\b/,
      /\bdrop\s+column\b/,
      /\bdrop\s+database\b/,
      /\btruncate\b/,
      /\bdelete\s+from\b/,
      /\balter\s+\w+\s+\w+\s+rename\b/,
    ];
    for (const pattern of destructive) {
      expect(sql, `${name} matches ${pattern}`).not.toMatch(pattern);
    }
  });

  it('stores instants as timestamptz, never a naive timestamp (SSD §6.4)', () => {
    for (const name of migrations) {
      const sql = read(name);
      // `timestamp` without a time zone silently discards the offset — the exact bug NFR-3 exists
      // to prevent. Match the type keyword only when not followed by `tz`.
      expect(sql, name).not.toMatch(/\btimestamp\b(?!tz)/i);
    }
  });

  it('pairs every stored instant with the IANA zone the event was authored in', () => {
    const initial = read('0001_init.sql');
    expect(initial).toMatch(/start_utc\s+timestamptz/);
    expect(initial).toMatch(/end_utc\s+timestamptz/);
    expect(initial).toMatch(/\btz\s+text not null/);
  });
});

describe('row level security (SSD §12.2)', () => {
  // The six tables 0001 created. group/resource/schedule_job/etc. arrive with the phases that
  // use them (P4/P5/P6) and bring their own RLS policies at that point — not this list.
  const p0Tables = [
    'app_user',
    'account_connection',
    'calendar',
    'event',
    'event_exception',
    'participant',
  ];

  const rls = read('0002_rls_policies.sql').toLowerCase();

  it.each(p0Tables)('enables row level security on %s', (table) => {
    expect(rls).toMatch(new RegExp(`alter table ${table} enable row level security`));
  });

  it.each(p0Tables)('defines at least one policy on %s', (table) => {
    expect(rls).toMatch(new RegExp(`create policy \\w+ on ${table}\\b`));
  });
});

describe('development seed', () => {
  it('belongs to one user and references only real calendars', () => {
    const calendarIds = new Set(seedCalendars.map((calendar) => calendar.id));
    expect(seedCalendars.every((calendar) => calendar.owner_id === seedUser.id)).toBe(true);
    expect(seedEvents.every((event) => calendarIds.has(event.calendar_id))).toBe(true);
  });

  it('stores every instant as a UTC string with an explicit Z', () => {
    for (const event of seedEvents) {
      expect(event.start_utc, event.id).toMatch(/Z$/);
      expect(event.end_utc, event.id).toMatch(/Z$/);
      expect(new Date(event.end_utc).getTime()).toBeGreaterThanOrEqual(
        new Date(event.start_utc).getTime(),
      );
    }
  });

  it('includes the awkward cases Dev A must build against from day one', () => {
    expect(seedEvents.some((event) => event.all_day)).toBe(true);
    expect(seedEvents.some((event) => event.rrule !== null)).toBe(true);
    expect(seedEvents.some((event) => event.tz !== seedUser.home_tz)).toBe(true);
    // An event spanning a DST transition: wall-clock duration and real duration disagree.
    const dstCrossing = seedEvents.find((event) => event.id.endsWith('204'));
    const realMs =
      new Date(dstCrossing!.end_utc).getTime() - new Date(dstCrossing!.start_utc).getTime();
    expect(realMs).toBe(4 * 3_600_000);
  });

  it('anchors every all-day event to local midnight in its own zone', () => {
    // Cross-package check: the seed (Dev B) is verified with the time layer (Dev C). An all-day
    // event stored at 00:00Z instead of local midnight is off by the zone offset — it lands on
    // the wrong day for every user east or west of UTC.
    for (const event of seedEvents.filter((candidate) => candidate.all_day)) {
      const start = instantToZoned(new Date(event.start_utc).getTime(), event.tz);
      const end = instantToZoned(new Date(event.end_utc).getTime(), event.tz);
      expect({ hour: start.hour, minute: start.minute }, event.id).toEqual({ hour: 0, minute: 0 });
      expect({ hour: end.hour, minute: end.minute }, event.id).toEqual({ hour: 0, minute: 0 });
    }
  });
});
