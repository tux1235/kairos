/**
 * #158: an Outlook / Microsoft 365 calendar on the mirror model #157 set up for Google (SSD §6.6).
 *
 * **Pull** lists the calendar's single events and series masters every sync and diffs them by id
 * and `@odata.etag` — Graph's delta query only covers expanded occurrences, never series masters,
 * which is what Kairos stores (FR-5: recurrence is expanded client-side). An unchanged etag costs
 * nothing but the listing; a vanished id is deleted. For a changed series, its occurrences inside
 * a window (90 days back, 400 ahead) come from `/instances`: an `exception` is an override holding
 * only the fields that differ (ADR-008 decision 3); an occurrence the series should have but Graph
 * no longer returns was cancelled (found by expanding the RRULE with `packages/core`).
 *
 * **Push** creates or `If-Match`-patches changed events; a `412` means Outlook's copy moved and
 * the provider wins (re-read, overwrite, record). A changed exception patches or deletes its one
 * instance. Invitees go up as `attendees` — Outlook sends the invitations itself (#161) — and
 * replies come back as `rsvp_status`.
 *
 * Recurrence is converted both ways between RRULE and Graph's `patternedRecurrence`. Everything
 * Graph can express round-trips; an RRULE it cannot (two different ordinals, several months, a
 * fifth weekday) fails that one event's push with a reason rather than writing something else.
 *
 * Not propagated, the same as Google: a locally deleted event (no tombstone). COUNTER (a proposed
 * new time) is not read yet — it needs somewhere to live (a migration).
 */
import {
  expandRecurrence,
  instantToZoned,
  parseRRule,
  zonedToInstant,
  type ByDayRule,
  type Weekday,
} from '@kairos/core';
import type {
  EventInput,
  EventPatch,
  EventStore,
  ExceptionInput,
  ParticipantInput,
  ProviderTombstone,
  StoredEvent,
  StoredException,
  StoredParticipant,
  SyncCalendar,
} from '@kairos/db';
import { colourFromOutlookCategory, pulledAppearance, tagsFromProvider } from './appearance.js';
import { PreconditionFailedError } from './google-client.js';
import { drainTombstones, UntellableError, type DrainSummary } from './tombstone-drain.js';
import { needsPush, type PullSummary, type PushSummary } from './google-sync.js';
import {
  createMicrosoftEvent,
  deleteMicrosoftEvent,
  getMicrosoftEvent,
  listMicrosoftCategoryColours,
  listMicrosoftEvents,
  listMicrosoftInstances,
  MicrosoftAuthError,
  respondToMicrosoftEvent,
  updateMicrosoftEvent,
  type GraphAttendee,
  type GraphDateTime,
  type GraphEvent,
  type GraphEventWrite,
  type GraphRecurrence,
} from './microsoft-client.js';
import { overrideFor, type OverrideField } from './occurrence.js';
import { pendingReplies, settleReply } from './reply.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ICAL_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const INDEX_ORDINAL = { first: 1, second: 2, third: 3, fourth: 4, last: -1 } as const;
type GraphIndex = keyof typeof INDEX_ORDINAL;

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_BACK_MS = 90 * DAY_MS;
const WINDOW_AHEAD_MS = 400 * DAY_MS;
const ALL_EVENTS_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

// What an Outlook occurrence can carry on its own besides its time.
const OVERRIDE_FIELDS: readonly OverrideField[] = ['title', 'location', 'notes', 'busy_status'];

/** Windows zone names Graph may report, for the zones Kairos's users are in; anything else falls
 * back to the calendar's zone. The instant never depends on this (reads are in UTC). */
const WINDOWS_ZONES: Record<string, string> = {
  UTC: 'UTC',
  'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'Romance Standard Time': 'Europe/Paris',
  'GTB Standard Time': 'Europe/Bucharest',
  'FLE Standard Time': 'Europe/Kiev',
  'Russian Standard Time': 'Europe/Moscow',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'AUS Eastern Standard Time': 'Australia/Sydney',
};

