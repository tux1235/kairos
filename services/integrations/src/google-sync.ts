/**
 * #157's pull/push engine: series masters (timed, all-day, recurring-via-RRULE) and, since #205,
 * their single-occurrence exceptions. A Google instance carrying `recurringEventId` becomes an
 * `event_exception` row on its local series, keyed by `originalStartTime` (RECURRENCE-ID):
 * cancelled, or carrying only the fields that differ from the series (ADR-008 decision 3). A
 * local exception goes up by patching that one instance, found by `originalStart` the first time.
 * An instance whose series is not here (a read-only master never mirrored, say) is still skipped
 * and counted.
 *
 * The mapping follows ADR-008: a bare `date` becomes local midnight in the *calendar's* own zone
 * (never the viewer's), `dateTime`+`timeZone` is a zoned instant, and `transparency` carries
 * `busy_status` (Google has no third state for our `tentative` — both `busy` and `tentative`
 * become `opaque`, a stated, accepted lossy edge rather than an invented one). `groupByUid`
 * (`packages/core`, ADR-009) adopts a local row an earlier ICS import already created under the
 * same `uid` instead of duplicating it.
 *
 * Google's own event `reminders` are not mapped either direction — `alerts`/`alarm` stay empty
 * across this boundary. That mapping is its own product decision, the same size of decision
 * ADR-008 was for VALARM, and is named here as debt rather than guessed at.
 */
import { instantToZoned, zonedToInstant } from '@kairos/core';
import { groupByUid, type IdentifiableEvent } from '@kairos/core';
import type {
  EventInput,
  EventStore,
  ExceptionInput,
  ProviderTombstone,
  ParticipantInput,
  StoredParticipant,
  StoredEvent,
  StoredException,
  SyncCalendar,
} from '@kairos/db';
import {
  GoogleAuthError,
  PreconditionFailedError,
  SyncTokenExpiredError,
  deleteGoogleEvent,
  getGoogleEvent,
  getGoogleInstance,
  insertGoogleEvent,
  listGoogleEvents,
  patchGoogleEvent,
  type GoogleAttendee,
  type GoogleEvent,
  type GoogleEventDateTime,
  type GoogleEventWrite,
} from './google-client.js';
import {
  GOOGLE_TAGS_PROPERTY,
  colourFromGoogle,
  googleColorIdFor,
  pulledAppearance,
  tagsFromProvider,
  type ProviderAppearance,
} from './appearance.js';
import { overrideFor, type OverrideField } from './occurrence.js';
import { drainTombstones, type DrainSummary } from './tombstone-drain.js';
import { GOOGLE_NO_PROPOSAL, pendingReplies, settleReply } from './reply.js';

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function parseGoogleDateTime(
  dt: GoogleEventDateTime,
  calendarTz: string,
): { instantMs: number; tz: string; allDay: boolean } {
  if (dt.date !== undefined) {
    const [year, month, day] = dt.date.split('-').map(Number) as [number, number, number];
    return {
      instantMs: zonedToInstant({ year, month, day, hour: 0, minute: 0, second: 0 }, calendarTz),
      tz: calendarTz,
      allDay: true,
    };
  }
  if (dt.dateTime === undefined) throw new Error('Google event has neither date nor dateTime');
  return { instantMs: Date.parse(dt.dateTime), tz: dt.timeZone ?? calendarTz, allDay: false };
}

function toGoogleDateTime(instantIso: string, tz: string, allDay: boolean): GoogleEventDateTime {
  if (!allDay) return { dateTime: instantIso, timeZone: tz };
  const { year, month, day } = instantToZoned(Date.parse(instantIso), tz);
  return { date: `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` };
}

function firstRruleLine(recurrence: string[] | undefined): string | null {
  const line = recurrence?.find((entry) => entry.toUpperCase().startsWith('RRULE:'));
  return line ? line.slice('RRULE:'.length) : null;
}

/** A single-occurrence exception — Google sets this on both a detached override and a cancelled
 * instance (#205 maps both). */
export function isSingleOccurrenceException(event: GoogleEvent): boolean {
  return event.recurringEventId !== undefined;
}

