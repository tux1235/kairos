/**
 * ICS import (FR-10) — one RFC 5545 `VCALENDAR` in, `EventInput[]` out. The counterpart to
 * `ics-export.ts`, with the same time-zone discipline (`packages/core` owns the maths; this file
 * never derives wall-clock fields itself) but the reverse problem: a `VEVENT` can carry its start
 * and end three different ways — a bare UTC instant (`Z` suffix), a zoned local time
 * (`TZID=...`), or a floating local time with neither — and only the first two are unambiguous.
 * A floating time is resolved against `defaultTz` (the importing calendar's own zone) rather than
 * rejected outright: real-world exports produce it, and picking a zone explicitly and reporting
 * it (`EventInput.tz`) is the same discipline the rest of Kairos applies to "never naive local
 * time" — it is a stated resolution, not a silently kept guess.
 *
 * `DURATION` (an alternative to `DTEND`) is not supported — `eventToVevent` never emits it, and
 * nothing here has a fixture to test it against. An event using it is skipped, not guessed at.
 *
 * One bad `VEVENT` does not fail the whole file: `icsToEvents` collects a `skipped` entry (UID +
 * reason) per event it cannot place and returns everything else. FR-10 is data entering the
 * user's calendar — "9 of 10 events imported, one skipped because X" is a better failure than
 * the whole import silently producing nothing.
 *
 * `VALARM`s (ADR-008/#159) are read into `alerts`/`alarm` the same way `ics-export.ts` writes
 * them — a relative `TRIGGER` duration per alert, `alarm` true if any is `ACTION:AUDIO`. Unlike a
 * bad `VEVENT`, a `TRIGGER` this file cannot parse is dropped, not a reason to skip the event: a
 * reminder is not load-bearing the way `DTSTART` is.
 *
 * **Single occurrences (#223, #159):** RFC 5545 marks them two ways, and both come back as
 * `exceptions` keyed by the series' `UID` rather than as events. An `EXDATE` on a series is a
 * cancelled occurrence. A `VEVENT` carrying `RECURRENCE-ID` is an override of the series with the
 * same `UID`, holding only the fields that differ from it (ADR-008 decision 3), or a cancellation
 * if it says `STATUS:CANCELLED`. One whose series is not in the file is skipped with a reason: it
 * has nothing to attach to, and importing it as an event is the duplicate #223 was filed for.
 */
import { zonedToInstant, parseRRule, type ZonedFields } from '@kairos/core';
import type { EventInput, EventOverride } from '@kairos/db';
import { colourFromIcs, tagsFromProvider } from './appearance.js';
import { overrideFor, type OverrideField } from './occurrence.js';

export interface SkippedVevent {
  uid: string | null;
  reason: string;
}

/** One occurrence of the series whose `UID` is `uid` — the caller finds that series' row. */
export type ImportedException = { uid: string; recurrence_id: string } & (
  | { cancelled: true; override_payload: null }
  | { cancelled: false; override_payload: EventOverride }
);

export interface ImportResult {
  events: EventInput[];
  exceptions: ImportedException[];
  skipped: SkippedVevent[];
}

// Everything a VEVENT can carry for one occurrence.
const OVERRIDE_FIELDS: readonly OverrideField[] = [
  'title',
  'tz',
  'all_day',
  'location',
  'notes',
  'url',
  'busy_status',
  'alerts',
  'alarm',
];

interface ParsedLine {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** RFC 5545 §3.1: a continuation line starts with a single space or tab and joins the previous. */
function unfold(ics: string): string[] {
  const rawLines = ics.split(/\r\n|\r|\n/);
  const lines: string[] = [];
  for (const raw of rawLines) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && lines.length > 0) {
      lines[lines.length - 1] += raw.slice(1);
    } else if (raw.length > 0) {
      lines.push(raw);
    }
  }
  return lines;
}