function ianaZone(name: string | undefined): string | undefined {
  if (!name) return undefined;
  if (/^tzone:\/\/Microsoft\/Utc$/i.test(name)) return 'UTC';
  if (WINDOWS_ZONES[name]) return WINDOWS_ZONES[name];
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return name;
  } catch {
    return undefined;
  }
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

function civilDate(fields: { year: number; month: number; day: number }): string {
  return `${pad(fields.year, 4)}-${pad(fields.month)}-${pad(fields.day)}`;
}

/** A Graph date-time as an instant — UTC when asked for (`Prefer`), else its own zone. */
function toInstant(value: GraphDateTime): number {
  const wall = value.dateTime.slice(0, 19);
  const zone = ianaZone(value.timeZone) ?? 'UTC';
  if (zone === 'UTC') return Date.parse(`${wall}Z`);
  const [date, time] = wall.split('T') as [string, string];
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const [hour, minute, second] = time.split(':').map(Number) as [number, number, number];
  return zonedToInstant({ year, month, day, hour, minute, second }, zone);
}

/** An all-day date read in `tz`, the way ADR-008 decision 1 stores it: midnight there. */
function midnightOf(date: string, tz: string): number {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return zonedToInstant({ year, month, day, hour: 0, minute: 0, second: 0 }, tz);
}

/** Graph's `patternedRecurrence` as an RRULE value (no `RRULE:` prefix). */
export function graphRecurrenceToRRule(recurrence: GraphRecurrence): string {
  const { pattern, range } = recurrence;
  const byDay = (ordinal?: number) =>
    (pattern.daysOfWeek ?? [])
      .map((day) => `${ordinal ?? ''}${ICAL_DAYS[DAYS.indexOf(day.toLowerCase())]}`)
      .join(',');
  const ordinal = INDEX_ORDINAL[(pattern.index ?? 'first') as GraphIndex];
  const parts: string[] = [];
  switch (pattern.type) {
    case 'daily':
      parts.push('FREQ=DAILY');
      break;
    case 'weekly':
      parts.push('FREQ=WEEKLY', `BYDAY=${byDay()}`);
      break;
    case 'absoluteMonthly':
      parts.push('FREQ=MONTHLY', `BYMONTHDAY=${pattern.dayOfMonth}`);
      break;
    case 'relativeMonthly':
      parts.push('FREQ=MONTHLY', `BYDAY=${byDay(ordinal)}`);
      break;
    case 'absoluteYearly':
      parts.push('FREQ=YEARLY', `BYMONTH=${pattern.month}`, `BYMONTHDAY=${pattern.dayOfMonth}`);
      break;
    case 'relativeYearly':
      parts.push('FREQ=YEARLY', `BYMONTH=${pattern.month}`, `BYDAY=${byDay(ordinal)}`);
      break;
  }
  if (pattern.interval > 1) parts.push(`INTERVAL=${pattern.interval}`);
  if (range.type === 'numbered' && range.numberOfOccurrences !== undefined) {
    parts.push(`COUNT=${range.numberOfOccurrences}`);
  }
  if (range.type === 'endDate' && range.endDate) {
    parts.push(`UNTIL=${range.endDate.replaceAll('-', '')}`);
  }
  return parts.join(';');
}

/** An RRULE Graph cannot express — that event's push fails with this reason. */
export class UnsupportedRecurrenceError extends Error {
  override name = 'UnsupportedRecurrenceError';
}

function toIndex(ordinal: number): GraphIndex {
  const found = (Object.keys(INDEX_ORDINAL) as GraphIndex[]).find(
    (key) => INDEX_ORDINAL[key] === ordinal,
  );
  if (found === undefined) {
    throw new UnsupportedRecurrenceError(`Outlook has no "${ordinal}th weekday" recurrence`);
  }
  return found;
}