/** Google only lets an app patch a handful of cosmetic fields (colour, reminders) on a
 * Gmail-derived or birthday event — everything `mapStoredEventToGoogleWrite` sends is refused
 * with a `400` (#215). Treated as read-only here rather than attempted and refused every sync. */
export function isReadOnlyForApps(event: GoogleEvent): boolean {
  return event.eventType === 'fromGmail' || event.eventType === 'birthday';
}

const RSVP: Record<
  NonNullable<GoogleAttendee['responseStatus']>,
  ParticipantInput['rsvp_status']
> = {
  needsAction: 'needs_action',
  accepted: 'accepted',
  declined: 'declined',
  tentative: 'tentative',
};

/** #486: a `participant` row's reply as Google's `responseStatus`. */
const GOOGLE_RSVP: Record<
  ParticipantInput['rsvp_status'],
  NonNullable<GoogleAttendee['responseStatus']>
> = {
  needs_action: 'needsAction',
  accepted: 'accepted',
  declined: 'declined',
  tentative: 'tentative',
};

/** #161: Google's attendees as `participant` rows — an attendee's reply is its `rsvp_status`. */
export function attendeesToParticipants(attendees: GoogleAttendee[]): ParticipantInput[] {
  return attendees.map((attendee) => ({
    email: attendee.email,
    role: attendee.organizer ? 'organiser' : attendee.optional ? 'optional' : 'required',
    rsvp_status: RSVP[attendee.responseStatus ?? 'needsAction'],
  }));
}

/** #161: invitees as Google's attendee list, or nothing when nobody is invited — so an event
 * Kairos never invited anyone to is written without touching Google's own list. */
function participantsToAttendees(participants: StoredParticipant[]): GoogleEventWrite['attendees'] {
  if (participants.length === 0) return undefined;
  return participants.map((p) =>
    p.role === 'optional' ? { email: p.email, optional: true } : { email: p.email },
  );
}

/** #284: what Google says about an event's colour and tags — a `colorId` as its palette colour,
 * and the tags Kairos wrote. Tags it cannot read are treated as absent, never as a failed pull. */
export function googleAppearance(event: GoogleEvent): ProviderAppearance {
  const appearance: ProviderAppearance = { colour: colourFromGoogle(event.colorId) };
  const raw = event.extendedProperties?.private?.[GOOGLE_TAGS_PROPERTY];
  if (raw === undefined) return appearance;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((tag) => typeof tag === 'string')) {
      appearance.tags = tagsFromProvider(parsed);
    }
  } catch {
    // Not ours to read; the local tags stand.
  }
  return appearance;
}

/** `colour`/`tags` (ADR-010) are absent here: the return value is spread into both a create and
 * an update, and an update must change them only where Google differs (`googleAppearance` with
 * `pulledAppearance`), so a user's own colour and tags survive every pull. */
export function mapGoogleEventToInput(
  event: GoogleEvent,
  calendarId: string,
  calendarTz: string,
): Omit<EventInput, 'colour' | 'tags'> {
  const start = parseGoogleDateTime(event.start, calendarTz);
  const end = parseGoogleDateTime(event.end, calendarTz);
  return {
    calendar_id: calendarId,
    title: event.summary ?? '',
    start_utc: new Date(start.instantMs).toISOString(),
    end_utc: new Date(end.instantMs).toISOString(),
    tz: start.tz,
    all_day: start.allDay,
    rrule: firstRruleLine(event.recurrence),
    location: event.location ?? null,
    notes: event.description ?? null,
    url: null,
    busy_status: event.transparency === 'transparent' ? 'free' : 'busy',
    alerts: [],
    alarm: false,
    uid: event.iCalUID,
  };
}

