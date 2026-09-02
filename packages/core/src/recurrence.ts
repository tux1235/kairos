/**
 * The RRULE expansion engine (FR-5, NFR-3), built on the time-zone layer.
 *
 * A recurrence is expanded in the *civil calendar* — plain year/month/day arithmetic, timezone-
 * free — and only the final wall-clock candidates are resolved to UTC instants via
 * `zonedToInstant`. That ordering is what keeps a recurring event's local time stable across a
 * DST transition: the wall clock is what the rule describes, the instant is a derived fact.
 *
 * Scope: FREQ=DAILY/WEEKLY/MONTHLY/YEARLY with INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY,
 * BYMONTH and WKST — the patterns an actual calendar app needs. SECONDLY/MINUTELY/HOURLY and
 * BYSETPOS/BYWEEKNO/BYYEARDAY/BYHOUR/BYMINUTE/BYSECOND are not implemented; parsing one throws
 * `UnsupportedRRuleError` rather than silently producing a wrong recurrence (SSD's "fail loudly"
 * rule, applied here too). "This and all future" edits and detached instance overrides
 * (`event_exception`) are a separate layer on top of this module, not part of it.
 */

import { type ZonedFields, zonedToInstant } from './timezone.js';

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

/** 0 = Sunday .. 6 = Saturday — matches `Date#getUTCDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface ByDayRule {
  /** `null` means "every such weekday", otherwise the nth occurrence in the period (may be negative). */
  ordinal: number | null;
  weekday: Weekday;
}

export type RecurrenceUntil =
  | { kind: 'date'; year: number; month: number; day: number }
  | { kind: 'datetime'; year: number; month: number; day: number; instantMs: number };

export interface RRule {
  freq: Frequency;
  interval: number;
  count?: number;
  until?: RecurrenceUntil;
  byDay?: ByDayRule[];
  byMonthDay?: number[];
  byMonth?: number[];
  wkst: Weekday;
}

export class RRuleParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RRuleParseError';
  }
}

export class UnsupportedRRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedRRuleError';
  }
}

export class UnboundedRecurrenceError extends Error {
  constructor() {
    super(
      'RRULE has no COUNT, UNTIL, or rangeEnd — expanding it would iterate forever. ' +
        'Pass a rangeEnd to bound the query.',
    );
    this.name = 'UnboundedRecurrenceError';
  }
}

const MS_PER_DAY = 86_400_000;
const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const SUPPORTED_FREQ: Frequency[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const RECOGNISED_UNSUPPORTED_KEYS = new Set([
  'BYSETPOS',
  'BYWEEKNO',
  'BYYEARDAY',
  'BYHOUR',
  'BYMINUTE',
  'BYSECOND',
]);

function parseWeekdayCode(code: string): Weekday {
  const index = WEEKDAY_CODES.indexOf(code as (typeof WEEKDAY_CODES)[number]);
  if (index === -1) throw new RRuleParseError(`Not a weekday code: ${code}`);
  return index as Weekday;
}

function parseByDay(value: string): ByDayRule[] {
  return value.split(',').map((token) => {
    const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token);
    if (!match) throw new RRuleParseError(`Malformed BYDAY token: ${token}`);
    const [, ordinalStr, code] = match;
    return { ordinal: ordinalStr ? Number(ordinalStr) : null, weekday: parseWeekdayCode(code!) };
  });
}

function parseIntList(key: string, value: string, min: number, max: number): number[] {
  return value.split(',').map((token) => {
    const n = Number(token);
    if (!Number.isInteger(n) || n < min || n > max || n === 0) {
      throw new RRuleParseError(`Invalid ${key} value: ${token}`);
    }
    return n;
  });
}

function parseUntil(value: string): RecurrenceUntil {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!match) throw new RRuleParseError(`Malformed UNTIL: ${value}`);
  const [, y, mo, d, h, mi, s, z] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (h === undefined) return { kind: 'date', year, month, day };
  if (!z) throw new RRuleParseError(`UNTIL with a time must be UTC (trailing Z): ${value}`);
  return {
    kind: 'datetime',
    year,
    month,
    day,
    instantMs: Date.UTC(year, month - 1, day, Number(h), Number(mi), Number(s)),
  };
}

