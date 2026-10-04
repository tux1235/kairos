/**
 * ICS export (FR-10) — one `StoredEvent` in, one RFC 5545 `VEVENT` out.
 *
 * `packages/core` owns time-zone maths (CLAUDE.md §1); this file consumes `instantToZoned`
 * rather than re-deriving local wall-clock fields itself, the same discipline `packages/ui`'s
 * views already follow.
 *
 * **Design choice, worth knowing before this is extended:** a timed event's `DTSTART`/`DTEND`
 * carry `TZID=<iana-id>` with the *local* wall-clock time, not a `Z`-suffixed UTC instant. A
 * recurring event needs this — `RRULE:FREQ=WEEKLY` after a UTC-anchored `DTSTART` fires at the
 * same UTC instant every week regardless of DST, which is the wrong event an hour either side of
 * a transition. No `VTIMEZONE` block is emitted alongside it: every major consumer (Google,
 * Apple, Outlook) resolves a bare IANA id from `TZID` without one, and generating a correct
 * `VTIMEZONE` (transition rules, historical offsets) is real scope with no evidence yet that any
 * consumer here needs it. Revisit if one turns up that doesn't.
 *
 * **Line folding is by UTF-16 code unit, not UTF-8 octet** (RFC 5545 §3.1 wants the latter). Every
 * field here is either ASCII (dates, `UID`) or free text a person typed (`SUMMARY`, `LOCATION`,
 * `DESCRIPTION`) — the gap only shows on non-ASCII text past the fold column, and a slightly early
 * fold is a cosmetic difference no reader has failed on. Worth fixing only against a real report.
 *
 * **Single occurrences (#159, ADR-008 decision 3):** a cancelled `event_exception` is an `EXDATE`
 * on its series; an override is its own `VEVENT` with the series' `UID`, a `RECURRENCE-ID` and the
 * series' fields with the override on top. Both are written in the series' own zone, the form
 * `ics-import.ts` reads back.
 */
import { instantToZoned, type ZonedFields } from '@kairos/core';
import type { ScheduleNames, StoredEvent, StoredException } from '@kairos/db';
import { icsColourName } from './appearance.js';

const FOLD_COLUMN = 75;

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

/** `YYYYMMDD` — the all-day `VALUE=DATE` form. */
function formatIcsDate(fields: ZonedFields): string {
  return `${pad(fields.year, 4)}${pad(fields.month)}${pad(fields.day)}`;
}

/** `YYYYMMDDTHHMMSS`, local wall-clock — paired with a `TZID` parameter, never bare. */
function formatIcsLocalDateTime(fields: ZonedFields): string {
  return `${formatIcsDate(fields)}T${pad(fields.hour)}${pad(fields.minute)}${pad(fields.second)}`;
}

/** `YYYYMMDDTHHMMSSZ` — `DTSTAMP` is always UTC, RFC 5545 §3.8.7.2. */
function formatIcsUtcDateTime(instant: Date): string {
  const fields = instantToZoned(instant.getTime(), 'UTC');
  return `${formatIcsLocalDateTime(fields)}Z`;
}

/** RFC 5545 §3.3.11: backslash first, then the characters it introduces. */
function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** RFC 5545 §3.1: no content line may exceed 75 octets; continuations lead with one space. */
function foldLine(line: string): string {
  if (line.length <= FOLD_COLUMN) return line;
  const chunks: string[] = [line.slice(0, FOLD_COLUMN)];
  let rest = line.slice(FOLD_COLUMN);
  while (rest.length > 0) {
    chunks.push(rest.slice(0, FOLD_COLUMN - 1));
    rest = rest.slice(FOLD_COLUMN - 1);
  }
  return chunks.join('\r\n ');
}

function contentLine(name: string, value: string): string {
  return foldLine(`${name}:${value}`);
}

/** `TRANSP`/`STATUS` from `busy_status` — the only two ICS properties that read it. */
function busyStatusLines(busyStatus: StoredEvent['busy_status']): string[] {
  if (busyStatus === 'free') return ['TRANSP:TRANSPARENT', 'STATUS:CONFIRMED'];
  if (busyStatus === 'tentative') return ['TRANSP:OPAQUE', 'STATUS:TENTATIVE'];
  return ['TRANSP:OPAQUE', 'STATUS:CONFIRMED'];
}