export function mapStoredEventToGoogleWrite(event: StoredEvent): GoogleEventWrite {
  return {
    summary: event.title,
    location: event.location,
    description: event.notes,
    start: toGoogleDateTime(event.start_utc, event.tz, event.all_day),
    end: toGoogleDateTime(event.end_utc, event.tz, event.all_day),
    recurrence: event.rrule !== null ? [`RRULE:${event.rrule}`] : undefined,
    // Kairos's 'tentative' has no Google transparency equivalent; it lands as opaque alongside
    // 'busy' rather than inventing a third state Google doesn't have.
    transparency: event.busy_status === 'free' ? 'transparent' : 'opaque',
    // #284: the nearest of Google's 11 colours, and the tags where Google's UI does not show them.
    colorId: googleColorIdFor(event.colour),
    extendedProperties: { private: { [GOOGLE_TAGS_PROPERTY]: JSON.stringify(event.tags) } },
  };
}

// The fields an occurrence may carry on its own besides its time (ADR-008's `EventOverride`,
// less `url`/`alerts`/`alarm`, which Google does not carry per occurrence).
const OVERRIDE_FIELDS: readonly OverrideField[] = [
  'title',
  'tz',
  'all_day',
  'location',
  'notes',
  'busy_status',
];

function instanceRecurrenceId(instance: GoogleEvent, calendarTz: string): string | null {
  if (instance.originalStartTime === undefined) return null;
  const { instantMs } = parseGoogleDateTime(instance.originalStartTime, calendarTz);
  return new Date(instantMs).toISOString();
}

/**
 * #205: one Google instance as an `event_exception` on its local series. `null` when the instance
 * differs from its series in nothing Kairos keeps (Google makes an instance for an attendee's
 * reply, too) — there is nothing to store, and an empty override breaks 0005's check.
 */
export function mapGoogleInstanceToException(
  instance: GoogleEvent,
  series: StoredEvent,
  calendarTz: string,
): ExceptionInput | null {
  const recurrenceId = instanceRecurrenceId(instance, calendarTz);
  if (recurrenceId === null) return null;
  const addressing = {
    event_id: series.id,
    recurrence_id: recurrenceId,
    provider_event_id: instance.id,
    etag: instance.etag,
  };
  if (instance.status === 'cancelled') {
    return { ...addressing, cancelled: true, override_payload: null };
  }

  const occurrence = mapGoogleEventToInput(instance, series.calendar_id, calendarTz);
  const override = overrideFor(series, occurrence, recurrenceId, OVERRIDE_FIELDS);
  if (override === null) return null;
  return { ...addressing, cancelled: false, override_payload: override };
}

/** #205: the write for one occurrence — its series, with the override on top, never repeating. A
 * moved start without its own end keeps the series' duration. */
export function mapOccurrenceToGoogleWrite(
  series: StoredEvent,
  exception: StoredException,
): Partial<GoogleEventWrite> {
  if (exception.cancelled) return { status: 'cancelled' };
  const override = exception.override_payload;
  const durationMs = Date.parse(series.end_utc) - Date.parse(series.start_utc);
  const startUtc = override.start_utc ?? exception.recurrence_id;
  const endUtc = override.end_utc ?? new Date(Date.parse(startUtc) + durationMs).toISOString();
  return mapStoredEventToGoogleWrite({
    ...series,
    ...override,
    start_utc: startUtc,
    end_utc: endUtc,
    rrule: null,
  });
}

/** `events.instances`' `originalStart`: a bare date for an all-day series, the instant otherwise. */
function originalStartFor(series: StoredEvent, recurrenceId: string): string {
  return toGoogleDateTime(recurrenceId, series.tz, series.all_day).date ?? recurrenceId;
}

function toExceptionInput(row: StoredException): ExceptionInput {
  const addressing = {
    event_id: row.event_id,
    recurrence_id: row.recurrence_id,
    provider_event_id: row.provider_event_id,
    etag: row.etag,
  };
  return row.cancelled
    ? { ...addressing, cancelled: true, override_payload: null }
    : { ...addressing, cancelled: false, override_payload: row.override_payload };
}

// A wide, fixed bound standing in for "every event this calendar could plausibly hold" —
// EventStore only exposes range-bounded queries, the same reason app.ts's ICS export range does
// this (see its own comment). A recurring event's own end_utc doesn't bound it anyway
// (overlapsRange treats rrule !== null as always-in-range).
const ALL_EVENTS_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