/** Parse an RFC 5545 RRULE value (everything after `RRULE:`). */
export function parseRRule(value: string): RRule {
  const parts = new Map<string, string>();
  for (const segment of value.split(';')) {
    const eq = segment.indexOf('=');
    if (eq === -1) throw new RRuleParseError(`Malformed rule segment: ${segment}`);
    parts.set(segment.slice(0, eq), segment.slice(eq + 1));
  }

  for (const key of parts.keys()) {
    if (RECOGNISED_UNSUPPORTED_KEYS.has(key)) {
      throw new UnsupportedRRuleError(`${key} is not supported by this engine`);
    }
  }

  const freq = parts.get('FREQ');
  if (!freq) throw new RRuleParseError('RRULE is missing FREQ');
  if (!SUPPORTED_FREQ.includes(freq as Frequency)) {
    throw new UnsupportedRRuleError(`FREQ=${freq} is not supported by this engine`);
  }

  const intervalStr = parts.get('INTERVAL');
  const interval = intervalStr ? Number(intervalStr) : 1;
  if (!Number.isInteger(interval) || interval < 1) {
    throw new RRuleParseError(`Invalid INTERVAL: ${intervalStr}`);
  }

  const countStr = parts.get('COUNT');
  const untilStr = parts.get('UNTIL');
  if (countStr && untilStr) {
    throw new RRuleParseError('COUNT and UNTIL are mutually exclusive (RFC 5545 §3.3.10)');
  }
  const count = countStr ? Number(countStr) : undefined;
  if (countStr && (!Number.isInteger(count) || count! < 1)) {
    throw new RRuleParseError(`Invalid COUNT: ${countStr}`);
  }

  const wkstStr = parts.get('WKST');
  const wkst = wkstStr ? parseWeekdayCode(wkstStr) : 1;

  const rule: RRule = { freq: freq as Frequency, interval, wkst };
  if (count !== undefined) rule.count = count;
  if (untilStr) rule.until = parseUntil(untilStr);
  if (parts.has('BYDAY')) rule.byDay = parseByDay(parts.get('BYDAY')!);
  if (parts.has('BYMONTHDAY'))
    rule.byMonthDay = parseIntList('BYMONTHDAY', parts.get('BYMONTHDAY')!, -31, 31);
  if (parts.has('BYMONTH')) rule.byMonth = parseIntList('BYMONTH', parts.get('BYMONTH')!, 1, 12);

  if (
    rule.freq === 'YEARLY' &&
    !rule.byMonth?.length &&
    ((rule.byDay?.length ?? 0) > 0 || (rule.byMonthDay?.length ?? 0) > 0)
  ) {
    // RFC 5545 scopes BYDAY/BYMONTHDAY to the whole year when BYMONTH is absent (e.g. "the
    // 20th Monday of the year"). This engine only resolves BYDAY/BYMONTHDAY within specific
    // months, so that combination would silently search only DTSTART's own month rather than
    // failing loudly — refuse it instead of producing a quietly wrong recurrence.
    throw new UnsupportedRRuleError(
      'YEARLY with BYDAY or BYMONTHDAY requires BYMONTH in this engine — year-wide day rules are not supported',
    );
  }

  return rule;
}