/** An RRULE as Graph's `patternedRecurrence`, starting on the series' first date in `tz`. */
export function rruleToGraphRecurrence(
  rrule: string,
  startUtc: string,
  tz: string,
): GraphRecurrence {
  const rule = parseRRule(rrule);
  const start = instantToZoned(Date.parse(startUtc), tz);
  const startWeekday = new Date(Date.UTC(start.year, start.month - 1, start.day)).getUTCDay();
  const days: ByDayRule[] = rule.byDay ?? [];
  const plain = days.filter((day) => day.ordinal === null);
  const ordinals = [...new Set(days.filter((d) => d.ordinal !== null).map((d) => d.ordinal))];
  const names = (list: { weekday: Weekday }[]) => list.map((day) => DAYS[day.weekday]!);
  const monthDays = rule.byMonthDay ?? [];
  const months = rule.byMonth ?? [];
  const unsupported = () =>
    new UnsupportedRecurrenceError(`Outlook cannot express the recurrence ${rrule}`);
  const relative = ordinals.length === 1 && plain.length === 0 && monthDays.length === 0;

  let pattern: GraphRecurrence['pattern'];
  switch (rule.freq) {
    case 'DAILY':
      if (days.length > 0 || monthDays.length > 0 || months.length > 0) throw unsupported();
      pattern = { type: 'daily', interval: rule.interval };
      break;
    case 'WEEKLY':
      if (ordinals.length > 0 || monthDays.length > 0 || months.length > 0) throw unsupported();
      pattern = {
        type: 'weekly',
        interval: rule.interval,
        daysOfWeek: plain.length > 0 ? names(plain) : [DAYS[startWeekday]!],
        firstDayOfWeek: DAYS[rule.wkst],
      };
      break;
    case 'MONTHLY':
      if (months.length > 0) throw unsupported();
      if (relative) {
        pattern = {
          type: 'relativeMonthly',
          interval: rule.interval,
          daysOfWeek: names(days),
          index: toIndex(ordinals[0] as number),
        };
      } else if (days.length === 0 && monthDays.length <= 1) {
        pattern = {
          type: 'absoluteMonthly',
          interval: rule.interval,
          dayOfMonth: monthDays[0] ?? start.day,
        };
      } else throw unsupported();
      break;
    case 'YEARLY':
      if (months.length > 1) throw unsupported();
      if (relative) {
        pattern = {
          type: 'relativeYearly',
          interval: rule.interval,
          month: months[0] ?? start.month,
          daysOfWeek: names(days),
          index: toIndex(ordinals[0] as number),
        };
      } else if (days.length === 0 && monthDays.length <= 1) {
        pattern = {
          type: 'absoluteYearly',
          interval: rule.interval,
          month: months[0] ?? start.month,
          dayOfMonth: monthDays[0] ?? start.day,
        };
      } else throw unsupported();
      break;
  }

  const startDate = civilDate(start);
  let range: GraphRecurrence['range'];
  if (rule.count !== undefined) {
    range = {
      type: 'numbered',
      startDate,
      numberOfOccurrences: rule.count,
      recurrenceTimeZone: tz,
    };
  } else if (rule.until !== undefined) {
    const until =
      rule.until.kind === 'date' ? rule.until : instantToZoned(rule.until.instantMs, tz);
    range = { type: 'endDate', startDate, endDate: civilDate(until), recurrenceTimeZone: tz };
  } else {
    range = { type: 'noEnd', startDate, recurrenceTimeZone: tz };
  }
  return { pattern, range };
}

/** Like Google's, `colour`/`tags` are never returned: an update must not reset the user's own. */
export function mapGraphEventToInput(
  event: GraphEvent,
  calendarId: string,
  calendarTz: string,
): Omit<EventInput, 'colour' | 'tags'> {
  const allDay = event.isAllDay === true;
  const tz = allDay ? calendarTz : (ianaZone(event.originalStartTimeZone) ?? calendarTz);
  const startMs = allDay
    ? midnightOf(event.start.dateTime.slice(0, 10), calendarTz)
    : toInstant(event.start);
  const endMs = allDay
    ? midnightOf(event.end.dateTime.slice(0, 10), calendarTz)
    : toInstant(event.end);
  const notes = event.body?.contentType === 'text' ? event.body.content : (event.bodyPreview ?? '');
  return {
    calendar_id: calendarId,
    title: event.subject ?? '',
    start_utc: new Date(startMs).toISOString(),
    end_utc: new Date(endMs).toISOString(),
    tz,
    all_day: allDay,
    rrule:
      event.type === 'seriesMaster' && event.recurrence
        ? graphRecurrenceToRRule(event.recurrence)
        : null,
    location: event.location?.displayName || null,
    notes: notes || null,
    url: null,
    busy_status:
      event.showAs === 'free' ? 'free' : event.showAs === 'tentative' ? 'tentative' : 'busy',
    alerts: [],
    alarm: false,
    uid: event.iCalUId ?? null,
  };
}