/** `NAME;PARAM=value;...:value` — every property Kairos emits or reads fits this shape. */
function parseLine(line: string): ParsedLine {
  const colonIdx = line.indexOf(':');
  const head = colonIdx === -1 ? line : line.slice(0, colonIdx);
  const value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
  const [name, ...paramParts] = head.split(';');
  const params: Record<string, string> = {};
  for (const part of paramParts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
  }
  return { name: (name ?? '').toUpperCase(), params, value };
}

function splitVevents(lines: ParsedLine[]): ParsedLine[][] {
  const vevents: ParsedLine[][] = [];
  let current: ParsedLine[] | null = null;
  for (const line of lines) {
    if (line.name === 'BEGIN' && line.value === 'VEVENT') {
      current = [];
    } else if (line.name === 'END' && line.value === 'VEVENT') {
      if (current) vevents.push(current);
      current = null;
    } else if (current) {
      current.push(line);
    }
  }
  return vevents;
}

/** Pulls nested `BEGIN:<name>...END:<name>` blocks (`VALARM`) out of a `VEVENT`'s lines, so a
 * property inside one (`DESCRIPTION`, say) is never mistaken for the same-named property on the
 * event itself. */
function splitNestedComponent(
  lines: ParsedLine[],
  componentName: string,
): { nested: ParsedLine[][]; rest: ParsedLine[] } {
  const nested: ParsedLine[][] = [];
  const rest: ParsedLine[] = [];
  let current: ParsedLine[] | null = null;
  for (const line of lines) {
    if (line.name === 'BEGIN' && line.value === componentName) {
      current = [];
    } else if (line.name === 'END' && line.value === componentName) {
      if (current) nested.push(current);
      current = null;
    } else if (current) {
      current.push(line);
    } else {
      rest.push(line);
    }
  }
  return { nested, rest };
}

/** Reverses `escapeIcsText` — backslash-escaped `\\ ; , n N`. */
function unescapeIcsText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_match, ch: string) =>
    ch === 'n' || ch === 'N' ? '\n' : ch,
  );
}

const DATE_ONLY = /^(\d{4})(\d{2})(\d{2})$/;
const DATE_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/;

function parseIcsDate(value: string): ZonedFields {
  const match = DATE_ONLY.exec(value);
  if (!match) throw new Error(`Not a DATE value: ${value}`);
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: 0,
    minute: 0,
    second: 0,
  };
}

function parseIcsDateTime(value: string): { fields: ZonedFields; utc: boolean } {
  const match = DATE_TIME.exec(value);
  if (!match) throw new Error(`Not a DATE-TIME value: ${value}`);
  return {
    fields: {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
      hour: Number(match[4]),
      minute: Number(match[5]),
      second: Number(match[6]),
    },
    utc: match[7] === 'Z',
  };
}

interface ResolvedDateTime {
  instantMs: number;
  tz: string;
  allDay: boolean;
}

/** `DTSTART`/`DTEND` → a UTC instant plus the zone that produced it. */
function resolveDateTimeProperty(line: ParsedLine, defaultTz: string): ResolvedDateTime {
  if (line.params.VALUE === 'DATE') {
    const fields = parseIcsDate(line.value);
    return { instantMs: zonedToInstant(fields, defaultTz), tz: defaultTz, allDay: true };
  }
  const { fields, utc } = parseIcsDateTime(line.value);
  if (utc) {
    return {
      instantMs: Date.UTC(
        fields.year,
        fields.month - 1,
        fields.day,
        fields.hour,
        fields.minute,
        fields.second,
      ),
      tz: 'UTC',
      allDay: false,
    };
  }
  const tz = line.params.TZID ?? defaultTz;
  return { instantMs: zonedToInstant(fields, tz), tz, allDay: false };
}