interface CivilDate {
  year: number;
  month: number; // 1-12
  day: number;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function civilWeekday(date: CivilDate): Weekday {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay() as Weekday;
}

function civilEpochDay(date: CivilDate): number {
  return Date.UTC(date.year, date.month - 1, date.day);
}

function fromEpochDay(epochMs: number): CivilDate {
  const d = new Date(epochMs);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function compareCivilDate(a: CivilDate, b: CivilDate): number {
  return civilEpochDay(a) - civilEpochDay(b);
}

function addMonths(date: CivilDate, months: number): CivilDate {
  const total = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return { year, month, day: date.day };
}

/** The nth (or, if negative, nth-from-end) weekday in the month. `null` if it doesn't exist. */
function nthWeekdayOfMonth(
  year: number,
  month: number,
  weekday: Weekday,
  ordinal: number,
): CivilDate | null {
  const dim = daysInMonth(year, month);
  if (ordinal > 0) {
    const firstWeekday = civilWeekday({ year, month, day: 1 });
    const firstMatch = 1 + ((weekday - firstWeekday + 7) % 7);
    const day = firstMatch + (ordinal - 1) * 7;
    return day <= dim ? { year, month, day } : null;
  }
  const lastWeekday = civilWeekday({ year, month, day: dim });
  const lastMatch = dim - ((lastWeekday - weekday + 7) % 7);
  const day = lastMatch + (ordinal + 1) * 7;
  return day >= 1 ? { year, month, day } : null;
}

function allWeekdaysInMonth(year: number, month: number, weekday: Weekday): CivilDate[] {
  const dim = daysInMonth(year, month);
  const out: CivilDate[] = [];
  for (let day = 1; day <= dim; day++) {
    if (civilWeekday({ year, month, day }) === weekday) out.push({ year, month, day });
  }
  return out;
}

/** BYMONTHDAY/BYDAY resolution shared by MONTHLY and each month visited by YEARLY. */
function daysForMonth(year: number, month: number, rule: RRule, fallbackDay: number): CivilDate[] {
  if (rule.byMonthDay?.length) {
    const dim = daysInMonth(year, month);
    return rule.byMonthDay
      .map((n) => (n > 0 ? n : dim + n + 1))
      .filter((day) => day >= 1 && day <= dim)
      .map((day) => ({ year, month, day }))
      .sort(compareCivilDate);
  }
  if (rule.byDay?.length) {
    const days: CivilDate[] = [];
    for (const { ordinal, weekday } of rule.byDay) {
      if (ordinal === null) {
        days.push(...allWeekdaysInMonth(year, month, weekday));
      } else {
        const d = nthWeekdayOfMonth(year, month, weekday, ordinal);
        if (d) days.push(d);
      }
    }
    return days.sort(compareCivilDate);
  }
  const dim = daysInMonth(year, month);
  return fallbackDay <= dim ? [{ year, month, day: fallbackDay }] : [];
}

function* dailyCandidates(dtstartCivil: CivilDate, interval: number): Generator<CivilDate> {
  let cursor = civilEpochDay(dtstartCivil);
  const stepMs = interval * MS_PER_DAY;
  while (true) {
    yield fromEpochDay(cursor);
    cursor += stepMs;
  }
}

function* weeklyCandidates(dtstartCivil: CivilDate, rule: RRule): Generator<CivilDate> {
  const dtstartWeekday = civilWeekday(dtstartCivil);
  const weekdays = rule.byDay?.length ? rule.byDay.map((b) => b.weekday) : [dtstartWeekday];
  const diffToWeekStart = (dtstartWeekday - rule.wkst + 7) % 7;
  const weekStartEpoch = civilEpochDay(dtstartCivil) - diffToWeekStart * MS_PER_DAY;
  const stepMs = rule.interval * 7 * MS_PER_DAY;
  const offsets = weekdays
    .map((wd) => ((wd - rule.wkst + 7) % 7) * MS_PER_DAY)
    .sort((a, b) => a - b);

  let weekBase = weekStartEpoch;
  while (true) {
    for (const offset of offsets) yield fromEpochDay(weekBase + offset);
    weekBase += stepMs;
  }
}

function* monthlyCandidates(dtstartCivil: CivilDate, rule: RRule): Generator<CivilDate> {
  let cursor: CivilDate = { year: dtstartCivil.year, month: dtstartCivil.month, day: 1 };
  while (true) {
    yield* daysForMonth(cursor.year, cursor.month, rule, dtstartCivil.day);
    cursor = addMonths(cursor, rule.interval);
  }
}

function* yearlyCandidates(dtstartCivil: CivilDate, rule: RRule): Generator<CivilDate> {
  const months = rule.byMonth?.length
    ? [...rule.byMonth].sort((a, b) => a - b)
    : [dtstartCivil.month];
  let year = dtstartCivil.year;
  while (true) {
    const days: CivilDate[] = [];
    for (const month of months) days.push(...daysForMonth(year, month, rule, dtstartCivil.day));
    yield* days.sort(compareCivilDate);
    year += rule.interval;
  }
}

function candidateDates(dtstartCivil: CivilDate, rule: RRule): Generator<CivilDate> {
  switch (rule.freq) {
    case 'DAILY':
      return dailyCandidates(dtstartCivil, rule.interval);
    case 'WEEKLY':
      return weeklyCandidates(dtstartCivil, rule);
    case 'MONTHLY':
      return monthlyCandidates(dtstartCivil, rule);
    case 'YEARLY':
      return yearlyCandidates(dtstartCivil, rule);
  }
}

function pastUntil(
  date: CivilDate,
  timeFields: ZonedFields,
  timeZone: string,
  until: RecurrenceUntil,
): boolean {
  if (until.kind === 'date') {
    return compareCivilDate(date, until) > 0;
  }
  const instant = zonedToInstant({ ...timeFields, ...date }, timeZone);
  return instant > until.instantMs;
}

export interface ExpandOptions {
  /** Extra explicit occurrences (same tz as `dtstart`), outside the RRULE pattern. */
  rdate?: ZonedFields[];
  /** Occurrences to exclude, matched by exact wall-clock fields against dtstart's tz. */
  exdate?: ZonedFields[];
  /** Inclusive lower bound on the returned instants, in ms since epoch. */
  rangeStart?: number;
  /** Exclusive upper bound on the returned instants, in ms since epoch. Required to bound a rule with no COUNT/UNTIL. */
  rangeEnd?: number;
}

function fieldsKey(f: ZonedFields): string {
  return `${f.year}-${f.month}-${f.day}T${f.hour}:${f.minute}:${f.second}`;
}

/**
 * Expand a recurrence into UTC instants (ms since epoch), sorted ascending.
 *
 * `dtstart`'s hour/minute/second is carried onto every generated candidate date — RRULE varies
 * the date, not the time of day. COUNT is consumed by the raw pattern before EXDATE is applied
 * (RFC 5545 §3.8.5.1: an excluded date still uses up a COUNT slot), so a rule with EXDATE hits
 * can legitimately return fewer than COUNT occurrences.
 */
export function expandRecurrence(
  dtstart: ZonedFields,
  timeZone: string,
  rule: RRule,
  options: ExpandOptions = {},
): number[] {
  if (rule.count === undefined && rule.until === undefined && options.rangeEnd === undefined) {
    throw new UnboundedRecurrenceError();
  }

  const dtstartCivil: CivilDate = { year: dtstart.year, month: dtstart.month, day: dtstart.day };
  const exkeys = new Set((options.exdate ?? []).map(fieldsKey));

  const raw: ZonedFields[] = [];
  let produced = 0;
  for (const date of candidateDates(dtstartCivil, rule)) {
    if (compareCivilDate(date, dtstartCivil) < 0) continue;
    if (rule.until && pastUntil(date, dtstart, timeZone, rule.until)) break;

    const fields = { ...dtstart, ...date };
    if (options.rangeEnd !== undefined && zonedToInstant(fields, timeZone) >= options.rangeEnd) {
      break;
    }

    produced++;
    raw.push(fields);
    if (rule.count !== undefined && produced >= rule.count) break;
  }

  const withRdates = [...raw, ...(options.rdate ?? [])];
  const kept = withRdates.filter((f) => !exkeys.has(fieldsKey(f)));

  const instants = [...new Set(kept.map((f) => zonedToInstant(f, timeZone)))].sort((a, b) => a - b);

  return instants.filter(
    (ms) =>
      (options.rangeStart === undefined || ms >= options.rangeStart) &&
      (options.rangeEnd === undefined || ms < options.rangeEnd),
  );
}