function graphDateTime(instantIso: string, tz: string, allDay: boolean): GraphDateTime {
  const fields = instantToZoned(Date.parse(instantIso), tz);
  const time = allDay
    ? '00:00:00'
    : `${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)}`;
  return { dateTime: `${civilDate(fields)}T${time}`, timeZone: tz };
}

/** One Kairos event as Graph's write — invitees included when there are any (#161). */
export function mapStoredEventToGraphWrite(
  event: Pick<
    StoredEvent,
    | 'title'
    | 'notes'
    | 'start_utc'
    | 'end_utc'
    | 'tz'
    | 'all_day'
    | 'location'
    | 'busy_status'
    | 'rrule'
    | 'tags'
  >,
  participants: StoredParticipant[] = [],
): GraphEventWrite {
  const invitees = participants.filter((p) => p.role !== 'organiser');
  return {
    subject: event.title,
    body: { contentType: 'text', content: event.notes ?? '' },
    start: graphDateTime(event.start_utc, event.tz, event.all_day),
    end: graphDateTime(event.end_utc, event.tz, event.all_day),
    isAllDay: event.all_day,
    location: { displayName: event.location ?? '' },
    showAs: event.busy_status,
    // #284: tags are categories; Outlook has no event colour of its own to write.
    categories: event.tags,
    recurrence:
      event.rrule === null ? null : rruleToGraphRecurrence(event.rrule, event.start_utc, event.tz),
    ...(invitees.length === 0
      ? {}
      : {
          attendees: invitees.map((p) => ({
            emailAddress: { address: p.email },
            type: p.role === 'optional' ? 'optional' : 'required',
          })),
        }),
  };
}

const RSVP: Record<string, ParticipantInput['rsvp_status']> = {
  accepted: 'accepted',
  organizer: 'accepted',
  declined: 'declined',
  tentativelyAccepted: 'tentative',
};

function attendeesToParticipants(attendees: GraphAttendee[]): ParticipantInput[] {
  return attendees
    .filter((attendee) => attendee.type !== 'resource')
    .map((attendee) => ({
      email: attendee.emailAddress.address,
      role:
        attendee.status?.response === 'organizer'
          ? 'organiser'
          : attendee.type === 'optional'
            ? 'optional'
            : 'required',
      rsvp_status: RSVP[attendee.status?.response ?? ''] ?? 'needs_action',
      // #161: a COUNTER, or `null` to clear one the attendee has since withdrawn.
      proposed_start_utc: attendee.proposedNewTime
        ? new Date(toInstant(attendee.proposedNewTime.start)).toISOString()
        : null,
      proposed_end_utc: attendee.proposedNewTime
        ? new Date(toInstant(attendee.proposedNewTime.end)).toISOString()
        : null,
    }));
}

function toPatch({
  calendar_id: _calendarId,
  ...patch
}: Omit<EventInput, 'colour' | 'tags'>): EventPatch {
  return patch;
}

/** The comparable key of an occurrence: its date for an all-day series, else its instant. */
function occurrenceKey(instantMs: number, allDay: boolean, tz: string): string {
  return allDay ? civilDate(instantToZoned(instantMs, tz)) : String(instantMs);
}