/** `TRANSP`/`STATUS` → `busy_status` — the reverse of `busyStatusLines`. */
function busyStatusFrom(byName: Map<string, ParsedLine>): EventInput['busy_status'] {
  if (byName.get('TRANSP')?.value.toUpperCase() === 'TRANSPARENT') return 'free';
  if (byName.get('STATUS')?.value.toUpperCase() === 'TENTATIVE') return 'tentative';
  return 'busy';
}

const TRIGGER_DURATION = /^([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/** RFC 5545 §3.3.6 duration → whole minutes, signed the same way `TRIGGER` is (negative before
 * the anchor). `null` for anything not expressible as one (no match, or all-zero with no `T`). */
function parseTriggerMinutes(value: string): number | null {
  const match = TRIGGER_DURATION.exec(value);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const [, , weeks, days, hours, minutes, seconds] = match;
  const totalMinutes =
    Number(weeks ?? 0) * 7 * 1440 +
    Number(days ?? 0) * 1440 +
    Number(hours ?? 0) * 60 +
    Number(minutes ?? 0) +
    Number(seconds ?? 0) / 60;
  return sign * totalMinutes;
}

/** `VALARM`s → `alerts`/`alarm` (ADR-008/#159), the reverse of `ics-export.ts`'s `valarmLines`.
 * `alarm` is one flag per event, not one per alert — true if any `VALARM` is `ACTION:AUDIO`.
 * A `TRIGGER` this file cannot parse (an absolute `VALUE=DATE-TIME` trigger, or an unrecognised
 * duration) is skipped rather than failing the whole `VEVENT`: a reminder is not load-bearing the
 * way `DTSTART` is. */
function alertsFromValarms(valarms: ParsedLine[][]): { alerts: number[]; alarm: boolean } {
  const alerts: number[] = [];
  let alarm = false;
  for (const valarm of valarms) {
    const byName = firstByName(valarm);
    const trigger = byName.get('TRIGGER');
    if (!trigger || trigger.params.VALUE === 'DATE-TIME') continue;
    const offsetMinutes = parseTriggerMinutes(trigger.value);
    if (offsetMinutes === null) continue;
    const minutesBeforeStart = -offsetMinutes === 0 ? 0 : -offsetMinutes;
    alerts.push(minutesBeforeStart);
    if (byName.get('ACTION')?.value.toUpperCase() === 'AUDIO') alarm = true;
  }
  return { alerts, alarm };
}

function firstByName(group: ParsedLine[]): Map<string, ParsedLine> {
  const byName = new Map<string, ParsedLine>();
  for (const line of group) {
    if (!byName.has(line.name)) byName.set(line.name, line);
  }
  return byName;
}

/**
 * Parse a `VCALENDAR`'s events into `EventInput`s ready for `EventStore.createEvent`.
 *
 * `calendarId` is which Kairos calendar the import lands in — ICS has no such concept, so the
 * caller (whoever is driving the import) supplies it, same as a client already must when
 * creating an event through the API. `defaultTz` resolves an all-day or floating-local-time
 * `VEVENT`, and is typically the importing user's `home_tz`.
 */
export function icsToEvents(ics: string, calendarId: string, defaultTz: string): ImportResult {
  const lines = unfold(ics).map(parseLine);
  const events: EventInput[] = [];
  const exceptions: ImportedException[] = [];
  const skipped: SkippedVevent[] = [];
  // RECURRENCE-ID VEVENTs wait until every series in the file has been read.
  const overrides: { uid: string | null; recurrenceId: string; input: EventInput | null }[] = [];

  for (const group of splitVevents(lines)) {
    const { nested: valarms, rest } = splitNestedComponent(group, 'VALARM');
    const byName = firstByName(rest);
    const uid = byName.get('UID')?.value ?? null;

    try {
      const recurrenceIdLine = byName.get('RECURRENCE-ID');
      const recurrenceId = recurrenceIdLine
        ? new Date(resolveDateTimeProperty(recurrenceIdLine, defaultTz).instantMs).toISOString()
        : null;
      if (recurrenceId !== null && byName.get('STATUS')?.value.toUpperCase() === 'CANCELLED') {
        overrides.push({ uid, recurrenceId, input: null });
        continue;
      }

      if (byName.has('DURATION')) throw new Error('DURATION is not supported, only DTEND');

      const dtstart = byName.get('DTSTART');
      if (!dtstart) throw new Error('missing DTSTART');
      const dtend = byName.get('DTEND');
      if (!dtend) throw new Error('missing DTEND');
      const summary = byName.get('SUMMARY');
      if (!summary) throw new Error('missing SUMMARY');

      const start = resolveDateTimeProperty(dtstart, defaultTz);
      const end = resolveDateTimeProperty(dtend, defaultTz);
      if (end.instantMs <= start.instantMs) throw new Error('end is not after start');

      const rruleValue = byName.get('RRULE')?.value ?? null;
      if (rruleValue !== null) parseRRule(rruleValue); // validate; stored as the passthrough string

      const location = byName.get('LOCATION');
      const notes = byName.get('DESCRIPTION');
      const url = byName.get('URL');
      const { alerts, alarm } = alertsFromValarms(valarms);

      const input: EventInput = {
        calendar_id: calendarId,
        title: unescapeIcsText(summary.value),
        start_utc: new Date(start.instantMs).toISOString(),
        end_utc: new Date(end.instantMs).toISOString(),
        tz: start.tz,
        all_day: start.allDay,
        rrule: rruleValue,
        location: location ? unescapeIcsText(location.value) : null,
        notes: notes ? unescapeIcsText(notes.value) : null,
        url: url ? url.value : null,
        busy_status: busyStatusFrom(byName),
        alerts,
        alarm,
        // ADR-009 decision 2: the parsed UID stops being discarded — it's the cross-provider
        // identity key `groupByUid` (packages/core) and #157's provider sync key off.
        uid,
        // #284 / ADR-010: RFC 7986 COLOR as a palette colour, and every CATEGORIES line's values
        // as tags. Without them, the calendar's colour and no tags, as for one made by hand.
        colour: byName.has('COLOR') ? colourFromIcs(byName.get('COLOR')!.value) : null,
        tags: tagsFromProvider(
          rest
            .filter((line) => line.name === 'CATEGORIES')
            .flatMap((line) => line.value.split(/(?<!\\),/).map(unescapeIcsText)),
        ),
      };
      if (recurrenceId !== null) {
        overrides.push({ uid, recurrenceId, input });
        continue;
      }
      events.push(input);

      // Every EXDATE line, each possibly a comma-separated list, in the series' own form.
      const exdates = rest.filter((line) => line.name === 'EXDATE');
      if (exdates.length > 0 && uid === null) throw new Error('EXDATE on a series with no UID');
      for (const line of exdates) {
        for (const value of line.value.split(',')) {
          const { instantMs } = resolveDateTimeProperty({ ...line, value }, defaultTz);
          exceptions.push({
            uid: uid as string,
            recurrence_id: new Date(instantMs).toISOString(),
            cancelled: true,
            override_payload: null,
          });
        }
      }
    } catch (err) {
      skipped.push({ uid, reason: err instanceof Error ? err.message : String(err) });
    }
  }

  for (const { uid, recurrenceId, input } of overrides) {
    const series = events.find((event) => event.uid === uid && event.rrule !== null);
    if (uid === null || series === undefined) {
      skipped.push({ uid, reason: 'RECURRENCE-ID without its series in this file' });
      continue;
    }
    if (input === null) {
      exceptions.push({
        uid,
        recurrence_id: recurrenceId,
        cancelled: true,
        override_payload: null,
      });
      continue;
    }
    const override = overrideFor(series, input, recurrenceId, OVERRIDE_FIELDS);
    if (override !== null) {
      exceptions.push({
        uid,
        recurrence_id: recurrenceId,
        cancelled: false,
        override_payload: override,
      });
    }
  }

  return { events, exceptions, skipped };
}
