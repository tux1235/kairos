import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AmbiguousLocalTimeError,
  InvalidTimeZoneError,
  NonExistentLocalTimeError,
  instantToZoned,
  offsetMsAt,
  parseNaiveLocal,
  zonedToInstant,
} from '../src/index.js';

interface GoldenCase {
  id: string;
  tz: string;
  local: string;
  kind: 'unique' | 'gap' | 'ambiguous';
  expected_utc: string;
}

const golden = JSON.parse(
  readFileSync(join(import.meta.dirname, 'golden', 'timezone-cases.json'), 'utf8'),
) as { cases: GoldenCase[] };

describe('golden file: naive local time → UTC instant (NFR-3)', () => {
  it.each(golden.cases)('$id ($kind)', (testCase) => {
    const fields = parseNaiveLocal(testCase.local);
    const instant = zonedToInstant(fields, testCase.tz);
    expect(new Date(instant).toISOString()).toBe(testCase.expected_utc);
  });

  it('has a case for every disambiguation kind — a suite of only easy cases proves nothing', () => {
    const kinds = new Set(golden.cases.map((c) => c.kind));
    expect(kinds).toEqual(new Set(['unique', 'gap', 'ambiguous']));
  });
});

describe('golden file: UTC instant → naive local time round-trips', () => {
  // Round-tripping only holds for unambiguous local times: by definition a gap has no
  // local representation and an ambiguous time has two instants.
  const unique = golden.cases.filter((c) => c.kind === 'unique');

  it.each(unique)('$id round-trips', (testCase) => {
    const instant = Date.parse(testCase.expected_utc);
    const zoned = instantToZoned(instant, testCase.tz);
    expect(zonedToInstant(zoned, testCase.tz)).toBe(instant);
  });

  it('reports the wall-clock fields a user would actually see', () => {
    // 2026-07-15T07:00Z is 09:00 in Zagreb (CEST, +2).
    expect(instantToZoned(Date.parse('2026-07-15T07:00:00.000Z'), 'Europe/Zagreb')).toEqual({
      year: 2026,
      month: 7,
      day: 15,
      hour: 9,
      minute: 0,
      second: 0,
    });
  });
});

describe('offsetMsAt', () => {
  it('returns the zone offset at a given instant, not the current one', () => {
    const hour = 3_600_000;
    expect(offsetMsAt(Date.parse('2026-01-15T12:00:00Z'), 'Europe/Zagreb')).toBe(hour);
    expect(offsetMsAt(Date.parse('2026-07-15T12:00:00Z'), 'Europe/Zagreb')).toBe(2 * hour);
    expect(offsetMsAt(Date.parse('2026-07-15T12:00:00Z'), 'Asia/Kolkata')).toBe(5.5 * hour);
    expect(offsetMsAt(Date.parse('2026-07-15T12:00:00Z'), 'America/New_York')).toBe(-4 * hour);
  });

  it('ignores sub-second precision rather than smearing it into the offset', () => {
    expect(offsetMsAt(Date.parse('2026-01-15T12:00:00.750Z'), 'Europe/Zagreb')).toBe(3_600_000);
  });
});

describe('disambiguation: reject', () => {
  it('throws on a local time that does not exist', () => {
    const fields = parseNaiveLocal('2026-03-08T02:30:00');
    expect(() => zonedToInstant(fields, 'America/New_York', { disambiguation: 'reject' })).toThrow(
      NonExistentLocalTimeError,
    );
  });

  it('throws on a local time that happens twice', () => {
    const fields = parseNaiveLocal('2026-11-01T01:30:00');
    expect(() => zonedToInstant(fields, 'America/New_York', { disambiguation: 'reject' })).toThrow(
      AmbiguousLocalTimeError,
    );
  });

  it('accepts an unambiguous local time', () => {
    const fields = parseNaiveLocal('2026-01-15T09:00:00');
    expect(zonedToInstant(fields, 'America/New_York', { disambiguation: 'reject' })).toBe(
      Date.parse('2026-01-15T14:00:00Z'),
    );
  });
});

describe('input validation', () => {
  it('rejects an unknown time zone id instead of silently falling back to UTC', () => {
    expect(() => offsetMsAt(0, 'Europe/Atlantis')).toThrow(InvalidTimeZoneError);
    expect(() => instantToZoned(0, 'Not/AZone')).toThrow(InvalidTimeZoneError);
  });

  it('rejects a string carrying a zone offset — the input is a naive wall time by definition', () => {
    expect(() => parseNaiveLocal('2026-01-15T09:00:00Z')).toThrow(/naive/i);
    expect(() => parseNaiveLocal('2026-01-15T09:00:00+01:00')).toThrow(/naive/i);
  });

  it('rejects a malformed local string', () => {
    expect(() => parseNaiveLocal('15/01/2026 09:00')).toThrow(/naive/i);
  });

  it('accepts a local string without seconds', () => {
    expect(parseNaiveLocal('2026-01-15T09:00')).toEqual({
      year: 2026,
      month: 1,
      day: 15,
      hour: 9,
      minute: 0,
      second: 0,
    });
  });
});