/** A changed series' occurrences inside the window, as the rows it should have. */
async function seriesExceptions(
  accessToken: string,
  series: StoredEvent,
  now: Date,
): Promise<{ wanted: ExceptionInput[]; from: number; to: number }> {
  const from = now.getTime() - WINDOW_BACK_MS;
  const to = now.getTime() + WINDOW_AHEAD_MS;
  const instances = await listMicrosoftInstances(
    accessToken,
    series.provider_event_id as string,
    new Date(from).toISOString(),
    new Date(to).toISOString(),
  );
  const wanted: ExceptionInput[] = [];
  const seen = new Set<string>();
  for (const instance of instances) {
    if (instance.originalStart === undefined) continue;
    const originalMs = series.all_day
      ? midnightOf(instance.originalStart.slice(0, 10), series.tz)
      : Date.parse(instance.originalStart);
    seen.add(occurrenceKey(originalMs, series.all_day, series.tz));
    if (instance.type !== 'exception') continue;
    const recurrenceId = new Date(originalMs).toISOString();
    const occurrence = mapGraphEventToInput(instance, series.calendar_id, series.tz);
    const override = overrideFor(series, occurrence, recurrenceId, OVERRIDE_FIELDS);
    if (override === null) continue;
    wanted.push({
      event_id: series.id,
      recurrence_id: recurrenceId,
      cancelled: false,
      override_payload: override,
      provider_event_id: instance.id,
      etag: instance['@odata.etag'] ?? null,
    });
  }
  // An occurrence the rule gives and Graph doesn't return was cancelled.
  const expected = expandRecurrence(
    instantToZoned(Date.parse(series.start_utc), series.tz),
    series.tz,
    parseRRule(series.rrule as string),
    { rangeStart: from, rangeEnd: to },
  );
  for (const startMs of expected) {
    if (seen.has(occurrenceKey(startMs, series.all_day, series.tz))) continue;
    wanted.push({
      event_id: series.id,
      recurrence_id: new Date(startMs).toISOString(),
      cancelled: true,
      override_payload: null,
    });
  }
  return { wanted, from, to };
}

