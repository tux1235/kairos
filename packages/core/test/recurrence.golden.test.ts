import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandRecurrence, parseNaiveLocal, parseRRule } from '../src/index.js';
import type { ZonedFields } from '../src/index.js';

interface GoldenCase {
  id: string;
  dtstart_local: string;
  tz: string;
  rrule: string;
  exdate_local: string[];
  rdate_local: string[];
  expected_utc: string[];
}

const golden = JSON.parse(
  readFileSync(join(import.meta.dirname, 'golden', 'recurrence-cases.json'), 'utf8'),
) as { cases: GoldenCase[] };

/**
 * NFR-3: 200+ RFC 5545 recurrence cases green in CI. Most cases here (tz: "UTC") were generated
 * against the independent `rrule` npm package (v2.8.1) as an oracle — see
 * `scratchpad/rrule-oracle/generate.js` in the session that authored this file, not checked into
 * the repo, since it's a one-off generation script rather than something this suite runs. The
 * `dst-*` cases check a different concern (candidate-date generation stays in civil-calendar
 * space across a DST transition) against the already-verified `zonedToInstant` — see
 * `dst-generate.mjs` for why that's not circular. Regenerating the file only makes sense if the
 * case set itself is being grown or restructured, not for routine test runs.
 */
describe('golden file: RRULE expansion (NFR-3)', () => {
  it(`has at least 200 cases — the NFR-3 gate is a build failure below that`, () => {
    expect(golden.cases.length).toBeGreaterThanOrEqual(200);
  });

  it.each(golden.cases)('$id', (testCase) => {
    const dtstart = parseNaiveLocal(testCase.dtstart_local);
    const rule = parseRRule(testCase.rrule);
    const exdate = testCase.exdate_local.map((s): ZonedFields => parseNaiveLocal(s));
    const rdate = testCase.rdate_local.map((s): ZonedFields => parseNaiveLocal(s));

    const instants = expandRecurrence(dtstart, testCase.tz, rule, { exdate, rdate });

    expect(instants.map((ms) => new Date(ms).toISOString())).toEqual(testCase.expected_utc);
  });

  it('covers every top-level frequency', () => {
    const frequencies = new Set(golden.cases.map((c) => c.rrule.match(/FREQ=(\w+)/)?.[1]));
    expect(frequencies).toEqual(new Set(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']));
  });

  it('covers DST transitions in more than one time zone', () => {
    const dstCases = golden.cases.filter((c) => c.id.startsWith('dst-'));
    const zones = new Set(dstCases.map((c) => c.tz));
    expect(dstCases.length).toBeGreaterThan(0);
    expect(zones.size).toBeGreaterThan(1);
  });
});
