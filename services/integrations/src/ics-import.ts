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
 */
import { zonedToInstant, parseRRule, type ZonedFields } from '@kairos/core';
import type { EventInput } from '@kairos/db';

export interface SkippedVevent {
  uid: string | null;
  reason: string;
}

export interface ImportResult {
  events: EventInput[];
  skipped: SkippedVevent[];
}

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
  const skipped: SkippedVevent[] = [];

  for (const group of splitVevents(lines)) {
    const byName = firstByName(group);
    const uid = byName.get('UID')?.value ?? null;

    try {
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

      events.push({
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
      });
    } catch (err) {
      skipped.push({ uid, reason: err instanceof Error ? err.message : String(err) });
    }
  }

  return { events, skipped };
}