export async function pullMicrosoftCalendar(
  accessToken: string,
  calendar: SyncCalendar,
  calendarTz: string,
  eventStore: EventStore,
  onProviderWon?: (eventId: string) => Promise<void>,
  now: Date = new Date(),
): Promise<PullSummary> {
  const items = (await listMicrosoftEvents(accessToken, calendar.provider_calendar_id)).filter(
    (item) =>
      item.type === undefined || item.type === 'singleInstance' || item.type === 'seriesMaster',
  );
  const local = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id });
  const byId = new Map(
    local
      .filter((event) => event.provider_event_id != null)
      .map((event) => [event.provider_event_id as string, event]),
  );
  const unlinkedByUid = new Map(
    local
      .filter((event) => event.provider_event_id == null && event.uid != null)
      .map((event) => [event.uid as string, event]),
  );
  const pulledIds = new Set<string>();
  const summary: PullSummary = {
    created: 0,
    updated: 0,
    deleted: 0,
    skippedInstances: 0,
    exceptions: 0,
    providerWon: 0,
    readOnlyProviderEventIds: new Set(),
    pulledIds,
  };

  const present = new Set(items.map((item) => item.id));
  for (const [id, event] of byId) {
    if (present.has(id)) continue;
    await eventStore.deleteMirroredEvent(event.id);
    summary.deleted++;
  }

  // #284: read once, and only when an event with no colour of its own has a category.
  let categoryColours: Map<string, string> | undefined;
  const appearanceOf = async (item: GraphEvent, existing: StoredEvent | undefined) => {
    if (item.categories === undefined) return {};
    const tags = tagsFromProvider(item.categories);
    const first = tags[0];
    if (first === undefined || (existing !== undefined && existing.colour !== null))
      return { tags };
    categoryColours ??= await listMicrosoftCategoryColours(accessToken);
    return {
      tags,
      colour: colourFromOutlookCategory(categoryColours.get(first)),
      colourIsAutomatic: true,
    };
  };

  const written: { event: StoredEvent; attendees: GraphAttendee[] }[] = [];
  for (const item of items) {
    const existing =
      byId.get(item.id) ?? (item.iCalUId ? unlinkedByUid.get(item.iCalUId) : undefined);
    const etag = item['@odata.etag'] ?? null;
    if (existing?.provider_event_id === item.id && existing.etag === etag) continue;
    if (existing !== undefined && needsPush(existing, calendar.pushed_at)) {
      summary.providerWon++;
      await onProviderWon?.(existing.id);
    }
    const input = mapGraphEventToInput(item, calendar.id, calendarTz);
    const addressing = { etag, provider_event_id: item.id };
    const appearance = pulledAppearance(existing, await appearanceOf(item, existing));
    const saved =
      existing === undefined
        ? await eventStore.createEvent({
            ...input,
            ...addressing,
            colour: null,
            tags: [],
            ...appearance,
          })
        : await eventStore.updateEvent(existing.id, {
            ...toPatch(input),
            ...appearance,
            ...addressing,
          });
    if (!saved.ok) continue;
    if (existing === undefined) summary.created++;
    else summary.updated++;
    // #420: Graph can list one item twice in a pull; the second copy must find this row.
    byId.set(item.id, saved.value);
    pulledIds.add(saved.value.id);
    written.push({ event: saved.value, attendees: item.attendees ?? [] });
  }

  // #161: invitees and their replies; skipped when neither side has anyone.
  const localParticipants = await eventStore.listParticipants(written.map((w) => w.event.id));
  for (const { event, attendees } of written) {
    if (attendees.length === 0 && !localParticipants.some((p) => p.event_id === event.id)) continue;
    await eventStore.setParticipants(event.id, attendeesToParticipants(attendees));
  }

  // A changed series' occurrences, inside the window; rows outside it are left alone.
  for (const { event } of written.filter((w) => w.event.rrule !== null)) {
    const { wanted, from, to } = await seriesExceptions(accessToken, event, now);
    const keys = new Set(wanted.map((row) => Date.parse(row.recurrence_id)));
    for (const row of await eventStore.listExceptions([event.id])) {
      const at = Date.parse(row.recurrence_id);
      if (at < from || at >= to || keys.has(at)) continue;
      await eventStore.deleteMirroredException(row.id);
      summary.exceptions++;
    }
    for (const row of wanted) {
      const saved = await eventStore.upsertException(row);
      if (!saved.ok) continue;
      pulledIds.add(saved.value.id);
      summary.exceptions++;
    }
  }
  return summary;
}

/** One occurrence never repeats on its own. */
function withoutRecurrence({
  recurrence: _recurrence,
  ...write
}: GraphEventWrite): Partial<GraphEventWrite> {
  return write;
}

/** The instance of `series` the series would start at `recurrenceId`. */
async function findInstance(
  accessToken: string,
  series: StoredEvent,
  recurrenceId: string,
): Promise<GraphEvent | undefined> {
  const at = Date.parse(recurrenceId);
  const instances = await listMicrosoftInstances(
    accessToken,
    series.provider_event_id as string,
    new Date(at - DAY_MS).toISOString(),
    new Date(at + DAY_MS).toISOString(),
  );
  const key = occurrenceKey(at, series.all_day, series.tz);
  return instances.find((instance) => {
    if (instance.originalStart === undefined) return false;
    const originalMs = series.all_day
      ? midnightOf(instance.originalStart.slice(0, 10), series.tz)
      : Date.parse(instance.originalStart);
    return occurrenceKey(originalMs, series.all_day, series.tz) === key;
  });
}