export interface PullSummary {
  created: number;
  updated: number;
  deleted: number;
  /** Single-occurrence exceptions whose series is not here, left alone — see the file header. */
  skippedInstances: number;
  /** `event_exception` rows this pull wrote or removed (#205). */
  exceptions: number;
  /** An existing local row was locally edited since `calendar.pushed_at` and the pull is about to
   * overwrite it with the provider's version (#253) — the provider-win case pull-then-push loses
   * before `pushCalendar`'s own 412 handler ever runs, because the pull already destroyed the
   * evidence a clash existed. */
  providerWon: number;
  /** `provider_event_id` of every master this pull saw that Google marks read-only for apps
   * (`fromGmail`, `birthday` — see `isReadOnlyForApps`). Threaded into the same sync's
   * `pushCalendar` call so it never attempts to patch them back (#215). */
  readOnlyProviderEventIds: Set<string>;
  /** Local ids of every event and exception row this pull wrote. Their `updated_at` is now newer
   * than `pushed_at`, so the same sync's `pushCalendar` must skip them, or it patches the
   * provider's own change straight back — which the provider then reports as a change on the
   * next pull, and so on. */
  pulledIds: Set<string>;
}

/**
 * Pulls one calendar: incremental if `calendar.sync_token` is set, full otherwise or after a
 * `410` mid-sync forces one. Matches an incoming event first by `provider_event_id` (already
 * linked from an earlier sync), then by `uid` via `groupByUid` against every local, unlinked
 * event in this calendar (adopts a row an earlier ICS import created instead of duplicating it),
 * and only then creates a new row. Persists a new `nextSyncToken` — but an incremental sync that
 * brings nothing returns before reading or writing anything (#798: each `calendar` write is a
 * PowerSync operation, and an old token stays valid).
 */
