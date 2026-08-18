/**
 * The time-zone layer: naive wall-clock fields ⇄ UTC instants.
 *
 * Everything Kairos stores is a UTC instant plus an IANA time-zone id. Nothing in the system
 * is allowed to persist a naive local time — it is the single most common source of calendar
 * bugs (SSD §6.4). This module is the only place that knows how to cross that boundary.
 *
 * Pure: no I/O, no clock reads, no platform APIs beyond `Intl` (NFR-8).
 */

/** Naive wall-clock fields. Meaningless without a zone — that is the point. */
export interface ZonedFields {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * What to do when a wall-clock time maps to zero or two instants.
 *
 * `compatible` resolves using the offset in force *before* the transition, which pushes a
 * non-existent time forward past a spring-forward gap and picks the earlier of two instants at
 * a fall-back. It matches the Temporal proposal and RFC 5545 reader behaviour.
 * `reject` refuses, so a caller that must not guess can surface the problem to the user.
 */
export type Disambiguation = 'compatible' | 'reject';

export interface ZonedToInstantOptions {
  disambiguation?: Disambiguation;
}

export class InvalidTimeZoneError extends Error {
  constructor(readonly timeZone: string) {
    super(`Unknown IANA time zone: ${timeZone}`);
    this.name = 'InvalidTimeZoneError';
  }
}

export class NonExistentLocalTimeError extends Error {
  constructor(
    fields: ZonedFields,
    readonly timeZone: string,
  ) {
    super(
      `Local time ${formatFields(fields)} does not exist in ${timeZone} (clocks moved forward)`,
    );
    this.name = 'NonExistentLocalTimeError';
  }
}

export class AmbiguousLocalTimeError extends Error {
  constructor(
    fields: ZonedFields,
    readonly timeZone: string,
    readonly candidates: number[],
  ) {
    super(`Local time ${formatFields(fields)} occurs twice in ${timeZone} (clocks moved back)`);
    this.name = 'AmbiguousLocalTimeError';
  }
}

const MS_PER_DAY = 86_400_000;
const NAIVE_LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached) return cached;

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    throw new InvalidTimeZoneError(timeZone);
  }
  formatters.set(timeZone, formatter);
  return formatter;
}

function formatFields(fields: ZonedFields): string {
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${pad(fields.year, 4)}-${pad(fields.month)}-${pad(fields.day)}T${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)}`;
}

/** Parse a naive wall-clock string. Rejects anything carrying a zone or offset. */
export function parseNaiveLocal(value: string): ZonedFields {
  const match = NAIVE_LOCAL.exec(value);
  if (!match) {
    throw new TypeError(
      `Expected a naive local date-time like 2026-01-15T09:00:00 (no zone, no offset), got: ${value}`,
    );
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] ?? 0),
  };
}

/** The wall-clock fields shown in `timeZone` at a given UTC instant. */
export function instantToZoned(instantMs: number, timeZone: string): ZonedFields {
  const parts = formatterFor(timeZone).formatToParts(new Date(instantMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  };
}

/** The zone's UTC offset, in milliseconds, in force at a given instant. */
export function offsetMsAt(instantMs: number, timeZone: string): number {
  const zoned = instantToZoned(instantMs, timeZone);
  const asIfUtc = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second,
  );
  // Formatted parts have no sub-second component; compare like with like.
  return asIfUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * Resolve naive wall-clock fields to a UTC instant.
 *
 * A wall-clock time normally maps to exactly one instant, but at a DST transition it maps to
 * none (spring forward) or two (fall back). We probe the offsets a day either side of the
 * transition, then keep only the candidates that survive a round trip.
 */
export function zonedToInstant(
  fields: ZonedFields,
  timeZone: string,
  options: ZonedToInstantOptions = {},
): number {
  const disambiguation = options.disambiguation ?? 'compatible';

  const naiveAsUtc = Date.UTC(
    fields.year,
    fields.month - 1,
    fields.day,
    fields.hour,
    fields.minute,
    fields.second,
  );

  const offsetBefore = offsetMsAt(naiveAsUtc - MS_PER_DAY, timeZone);
  const offsetAfter = offsetMsAt(naiveAsUtc + MS_PER_DAY, timeZone);

  const candidates =
    offsetBefore === offsetAfter
      ? [naiveAsUtc - offsetBefore]
      : [naiveAsUtc - offsetBefore, naiveAsUtc - offsetAfter];

  // A candidate is real only if reading it back in the zone yields the fields we started from.
  const valid = candidates.filter(
    (candidate) => naiveAsUtc - offsetMsAt(candidate, timeZone) === candidate,
  );

  if (valid.length === 1) return valid[0] as number;

  if (valid.length === 0) {
    if (disambiguation === 'reject') throw new NonExistentLocalTimeError(fields, timeZone);
    // Spring-forward gap: use the pre-transition offset, which lands just after the gap.
    return naiveAsUtc - offsetBefore;
  }

  if (disambiguation === 'reject') throw new AmbiguousLocalTimeError(fields, timeZone, valid);
  // Fall-back ambiguity: take the earlier of the two instants.
  return Math.min(...valid);
}