export async function pushMicrosoftCalendar(
  accessToken: string,
  calendar: SyncCalendar,
  eventStore: EventStore,
  onPushed: (pushedAt: string) => Promise<void>,
  // The same sync's `pullMicrosoftCalendar(...).pulledIds` — never written straight back.
  pulledIds: Set<string> = new Set(),
  now: () => Date = () => new Date(),
  onProviderWon?: (eventId: string) => Promise<void>,
  // #486: the connection's own address — whose replies to send.
  selfEmail?: string | null,
): Promise<PushSummary> {
  const summary: PushSummary = { pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 };
  if (!calendar.writable) return summary;

  const local = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id });
  const participants = await eventStore.listParticipants(local.map((event) => event.id));
  const participantsOf = (id: string) => participants.filter((p) => p.event_id === id);
  const changed = local.filter(
    (event) =>
      !pulledIds.has(event.id) &&
      (needsPush(event, calendar.pushed_at) ||
        participantsOf(event.id).some(
          (p) =>
            p.created_at !== undefined &&
            needsPush({ updated_at: p.created_at }, calendar.pushed_at),
        )),
  );
  const fail = (what: string, err: unknown) => {
    summary.failed++;
    console.error(
      `microsoft-sync pushMicrosoftCalendar: calendar ${calendar.id} refused ${what}: ` +
        (err instanceof Error ? err.message : String(err)),
    );
  };

  for (const event of changed) {
    try {
      const write = mapStoredEventToGraphWrite(event, participantsOf(event.id));
      if (event.provider_event_id == null) {
        const created = await createMicrosoftEvent(
          accessToken,
          calendar.provider_calendar_id,
          write,
        );
        await eventStore.updateEvent(event.id, {
          provider_event_id: created.id,
          etag: created['@odata.etag'] ?? null,
          uid: created.iCalUId ?? event.uid ?? null,
        });
        summary.pushed++;
        continue;
      }
      try {
        const updated = await updateMicrosoftEvent(
          accessToken,
          event.provider_event_id,
          event.etag ?? '*',
          write,
        );
        await eventStore.updateEvent(event.id, { etag: updated['@odata.etag'] ?? null });
        summary.pushed++;
      } catch (err) {
        if (!(err instanceof PreconditionFailedError)) throw err;
        const fresh = await getMicrosoftEvent(accessToken, event.provider_event_id);
        await eventStore.updateEvent(event.id, {
          ...toPatch(mapGraphEventToInput(fresh, calendar.id, event.tz)),
          ...pulledAppearance(event, {
            tags: fresh.categories && tagsFromProvider(fresh.categories),
          }),
          etag: fresh['@odata.etag'] ?? null,
        });
        summary.providerWon++;
        await onProviderWon?.(event.id);
      }
    } catch (err) {
      fail(`event ${event.id}`, err);
    }
  }

  // A changed occurrence of a series already in Outlook patches or deletes its one instance.
  const seriesById = new Map(
    local
      .filter((event) => event.rrule !== null && event.provider_event_id != null)
      .map((event) => [event.id, event]),
  );
  const changedExceptions = (await eventStore.listExceptions([...seriesById.keys()])).filter(
    (row: StoredException) => !pulledIds.has(row.id) && needsPush(row, calendar.pushed_at),
  );
  for (const exception of changedExceptions) {
    const series = seriesById.get(exception.event_id) as StoredEvent;
    try {
      const instance = await findInstance(accessToken, series, exception.recurrence_id);
      if (exception.cancelled) {
        if (instance !== undefined) await deleteMicrosoftEvent(accessToken, instance.id);
        summary.pushed++;
        continue;
      }
      if (instance === undefined) throw new Error('no such occurrence in Outlook');
      const override = exception.override_payload;
      const durationMs = Date.parse(series.end_utc) - Date.parse(series.start_utc);
      const startUtc = override.start_utc ?? exception.recurrence_id;
      const write = withoutRecurrence(
        mapStoredEventToGraphWrite({
          ...series,
          ...override,
          start_utc: startUtc,
          end_utc: override.end_utc ?? new Date(Date.parse(startUtc) + durationMs).toISOString(),
          rrule: null,
        }),
      );
      try {
        const updated = await updateMicrosoftEvent(
          accessToken,
          instance.id,
          instance['@odata.etag'] ?? '*',
          write,
        );
        await eventStore.upsertException({
          event_id: exception.event_id,
          recurrence_id: exception.recurrence_id,
          cancelled: false,
          override_payload: override,
          provider_event_id: instance.id,
          etag: updated['@odata.etag'] ?? null,
        });
        summary.pushed++;
      } catch (err) {
        if (!(err instanceof PreconditionFailedError)) throw err;
        const fresh = await getMicrosoftEvent(accessToken, instance.id);
        const occurrence = mapGraphEventToInput(fresh, series.calendar_id, series.tz);
        const winner = overrideFor(series, occurrence, exception.recurrence_id, OVERRIDE_FIELDS);
        if (winner === null) await eventStore.deleteMirroredException(exception.id);
        else {
          await eventStore.upsertException({
            event_id: exception.event_id,
            recurrence_id: exception.recurrence_id,
            cancelled: false,
            override_payload: winner,
            provider_event_id: fresh.id,
            etag: fresh['@odata.etag'] ?? null,
          });
        }
        summary.providerWon++;
        await onProviderWon?.(series.id);
      }
    } catch (err) {
      fail(`occurrence ${exception.recurrence_id} of event ${series.id}`, err);
    }
  }

  // #486: the user's replies to invitations, through Graph's accept, tentativelyAccept and
  // decline, which Outlook sends the organiser. A new time goes only with Maybe or Decline.
  const replies = pendingReplies(local, participants, calendar.pushed_at, pulledIds, selfEmail);
  for (const { event, self } of replies) {
    const response =
      self.rsvp_status === 'accepted'
        ? 'accept'
        : self.rsvp_status === 'tentative'
          ? 'tentativelyAccept'
          : 'decline';
    const proposal =
      self.proposed_start_utc != null && self.proposed_end_utc != null
        ? { start: self.proposed_start_utc, end: self.proposed_end_utc }
        : undefined;
    try {
      await respondToMicrosoftEvent(
        accessToken,
        event.provider_event_id as string,
        response,
        response === 'accept' ? undefined : proposal,
      );
      await settleReply(
        eventStore,
        self,
        response === 'accept' && proposal !== undefined ? OUTLOOK_ACCEPT_NO_PROPOSAL : null,
      );
      summary.pushed++;
    } catch (err) {
      summary.failed++;
      await settleReply(eventStore, self, err instanceof Error ? err.message : String(err));
    }
  }

  // #798: as Google's: nothing pulled and nothing to push leaves `pushed_at` where it is.
  if (
    pulledIds.size > 0 ||
    changed.length > 0 ||
    changedExceptions.length > 0 ||
    replies.length > 0
  )
    await onPushed(now().toISOString());
  return summary;
}