export async function pullCalendar(
  accessToken: string,
  calendar: SyncCalendar,
  calendarTz: string,
  eventStore: EventStore,
  onSyncToken: (token: string) => Promise<void>,
  onProviderWon?: (eventId: string) => Promise<void>,
): Promise<PullSummary> {
  let events: GoogleEvent[];
  let nextSyncToken: string;
  let full = calendar.sync_token === null;
  try {
    const result = await listGoogleEvents(accessToken, calendar.provider_calendar_id, {
      syncToken: calendar.sync_token ?? undefined,
    });
    events = result.events;
    nextSyncToken = result.nextSyncToken;
  } catch (err) {
    if (!(err instanceof SyncTokenExpiredError)) throw err;
    full = true;
    const result = await listGoogleEvents(accessToken, calendar.provider_calendar_id);
    events = result.events;
    nextSyncToken = result.nextSyncToken;
  }
  if (events.length === 0 && !full) {
    return {
      created: 0,
      updated: 0,
      deleted: 0,
      skippedInstances: 0,
      exceptions: 0,
      providerWon: 0,
      readOnlyProviderEventIds: new Set(),
      pulledIds: new Set(),
    };
  }

  const localEvents = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id });
  const byProviderEventId = new Map(
    localEvents
      .filter((event) => event.provider_event_id != null)
      .map((event) => [event.provider_event_id as string, event]),
  );

  const instances = events.filter(isSingleOccurrenceException);
  const masters = events.filter((event) => !isSingleOccurrenceException(event));
  const readOnlyProviderEventIds = new Set(
    masters
      .filter((event) => event.status !== 'cancelled' && isReadOnlyForApps(event))
      .map((event) => event.id),
  );
  const incomingNew = masters.filter(
    (event) => event.status !== 'cancelled' && !byProviderEventId.has(event.id),
  );

  // Adopt a local row (typically ICS-imported) sharing a uid with a not-yet-linked incoming
  // event, rather than creating a duplicate (ADR-009).
  interface Candidate extends IdentifiableEvent {
    kind: 'local' | 'google';
    googleEvent?: GoogleEvent;
    localEvent?: StoredEvent;
  }
  const candidates: Candidate[] = [
    ...localEvents
      .filter((event) => event.provider_event_id == null)
      .map((event) => ({
        id: event.id,
        uid: event.uid ?? null,
        kind: 'local' as const,
        localEvent: event,
      })),
    ...incomingNew.map((event) => ({
      id: `google:${event.id}`,
      uid: event.iCalUID,
      kind: 'google' as const,
      googleEvent: event,
    })),
  ];
  const adoptionByGoogleId = new Map<string, StoredEvent>();
  for (const group of groupByUid(candidates)) {
    const localMember = group.find((c) => c.kind === 'local');
    const googleMember = group.find((c) => c.kind === 'google');
    if (localMember?.localEvent && googleMember?.googleEvent) {
      adoptionByGoogleId.set(googleMember.googleEvent.id, localMember.localEvent);
    }
  }

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let providerWon = 0;
  const pulledIds = new Set<string>();
  // #161: each written master's attendees, applied once every master is written.
  const attendeesByEventId = new Map<string, GoogleAttendee[]>();
  // Keeps `byProviderEventId` current as masters are written, so the exceptions pass below
  // diffs each instance against its series as it now stands.
  const wrote = (
    providerEventId: string,
    result: Awaited<ReturnType<EventStore['createEvent']>>,
  ) => {
    if (!result.ok) return;
    byProviderEventId.set(providerEventId, result.value);
    pulledIds.add(result.value.id);
    const attendees = masters.find((event) => event.id === providerEventId)?.attendees ?? [];
    attendeesByEventId.set(result.value.id, attendees);
  };

  for (const event of masters) {
    if (event.status === 'cancelled') {
      const existing = byProviderEventId.get(event.id);
      if (existing) {
        await eventStore.deleteMirroredEvent(existing.id);
        byProviderEventId.delete(event.id);
        deleted++;
      }
      continue;
    }

    const input = mapGoogleEventToInput(event, calendar.id, calendarTz);
    const existing = byProviderEventId.get(event.id);
    if (existing) {
      // #253: the local row changed since it was last pushed, and this pull is about to
      // overwrite it with the provider's version — the provider wins (SSD §6.6), and unlike the
      // 412 path this is the only place left that ever sees the local edit to record it.
      if (needsPush(existing, calendar.pushed_at)) {
        providerWon++;
        await onProviderWon?.(existing.id);
      }
      wrote(
        event.id,
        await eventStore.updateEvent(existing.id, {
          ...input,
          ...pulledAppearance(existing, googleAppearance(event)),
          etag: event.etag,
        }),
      );
      updated++;
      continue;
    }

    const adopted = adoptionByGoogleId.get(event.id);
    if (adopted) {
      wrote(
        event.id,
        await eventStore.updateEvent(adopted.id, {
          ...input,
          ...pulledAppearance(adopted, googleAppearance(event)),
          etag: event.etag,
          provider_event_id: event.id,
        }),
      );
      updated++;
      continue;
    }

    // A brand-new local row: Google's colour and tags, or none (ADR-010).
    wrote(
      event.id,
      await eventStore.createEvent({
        ...input,
        etag: event.etag,
        provider_event_id: event.id,
        colour: null,
        tags: [],
        ...pulledAppearance(undefined, googleAppearance(event)),
      }),
    );
    created++;
  }

  // #161: Google's attendees and their replies onto `participant` — skipped only when neither
  // side has anyone, so a pull of an ordinary event costs no participant write.
  const localParticipants = await eventStore.listParticipants([...attendeesByEventId.keys()]);
  for (const [eventId, attendees] of attendeesByEventId) {
    const hadAny = localParticipants.some((p) => p.event_id === eventId);
    if (attendees.length === 0 && !hadAny) continue;
    await eventStore.setParticipants(eventId, attendeesToParticipants(attendees));
  }

  // #205: each instance onto its series' `event_exception` row.
  let exceptions = 0;
  let skippedInstances = 0;
  const seriesIds = [
    ...new Set(
      instances
        .map((instance) => byProviderEventId.get(instance.recurringEventId as string)?.id)
        .filter((id): id is string => id !== undefined),
    ),
  ];
  const localExceptions = await eventStore.listExceptions(seriesIds);
  for (const instance of instances) {
    const series = byProviderEventId.get(instance.recurringEventId as string);
    const recurrenceId = instanceRecurrenceId(instance, calendarTz);
    if (series === undefined || recurrenceId === null) {
      skippedInstances++;
      continue;
    }
    const existing = localExceptions.find(
      (row) =>
        row.event_id === series.id && Date.parse(row.recurrence_id) === Date.parse(recurrenceId),
    );
    // #253's rule, for one occurrence: a local change since the last push loses to Google's.
    if (existing !== undefined && needsPush(existing, calendar.pushed_at)) {
      providerWon++;
      await onProviderWon?.(series.id);
    }
    const mapped = mapGoogleInstanceToException(instance, series, calendarTz);
    if (mapped === null) {
      if (existing !== undefined) {
        await eventStore.deleteMirroredException(existing.id);
        exceptions++;
      }
      continue;
    }
    const saved = await eventStore.upsertException(mapped);
    if (saved.ok) pulledIds.add(saved.value.id);
    exceptions++;
  }

  if (nextSyncToken !== calendar.sync_token) await onSyncToken(nextSyncToken);
  return {
    created,
    updated,
    deleted,
    skippedInstances,
    exceptions,
    providerWon,
    readOnlyProviderEventIds,
    pulledIds,
  };
}