/**
 * `alerts.ts`' signed minutes-before-start as an RFC 5545 `TRIGGER` duration, relative to
 * `DTSTART` (the property's default — no `VALUE=DATE-TIME`/`RELATED` param needed). The sign
 * flips: `alerts` is positive *before* the start, `TRIGGER` is negative *before* it.
 */
function triggerDuration(minutesBeforeStart: number): string {
  const offset = -minutesBeforeStart;
  const sign = offset < 0 ? '-' : '';
  const abs = Math.abs(offset);
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);
  const minutes = abs % 60;
  const dayPart = days > 0 ? `${days}D` : '';
  const timePart =
    hours > 0 || minutes > 0
      ? `T${hours > 0 ? `${hours}H` : ''}${minutes > 0 ? `${minutes}M` : ''}`
      : '';
  return `${sign}P${dayPart}${timePart || (dayPart ? '' : 'T0M')}`;
}

/** One `VALARM` per alert (ADR-008/#159): `ACTION` is the event's, not each alert's own — an
 * event has one `alarm` flag, not one per alert. `DISPLAY` requires `DESCRIPTION` (RFC 5545
 * §3.8.6.3); `AUDIO` does not. */
function valarmLines(event: StoredEvent): string[] {
  const action = event.alarm ? 'AUDIO' : 'DISPLAY';
  return event.alerts.flatMap((minutes) => [
    'BEGIN:VALARM',
    contentLine('ACTION', action),
    contentLine('TRIGGER', triggerDuration(minutes)),
    ...(action === 'DISPLAY' ? [contentLine('DESCRIPTION', escapeIcsText(event.title))] : []),
    'END:VALARM',
  ]);
}

/** `DTSTART`'s own form for an instant: `VALUE=DATE` all day, local time with `TZID` otherwise. */
function instantLine(name: string, instantIso: string, tz: string, allDay: boolean): string {
  const fields = instantToZoned(Date.parse(instantIso), tz);
  return allDay
    ? contentLine(`${name};VALUE=DATE`, formatIcsDate(fields))
    : contentLine(`${name};TZID=${tz}`, formatIcsLocalDateTime(fields));
}

/** An override as its own `VEVENT`: the series with the override on top, never repeating. A moved
 * start without its own end keeps the series' duration. */
function overrideVevent(series: StoredEvent, exception: StoredException, now: Date): string {
  if (exception.cancelled) throw new Error('a cancelled occurrence is an EXDATE, not a VEVENT');
  const override = exception.override_payload;
  const durationMs = Date.parse(series.end_utc) - Date.parse(series.start_utc);
  const startUtc = override.start_utc ?? exception.recurrence_id;
  const endUtc = override.end_utc ?? new Date(Date.parse(startUtc) + durationMs).toISOString();
  const ls = eventToVevent(
    { ...series, ...override, start_utc: startUtc, end_utc: endUtc, rrule: null },
    now,
  ).split('\r\n');
  // Straight after `UID` and any folded continuation of it, in the series' own zone and form.
  let afterUid = 2;
  while (ls[afterUid]?.startsWith(' ')) afterUid++;
  ls.splice(
    afterUid,
    0,
    instantLine('RECURRENCE-ID', exception.recurrence_id, series.tz, series.all_day),
  );
  return ls.join('\r\n');
}

/** One `StoredEvent` as one `VEVENT` — a series master, same as the row it comes from — followed
 * by one `VEVENT` per override among `exceptions` (#159). */