/** #486: said plainly — Graph takes a new time only with Maybe or Decline. */
const OUTLOOK_ACCEPT_NO_PROPOSAL =
  'Outlook takes a proposed time only with Maybe or Decline; your acceptance was sent without it';

/**
 * #285: tells Outlook what was deleted in Kairos since the last sync (see `tombstone-drain.ts`). A
 * deleted event is deleted; an occurrence put back to its series has its instance updated to the
 * series' own fields at its original time. One Outlook cancelled is gone from Graph altogether —
 * there is no instance left to restore — so that one is dropped, and says why.
 */
export function drainMicrosoftTombstones(
  accessToken: string,
  calendar: SyncCalendar,
  eventStore: EventStore,
): Promise<DrainSummary> {
  const tell = async (tombstone: ProviderTombstone, series: StoredEvent | undefined) => {
    if (series === undefined || tombstone.recurrence_id === null) {
      await deleteMicrosoftEvent(accessToken, tombstone.provider_event_id);
      return;
    }
    const instance = await findInstance(accessToken, series, tombstone.recurrence_id);
    if (instance === undefined) {
      throw new UntellableError('Outlook deleted this occurrence and cannot restore it');
    }
    const durationMs = Date.parse(series.end_utc) - Date.parse(series.start_utc);
    await updateMicrosoftEvent(
      accessToken,
      instance.id,
      instance['@odata.etag'] ?? '*',
      withoutRecurrence(
        mapStoredEventToGraphWrite({
          ...series,
          start_utc: tombstone.recurrence_id,
          end_utc: new Date(Date.parse(tombstone.recurrence_id) + durationMs).toISOString(),
          rrule: null,
        }),
      ),
    );
  };
  return drainTombstones(
    'microsoft-sync',
    calendar,
    eventStore,
    tell,
    (err) => err instanceof MicrosoftAuthError,
  );
}