export interface PushSummary {
  pushed: number;
  providerWon: number;
  /** Read-only-for-apps events (`readOnlyProviderEventIds`) never attempted (#215). */
  skippedReadOnly: number;
  /** Refused by Google for a reason other than a stale etag (a `400`, say) — logged with the
   * event id and left for the next sweep rather than blocking every other event in the calendar
   * (#215's cause 3). */
  failed: number;
}

/** A local event is eligible once it belongs to a Google calendar; `updated_at === undefined`
 * (the in-memory dev store, which doesn't simulate the DB trigger) is treated as always eligible
 * — the safe default, matching how a never-synced calendar's `pushed_at` of `null` does. */
export function needsPush(event: { updated_at?: string }, pushedAt: string | null): boolean {
  if (event.updated_at === undefined) return true;
  if (pushedAt === null) return true;
  return Date.parse(event.updated_at) > Date.parse(pushedAt);
}

/**
 * Pushes every local, writable event in `calendar` that changed since `calendar.pushed_at`. A
 * brand-new local event (`provider_event_id` unset) is inserted; Google assigns its `id`/
 * `iCalUID`, adopted back onto the row. An already-linked event is patched with `If-Match: etag`;
 * a `412` means the provider's copy moved since we last read it (SSD §6.6: the provider wins) —
 * this pulls that one event fresh and overwrites the local row rather than retrying the write.
 * The user-facing notice for a provider win is Dev A's (#157's acceptance criteria says so).
 *
 * `readOnlyProviderEventIds` (typically the same sync's own `pullCalendar` result) is skipped
 * outright — Google refuses a real write to these every time (#215's cause 2). Any other refusal
 * is caught per event, logged, and counted rather than thrown: one event Google won't take must
 * not block every other event in the calendar, or leave `pushed_at` stuck replaying the same
 * failure on every sweep (#215's cause 3).
 *
 * `onProviderWon` (#210/ADR-012) is called with the local event's own id once a provider win is
 * adopted — the caller's chance to persist it somewhere the client can read (a durable record,
 * not just this function's returned count, which a caller with nobody watching would lose).
 */