export function eventToVevent(
  event: StoredEvent,
  now: Date = new Date(),
  exceptions: StoredException[] = [],
): string {
  // ADR-009 decision 2: an event that already has a cross-provider uid (an earlier ICS import or
  // #157's Google sync) round-trips with that same identity instead of a fresh one derived from
  // the local row id — ics-import.ts has kept the parsed UID since #157; this is the other half.
  const uid = event.uid ?? `${event.id}@kairos.app`;
  const lines: string[] = ['BEGIN:VEVENT', contentLine('UID', uid)];

  if (event.all_day) {
    const start = instantToZoned(Date.parse(event.start_utc), event.tz);
    const end = instantToZoned(Date.parse(event.end_utc), event.tz);
    lines.push(
      contentLine('DTSTART;VALUE=DATE', formatIcsDate(start)),
      contentLine('DTEND;VALUE=DATE', formatIcsDate(end)),
    );
  } else {
    const start = instantToZoned(Date.parse(event.start_utc), event.tz);
    const end = instantToZoned(Date.parse(event.end_utc), event.tz);
    lines.push(
      contentLine(`DTSTART;TZID=${event.tz}`, formatIcsLocalDateTime(start)),
      contentLine(`DTEND;TZID=${event.tz}`, formatIcsLocalDateTime(end)),
    );
  }

  lines.push(contentLine('DTSTAMP', formatIcsUtcDateTime(now)));
  lines.push(contentLine('SUMMARY', escapeIcsText(event.title)));
  if (event.location !== null) lines.push(contentLine('LOCATION', escapeIcsText(event.location)));
  if (event.notes !== null) lines.push(contentLine('DESCRIPTION', escapeIcsText(event.notes)));
  if (event.url !== null) lines.push(contentLine('URL', event.url));
  // #284: RFC 7986's colour name nearest the event's own colour, and its tags.
  if (event.colour !== null) lines.push(contentLine('COLOR', icsColourName(event.colour)));
  if (event.tags.length > 0) {
    lines.push(contentLine('CATEGORIES', event.tags.map(escapeIcsText).join(',')));
  }
  // Stored verbatim in RFC 5545 property-value form (packages/core's parser produced it, or an
  // import did) — passthrough, not re-derived.
  if (event.rrule !== null) lines.push(contentLine('RRULE', event.rrule));
  const own = exceptions.filter((exception) => exception.event_id === event.id);
  for (const exception of own) {
    if (exception.cancelled) {
      lines.push(instantLine('EXDATE', exception.recurrence_id, event.tz, event.all_day));
    }
  }
  lines.push(...busyStatusLines(event.busy_status));
  lines.push(...valarmLines(event));

  lines.push('END:VEVENT');
  const overrides = own
    .filter((exception) => !exception.cancelled)
    .map((exception) => overrideVevent(event, exception, now));
  return [lines.join('\r\n'), ...overrides].join('\r\n');
}

/** A whole calendar's events as one `VCALENDAR`, with their exceptions (#159). */
export function calendarToIcs(
  calendarName: string,
  events: StoredEvent[],
  now: Date = new Date(),
  exceptions: StoredException[] = [],
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kairos//Kairos Calendar//EN',
    'CALSCALE:GREGORIAN',
    contentLine('X-WR-CALNAME', escapeIcsText(calendarName)),
    ...events.map((event) => eventToVevent(event, now, exceptions)),
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

/** A published schedule's version (#456): the solver contract's `Assignment`s, named. */
export interface PublishedScheduleIcs {
  job_id: string;
  version: number;
  published_at: string;
  names: ScheduleNames;
  assignments: { session_id: string; start: string; end: string; resource_id?: string }[];
}

/**
 * A published schedule as the `VCALENDAR` its feed serves (#456, D-3): one `VEVENT` per session.
 *
 * A session's `UID` is its key and its job's id, the same in every version, so a subscriber's
 * calendar app moves the event a new version moves instead of adding a second one. `SEQUENCE` is
 * the version less one, and `DTSTAMP` the moment it was published, so one version always reads
 * the same. A session is one placed instant, never a series, so its times are UTC (`Z`) and need
 * no `TZID`. Unnamed sessions and rooms read as the app shows them.
 */
export function scheduleToIcs(schedule: PublishedScheduleIcs): string {
  const { names } = schedule;
  const stamp = formatIcsUtcDateTime(new Date(schedule.published_at));
  const utc = (instant: string) => formatIcsUtcDateTime(new Date(instant));
  const vevents = schedule.assignments.map((assignment) => {
    const lines = [
      'BEGIN:VEVENT',
      contentLine('UID', escapeIcsText(`${assignment.session_id}.${schedule.job_id}@kairos.app`)),
      contentLine('DTSTAMP', stamp),
      contentLine('SEQUENCE', String(schedule.version - 1)),
      contentLine('DTSTART', utc(assignment.start)),
      contentLine('DTEND', utc(assignment.end)),
      contentLine(
        'SUMMARY',
        escapeIcsText(names.sessions[assignment.session_id] ?? 'Untitled session'),
      ),
    ];
    if (assignment.resource_id !== undefined) {
      const room = names.rooms[assignment.resource_id] ?? 'Untitled room';
      lines.push(contentLine('LOCATION', escapeIcsText(room)));
    }
    lines.push('TRANSP:OPAQUE', 'STATUS:CONFIRMED', 'END:VEVENT');
    return lines.join('\r\n');
  });
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kairos//Kairos Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    contentLine('X-WR-CALNAME', escapeIcsText(names.name.trim() || 'Kairos schedule')),
    ...vevents,
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}