export async function pushCalendar(
  accessToken: string,
  calendar: SyncCalendar,
  eventStore: EventStore,
  onPushed: (pushedAt: string) => Promise<void>,
  readOnlyProviderEventIds: Set<string> = new Set(),
  now: () => Date = () => new Date(),
  onProviderWon?: (eventId: string) => Promise<void>,
  // The same sync's `pullCalendar(...).pulledIds` — see its own comment.
  pulledIds: Set<string> = new Set(),
  // #486: the connection's own address — whose replies to send.
  selfEmail?: string | null,
): Promise<PushSummary> {
  if (!calendar.writable) return { pushed: 0, providerWon: 0, skippedReadOnly: 0, failed: 0 };

  const localEvents = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: calendar.id });
  let pushed = 0;
  let providerWon = 0;
  let skippedReadOnly = 0;
  let failed = 0;

  const participants = await eventStore.listParticipants(localEvents.map((event) => event.id));
  const participantsOf = (eventId: string) => participants.filter((p) => p.event_id === eventId);
  const changed = localEvents.filter(
    (candidate) =>
      !pulledIds.has(candidate.id) &&
      (needsPush(candidate, calendar.pushed_at) ||
        participantsOf(candidate.id).some(
          (p) =>
            p.created_at !== undefined &&
            needsPush({ updated_at: p.created_at }, calendar.pushed_at),
        )),
  );
  for (const event of changed) {
    if (event.provider_event_id != null && readOnlyProviderEventIds.has(event.provider_event_id)) {
      skippedReadOnly++;
      continue;
    }

    try {
      const attendees = participantsToAttendees(participantsOf(event.id));
      const write: GoogleEventWrite = {
        ...mapStoredEventToGoogleWrite(event),
        ...(attendees === undefined ? {} : { attendees }),
      };

      if (event.provider_event_id == null) {
        const created = await insertGoogleEvent(accessToken, calendar.provider_calendar_id, write);
        await eventStore.updateEvent(event.id, {
          uid: created.iCalUID,
          etag: created.etag,
          provider_event_id: created.id,
        });
        pushed++;
        continue;
      }

      try {
        const result = await patchGoogleEvent(
          accessToken,
          calendar.provider_calendar_id,
          event.provider_event_id,
          event.etag ?? '*',
          write,
        );
        await eventStore.updateEvent(event.id, { etag: result.etag });
        pushed++;
      } catch (err) {
        if (!(err instanceof PreconditionFailedError)) throw err;
        const fresh = await getGoogleEvent(
          accessToken,
          calendar.provider_calendar_id,
          event.provider_event_id,
        );
        const input = mapGoogleEventToInput(fresh, calendar.id, event.tz);
        await eventStore.updateEvent(event.id, {
          ...input,
          ...pulledAppearance(event, googleAppearance(fresh)),
          etag: fresh.etag,
        });
        providerWon++;
        await onProviderWon?.(event.id);
      }
    } catch (err) {
      failed++;
      // #215: the caller (services/api) has no logger of its own yet, and a swallowed error here
      // is exactly what made this hard to diagnose live.
      console.error(
        `google-sync pushCalendar: calendar ${calendar.id} refused event ${event.id} ` +
          `(provider_event_id=${event.provider_event_id ?? 'new'}): ` +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  // #205: a local exception goes up by patching its one Google instance. Only a series already on
  // Google has instances to patch; a brand-new local series went up whole in the loop above, and
  // its exceptions follow on the next sweep once it has a `provider_event_id`.
  const seriesById = new Map(
    localEvents
      .filter(
        (event) =>
          event.rrule !== null &&
          event.provider_event_id != null &&
          !readOnlyProviderEventIds.has(event.provider_event_id),
      )
      .map((event) => [event.id, event]),
  );
  const changedExceptions = (await eventStore.listExceptions([...seriesById.keys()])).filter(
    (exception) => !pulledIds.has(exception.id) && needsPush(exception, calendar.pushed_at),
  );
  for (const exception of changedExceptions) {
    const series = seriesById.get(exception.event_id) as StoredEvent;
    try {
      let instanceId = exception.provider_event_id ?? null;
      let etag = exception.etag ?? null;
      if (instanceId === null) {
        const instance = await getGoogleInstance(
          accessToken,
          calendar.provider_calendar_id,
          series.provider_event_id as string,
          originalStartFor(series, exception.recurrence_id),
        );
        instanceId = instance.id;
        etag = instance.etag;
      }
      try {
        const result = await patchGoogleEvent(
          accessToken,
          calendar.provider_calendar_id,
          instanceId,
          etag ?? '*',
          mapOccurrenceToGoogleWrite(series, exception),
        );
        await eventStore.upsertException({
          ...toExceptionInput(exception),
          provider_event_id: instanceId,
          etag: result.etag,
        });
        pushed++;
      } catch (err) {
        if (!(err instanceof PreconditionFailedError)) throw err;
        const fresh = await getGoogleEvent(accessToken, calendar.provider_calendar_id, instanceId);
        const mapped = mapGoogleInstanceToException(fresh, series, series.tz);
        if (mapped === null) await eventStore.deleteMirroredException(exception.id);
        else await eventStore.upsertException(mapped);
        providerWon++;
        await onProviderWon?.(series.id);
      }
    } catch (err) {
      failed++;
      console.error(
        `google-sync pushCalendar: calendar ${calendar.id} refused occurrence ` +
          `${exception.recurrence_id} of event ${series.id}: ` +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }

  // #486: the user's replies to invitations. Their copy's attendee list goes up with their own
  // `responseStatus`, which Google sends the organiser; Google's API has no counter-proposal, so
  // a proposed time is said not to have gone.
  const replies = pendingReplies(
    localEvents,
    participants,
    calendar.pushed_at,
    pulledIds,
    selfEmail,
  ).filter(({ event }) => !readOnlyProviderEventIds.has(event.provider_event_id as string));
  for (const { event, self, participants: invitees } of replies) {
    try {
      const result = await patchGoogleEvent(
        accessToken,
        calendar.provider_calendar_id,
        event.provider_event_id as string,
        '*',
        {
          attendees: invitees.map((p) => ({
            email: p.email,
            ...(p.role === 'optional' ? { optional: true } : {}),
            responseStatus: GOOGLE_RSVP[p.rsvp_status],
          })),
        },
      );
      await eventStore.updateEvent(event.id, { etag: result.etag });
      await settleReply(
        eventStore,
        self,
        self.proposed_start_utc != null ? GOOGLE_NO_PROPOSAL : null,
      );
      pushed++;
    } catch (err) {
      failed++;
      await settleReply(eventStore, self, err instanceof Error ? err.message : String(err));
    }
  }

  // #798: with nothing pulled and nothing to push, no row is newer than `pushed_at`, so moving it
  // would only write the `calendar` row (a PowerSync operation) for nothing.
  if (
    pulledIds.size > 0 ||
    changed.length > 0 ||
    changedExceptions.length > 0 ||
    replies.length > 0
  )
    await onPushed(now().toISOString());
  return { pushed, providerWon, skippedReadOnly, failed };
}

/** Deletes one event on Google's side. A local delete reaches Google through a tombstone
 * (`drainGoogleTombstones`, #285) rather than through this. */
export async function deletePushedEvent(
  accessToken: string,
  calendar: SyncCalendar,
  providerEventId: string,
): Promise<void> {
  await deleteGoogleEvent(accessToken, calendar.provider_calendar_id, providerEventId);
}

/**
 * #285: tells Google what was deleted in Kairos since the last sync (see `tombstone-drain.ts`). A
 * deleted event is deleted; an occurrence put back to its series has its one instance patched to
 * the series' own fields at its original time, and `confirmed` in case it had been cancelled.
 */
export function drainGoogleTombstones(
  accessToken: string,
  calendar: SyncCalendar,
  eventStore: EventStore,
): Promise<DrainSummary> {
  const tell = async (tombstone: ProviderTombstone, series: StoredEvent | undefined) => {
    if (series === undefined || tombstone.recurrence_id === null) {
      await deleteGoogleEvent(
        accessToken,
        calendar.provider_calendar_id,
        tombstone.provider_event_id,
      );
      return;
    }
    const instanceId =
      tombstone.instance_id ??
      (
        await getGoogleInstance(
          accessToken,
          calendar.provider_calendar_id,
          tombstone.provider_event_id,
          originalStartFor(series, tombstone.recurrence_id),
        )
      ).id;
    const plain: StoredException = {
      id: '',
      event_id: series.id,
      recurrence_id: tombstone.recurrence_id,
      cancelled: false,
      override_payload: {},
    };
    await patchGoogleEvent(accessToken, calendar.provider_calendar_id, instanceId, '*', {
      ...mapOccurrenceToGoogleWrite(series, plain),
      status: 'confirmed',
    });
  };
  return drainTombstones(
    'google-sync',
    calendar,
    eventStore,
    tell,
    (err) => err instanceof GoogleAuthError,
  );
}
