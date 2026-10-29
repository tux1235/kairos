import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import {
  createInMemoryEventStore,
  createSupabaseEventStore,
  createInMemoryUserStore,
  createInMemorySubscriptionStore,
  createSupabaseSubscriptionStore,
  createSupabaseUserStore,
  createInMemoryConnectionStore,
  createSupabaseConnectionStore,
  createInMemoryScheduleJobStore,
  createInMemoryGroupStore,
  createSupabaseGroupStore,
  createSupabaseScheduleJobStore,
  createInMemoryAvailabilityStore,
  createSupabaseAvailabilityStore,
  createInMemoryInvitationStore,
  createSupabaseInvitationStore,
  createInMemoryNotificationStore,
  createSupabaseNotificationStore,
  seedCalendars,
  seedEvents,
  seedUser,
  type AccountConnection,
  type AvailabilityAnswer,
  type AvailabilityLink,
  type AvailabilityStore,
  type AvailabilityWindow,
  type ConnectionStore,
  type EventInput,
  type EventPatch,
  type EventStore,
  type GroupStore,
  type InvitationKind,
  type InvitationStore,
  type NotificationStore,
  type PushPlatform,
  type NewGroupResource,
  type NewMember,
  type PublishedSchedule,
  type ScheduleJob,
  type ScheduleJobStore,
  type ScheduleNames,
  type StoredEvent,
  type UserStore,
  type SubscriptionStore,
  type ActiveSubscription,
} from '@kairos/db';
import {
  entitlementsFor,
  exceeds,
  limitDetail,
  participantCount,
  type Limit,
} from './entitlements.js';
import {
  calendarToIcs,
  icsToEvents,
  foldRepeats,
  icsAppearance,
  pulledAppearance,
  exchangeGoogleCode,
  fetchIcsFeed,
  getGoogleAuthUrl,
  listGoogleCalendars,
  CalDavAuthError,
  discoverCalDavCalendars,
  ICLOUD_CALDAV_URL,
  refreshIcsFeed,
  revokeGoogleToken,
  scheduleToIcs,
  type PublishedScheduleIcs,
  exchangeMicrosoftCode,
  getMicrosoftAccount,
  getMicrosoftAuthUrl,
  type CalDavCalendar,
  type GoogleOAuthConfig,
  type MicrosoftOAuthConfig,
  type SkippedVevent,
} from '@kairos/integrations';
import type { SolveRequest, ValidateResult } from '@kairos/contracts';
import { decodeSlotBitmap, slotCount, type SlotGrid } from '@kairos/core';
import {
  discoverMicrosoftCalendars,
  isCredentialFailure,
  storeCalDavCalendars,
  syncConnection,
  toNewProviderCalendars,
} from './sync-loop.js';
import { runQueuedScheduleJobs } from './schedule-worker.js';
import { parseRosterCsv } from './roster-csv.js';
import { sharedBusy } from './shared-free-busy.js';
import {
  MAX_BATCH,
  WEBHOOK_EVENTS,
  createResendSender,
  invitationEmail,
  verifyWebhook,
  type EmailSender,
} from './email.js';

export interface BuildOptions {
  /** Base URL of the solver service. Requests are proxied, never re-implemented here. */
  solverUrl?: string;
  /** #807: called once a job is queued, so `main.ts`'s worker runs it now, not at its next tick. */
  onJobQueued?: () => void;
  /** Supabase project URL, e.g. https://xyz.supabase.co. Backs the calendar/event data layer;
   * unset means fall back to the in-memory dev store (see `buildApp`). */
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  /** Google OAuth client (#157). Unset means `/v1/connections/google/*` answer 502 — same
   * "not configured yet" shape `checkDatabase` already uses for an unset Supabase project. */
  googleOAuth?: GoogleOAuthConfig;
  /** Microsoft Graph OAuth client (#158) — same "unset means 502 on its routes" rule as Google. */
  microsoftOAuth?: MicrosoftOAuthConfig;
  /** Base64, 32 bytes — encrypts `account_connection.tokens` at rest (`token-crypto.ts`, a
   * stated stand-in for SSD §12.2's "managed KMS key"; see PROJECT.md's debt register). Required
   * for `/v1/connections/*` once a Supabase project is configured. */
  tokenEncryptionKey?: string;
  /** #212: the URL prefixes `POST /v1/connections/google/start`'s `redirect_to` is allowed to
   * carry — an open-redirect guard, the same shape Supabase's own auth service uses for its
   * `redirectTo`. Defaults to the app's own deep-link schemes: `kairos://` (a store build) and
   * `exp://` (a dev client). */
  oauthRedirectAllowlist?: string[];
  /** #405: the web origins a browser may call the API from (CORS). Never `*`. Outside
   * production the Expo web dev server's `http://localhost:8082` is added. */
  webOrigins?: string[];
  /** #457: the web origin availability links are built on (`${base}/availability/${token}`).
   * Unset means a link's `url` is null; its `path` is always given. */
  linkBaseUrl?: string;
  /** #457: requests one address may make to the public `/v1/availability/*` routes per
   * `publicRateWindowMs`. */
  publicRateLimit?: number;
  publicRateWindowMs?: number;
  /** #459: the public origin of this API, for the feed and unsubscribe URLs an email carries.
   * Unset means the request's own (`X-Forwarded-Proto` and `Host`). */
  apiBaseUrl?: string;
  /** #459: sends invitation emails. Unset means Resend from `RESEND_API_KEY` and
   * `KAIROS_EMAIL_FROM`, or, without both, `POST /v1/groups/{id}/invitations` answers 503. */
  emailSender?: EmailSender;
  /** #459: Resend's webhook signing secret (`whsec_…`); unset means the webhook answers 503. */
  emailWebhookSecret?: string;
  /** #459: the service-role key, for the webhook's writes. */
  supabaseServiceRoleKey?: string;
  /** #459: invitation emails one coordinator may send in a day. */
  invitationDailyLimit?: number;
  /** #712: refuse writes past the caller's plan. Off unless `KAIROS_PLAN_LIMITS=on`, until
   * `0027` is live and the paywall (#717) can offer what lifts each limit. */
  planLimits?: boolean;
  /** #712: dev mode's subscriptions (the seed user is Free without one). Read on every request,
   * so a test can change the plan in place. */
  subscriptions?: ActiveSubscription[];
  logger?: boolean;
}

export const API_VERSION = '0.1.0';

/** Only where one status covers more than one cause a client must handle differently — see the
 * `code` property's description in `openapi.yaml` (Dev A's #17 review finding 3). */
type ProblemCode =
  | 'validation_error'
  | 'invalid_calendar'
  | 'invalid_range'
  | 'reauth_required'
  | 'invalid_roster'
  | `plan_limit_${Limit}`;

function problem(title: string, status: number, detail?: string, code?: ProblemCode) {
  return {
    title,
    status,
    ...(detail === undefined ? {} : { detail }),
    ...(code === undefined ? {} : { code }),
  };
}

async function checkSolver(solverUrl: string): Promise<'ok' | 'unreachable'> {
  try {
    const response = await fetch(new URL('/health', solverUrl), {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok ? 'ok' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

async function checkDatabase(
  supabaseUrl: string | undefined,
  supabaseAnonKey: string | undefined,
): Promise<'ok' | 'unreachable' | 'skipped'> {
  // P0 served the seed from @kairos/db in-process; Postgres (via Supabase) arrives in P1, and
  // this stays 'skipped' rather than 'unreachable' until both env vars are actually configured.
  if (!supabaseUrl || !supabaseAnonKey) return 'skipped';
  try {
    // Not the bare root: PostgREST answers 401 there on a live, healthy project too (no table
    // requested), which read a working database as unreachable (#81). A known table exercises
    // the same path the stores use and answers 200 for a healthy project.
    const response = await fetch(new URL('/rest/v1/app_user?select=id&limit=1', supabaseUrl), {
      headers: { apikey: supabaseAnonKey },
      signal: AbortSignal.timeout(1000),
    });
    return response.ok ? 'ok' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

const BUSY_STATUSES = new Set(['busy', 'free', 'tentative']);

/** ADR-008: no null element (0005's `event_alerts_no_nulls` check) — mirrored here so a bad
 * request gets a 400 instead of falling through to the database's constraint violation. */
function isValidAlerts(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((entry) => Number.isFinite(entry));
}

/** ADR-010: same hex check as `calendar.colour` (0001_init.sql) and event's own `colour` column
 * (0006_event_uid_colour_tags.sql's `event_colour_check`). */
const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/** ADR-010: "the server refuses only a null or empty tag" — mirrors 0006's
 * `event_tags_no_null_or_empty` check so a bad request gets a 400 rather than a constraint
 * violation. */
function isValidTags(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string' && entry !== '');
}

function bearerToken(header: string | undefined): string | undefined {
  const match = header === undefined ? null : /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1];
}

type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function validateEventInput(body: unknown): ValidationResult<EventInput> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;

  if (typeof b.calendar_id !== 'string' || b.calendar_id === '') {
    return { ok: false, error: '`calendar_id` is required' };
  }
  if (typeof b.title !== 'string') return { ok: false, error: '`title` is required' };
  if (typeof b.start_utc !== 'string' || Number.isNaN(Date.parse(b.start_utc))) {
    return { ok: false, error: '`start_utc` must be an RFC 3339 instant' };
  }
  if (typeof b.end_utc !== 'string' || Number.isNaN(Date.parse(b.end_utc))) {
    return { ok: false, error: '`end_utc` must be an RFC 3339 instant' };
  }
  if (Date.parse(b.end_utc) < Date.parse(b.start_utc)) {
    return { ok: false, error: '`end_utc` must not be before `start_utc`' };
  }
  if (typeof b.tz !== 'string' || b.tz === '') return { ok: false, error: '`tz` is required' };
  if (typeof b.all_day !== 'boolean') return { ok: false, error: '`all_day` must be a boolean' };
  const busyStatus = b.busy_status ?? 'busy';
  if (typeof busyStatus !== 'string' || !BUSY_STATUSES.has(busyStatus)) {
    return { ok: false, error: '`busy_status` must be one of busy, free, tentative' };
  }
  if (b.rrule !== undefined && b.rrule !== null && typeof b.rrule !== 'string') {
    return { ok: false, error: '`rrule` must be a string or null' };
  }
  if (b.location !== undefined && b.location !== null && typeof b.location !== 'string') {
    return { ok: false, error: '`location` must be a string or null' };
  }
  if (b.notes !== undefined && b.notes !== null && typeof b.notes !== 'string') {
    return { ok: false, error: '`notes` must be a string or null' };
  }
  if (b.url !== undefined && b.url !== null && typeof b.url !== 'string') {
    return { ok: false, error: '`url` must be a string or null' };
  }
  const alerts = b.alerts ?? [];
  if (!isValidAlerts(alerts)) {
    return { ok: false, error: '`alerts` must be an array of numbers' };
  }
  if (b.alarm !== undefined && typeof b.alarm !== 'boolean') {
    return { ok: false, error: '`alarm` must be a boolean' };
  }
  if (b.colour !== undefined && b.colour !== null && !HEX_COLOUR.test(b.colour as string)) {
    return { ok: false, error: '`colour` must be a 6-digit hex string or null' };
  }
  const tags = b.tags ?? [];
  if (!isValidTags(tags)) {
    return { ok: false, error: '`tags` must be an array of non-empty strings' };
  }

  return {
    ok: true,
    value: {
      calendar_id: b.calendar_id,
      title: b.title,
      start_utc: b.start_utc,
      end_utc: b.end_utc,
      tz: b.tz,
      all_day: b.all_day,
      rrule: typeof b.rrule === 'string' ? b.rrule : null,
      location: typeof b.location === 'string' ? b.location : null,
      notes: typeof b.notes === 'string' ? b.notes : null,
      url: typeof b.url === 'string' ? b.url : null,
      busy_status: busyStatus as EventInput['busy_status'],
      alerts,
      alarm: typeof b.alarm === 'boolean' ? b.alarm : false,
      colour: typeof b.colour === 'string' ? b.colour : null,
      tags,
    },
  };
}

function validateEventPatch(body: unknown): ValidationResult<EventPatch> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  const patch: EventPatch = {};

  if ('title' in b) {
    if (typeof b.title !== 'string') return { ok: false, error: '`title` must be a string' };
    patch.title = b.title;
  }
  if ('start_utc' in b) {
    if (typeof b.start_utc !== 'string' || Number.isNaN(Date.parse(b.start_utc))) {
      return { ok: false, error: '`start_utc` must be an RFC 3339 instant' };
    }
    patch.start_utc = b.start_utc;
  }
  if ('end_utc' in b) {
    if (typeof b.end_utc !== 'string' || Number.isNaN(Date.parse(b.end_utc))) {
      return { ok: false, error: '`end_utc` must be an RFC 3339 instant' };
    }
    patch.end_utc = b.end_utc;
  }
  if (
    patch.start_utc !== undefined &&
    patch.end_utc !== undefined &&
    Date.parse(patch.end_utc) < Date.parse(patch.start_utc)
  ) {
    return { ok: false, error: '`end_utc` must not be before `start_utc`' };
  }
  if ('tz' in b) {
    if (typeof b.tz !== 'string' || b.tz === '') return { ok: false, error: '`tz` is required' };
    patch.tz = b.tz;
  }
  if ('all_day' in b) {
    if (typeof b.all_day !== 'boolean') return { ok: false, error: '`all_day` must be a boolean' };
    patch.all_day = b.all_day;
  }
  if ('rrule' in b) {
    if (b.rrule !== null && typeof b.rrule !== 'string') {
      return { ok: false, error: '`rrule` must be a string or null' };
    }
    patch.rrule = b.rrule;
  }
  if ('location' in b) {
    if (b.location !== null && typeof b.location !== 'string') {
      return { ok: false, error: '`location` must be a string or null' };
    }
    patch.location = b.location;
  }
  if ('notes' in b) {
    if (b.notes !== null && typeof b.notes !== 'string') {
      return { ok: false, error: '`notes` must be a string or null' };
    }
    patch.notes = b.notes;
  }
  if ('url' in b) {
    if (b.url !== null && typeof b.url !== 'string') {
      return { ok: false, error: '`url` must be a string or null' };
    }
    patch.url = b.url;
  }
  if ('busy_status' in b) {
    if (typeof b.busy_status !== 'string' || !BUSY_STATUSES.has(b.busy_status)) {
      return { ok: false, error: '`busy_status` must be one of busy, free, tentative' };
    }
    patch.busy_status = b.busy_status as EventInput['busy_status'];
  }
  if ('alerts' in b) {
    if (!isValidAlerts(b.alerts)) {
      return { ok: false, error: '`alerts` must be an array of numbers' };
    }
    patch.alerts = b.alerts;
  }
  if ('alarm' in b) {
    if (typeof b.alarm !== 'boolean') return { ok: false, error: '`alarm` must be a boolean' };
    patch.alarm = b.alarm;
  }
  if ('colour' in b) {
    if (b.colour !== null && !HEX_COLOUR.test(b.colour as string)) {
      return { ok: false, error: '`colour` must be a 6-digit hex string or null' };
    }
    patch.colour = b.colour as string | null;
  }
  if ('tags' in b) {
    if (!isValidTags(b.tags)) {
      return { ok: false, error: '`tags` must be an array of non-empty strings' };
    }
    patch.tags = b.tags;
  }

  return { ok: true, value: patch };
}

function validateIcsImportBody(body: unknown): ValidationResult<string> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.ics !== 'string' || b.ics.trim() === '') {
    return { ok: false, error: '`ics` is required and must be a non-empty string' };
  }
  return { ok: true, value: b.ics };
}

// #360: a group's name, and a room's name, kind and seats.
function validateGroupBody(body: unknown): ValidationResult<string> {
  const name = (body as { name?: unknown } | null)?.name;
  if (typeof name !== 'string' || name.trim() === '') {
    return { ok: false, error: '`name` is required and must be a non-empty string' };
  }
  return { ok: true, value: name.trim() };
}

function validateResourceBody(body: unknown): ValidationResult<NewGroupResource> {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof b.name !== 'string' || b.name.trim() === '') {
    return { ok: false, error: '`name` is required and must be a non-empty string' };
  }
  if (typeof b.class !== 'string' || b.class.trim() === '') {
    return { ok: false, error: '`class` is required and must be a non-empty string' };
  }
  if (typeof b.capacity !== 'number' || !Number.isInteger(b.capacity) || b.capacity < 1) {
    return { ok: false, error: '`capacity` must be a whole number, at least 1' };
  }
  return { ok: true, value: { name: b.name.trim(), class: b.class.trim(), capacity: b.capacity } };
}

function validateRosterBody(body: unknown): ValidationResult<string> {
  const csv = (body as { csv?: unknown } | null)?.csv;
  if (typeof csv !== 'string')
    return { ok: false, error: '`csv` is required and must be a string' };
  return { ok: true, value: csv };
}

// #160: a feed URL is fetched from this server, so only the three schemes a calendar feed is
// published under — never `file:` or anything else a URL parser accepts.
function validateSubscriptionBody(
  body: unknown,
): ValidationResult<{ url: string; name?: string; overlay: boolean }> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.url !== 'string' || !/^(webcal|https?):\/\/[^\s/]+/i.test(b.url)) {
    return { ok: false, error: '`url` must be a webcal://, https:// or http:// URL' };
  }
  if (b.name !== undefined && (typeof b.name !== 'string' || b.name.trim() === '')) {
    return { ok: false, error: '`name`, when given, must be a non-empty string' };
  }
  // #655: a feed is an overlay unless the request says otherwise.
  if (b.overlay !== undefined && typeof b.overlay !== 'boolean') {
    return { ok: false, error: '`overlay`, when given, must be a boolean' };
  }
  return { ok: true, value: { url: b.url, name: b.name?.trim(), overlay: b.overlay ?? true } };
}

function isNameMap(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((name) => typeof name === 'string')
  );
}

// #456: which solution, and the names the feed shows — the job itself carries only keys.
function validatePublishBody(
  body: unknown,
): ValidationResult<{ rank: number; names: ScheduleNames }> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.rank !== 'number' || !Number.isInteger(b.rank) || b.rank < 1) {
    return { ok: false, error: '`rank` must be a whole number, at least 1' };
  }
  if (!isNameMap(b.sessions)) {
    return { ok: false, error: '`sessions` must map each session key to its name' };
  }
  if (b.rooms !== undefined && !isNameMap(b.rooms)) {
    return { ok: false, error: '`rooms`, when given, must map each room key to its name' };
  }
  if (b.name !== undefined && typeof b.name !== 'string') {
    return { ok: false, error: '`name`, when given, must be a string' };
  }
  return {
    ok: true,
    value: {
      rank: b.rank,
      names: { name: b.name?.trim() ?? '', sessions: b.sessions, rooms: b.rooms ?? {} },
    },
  };
}

// #457: `HH:MM` up to `24:00`, as `0018`'s checks and core's `clockMinutes` read it.
const WINDOW_START = /^([01]\d|2[0-3]):[0-5]\d$/;
const WINDOW_END = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
/** An unanswered link must not outlive its purpose by long (NFR-5). */
const MAX_LINK_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;

function validateLinkBody(
  body: unknown,
): ValidationResult<{ job_name: string; window: AvailabilityWindow; expires_at?: string }> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.name !== 'string' || b.name.trim() === '' || b.name.trim().length > 120) {
    return { ok: false, error: '`name` is required, up to 120 characters' };
  }
  const window = b.window as Record<string, unknown> | undefined;
  if (
    typeof window !== 'object' ||
    window === null ||
    typeof window.start !== 'string' ||
    typeof window.end !== 'string' ||
    !WINDOW_START.test(window.start) ||
    !WINDOW_END.test(window.end) ||
    window.start >= window.end
  ) {
    return {
      ok: false,
      error: '`window` must be `{ start, end }`, HH:MM with start before end, end up to 24:00',
    };
  }
  if (
    b.expires_at !== undefined &&
    (typeof b.expires_at !== 'string' || Number.isNaN(Date.parse(b.expires_at)))
  ) {
    return { ok: false, error: '`expires_at`, when given, must be an RFC 3339 instant' };
  }
  return {
    ok: true,
    value: {
      job_name: b.name.trim(),
      window: { start: window.start, end: window.end },
      expires_at: b.expires_at,
    },
  };
}

function validateAnswerBody(body: unknown): ValidationResult<AvailabilityAnswer> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  const label = typeof b.respondent_label === 'string' ? b.respondent_label.trim() : '';
  if (label === '' || label.length > 80) {
    return { ok: false, error: '`respondent_label` is required, up to 80 characters' };
  }
  if (typeof b.slots !== 'string') return { ok: false, error: '`slots` must be a string' };
  const avoid = b.avoid ?? null;
  if (avoid !== null && typeof avoid !== 'string') {
    return { ok: false, error: '`avoid` must be a string or null' };
  }
  return { ok: true, value: { respondent_label: label, slots: b.slots, avoid } };
}

/** A job's horizon as core's slot grid, or `undefined` when the job has none that makes one. */
function gridOf(
  horizon: unknown,
  window: AvailabilityWindow,
  slotMinutes = 30,
): SlotGrid | undefined {
  const h = horizon as { start?: unknown; end?: unknown; tz?: unknown } | undefined;
  if (typeof h?.start !== 'string' || typeof h.end !== 'string' || typeof h.tz !== 'string') {
    return undefined;
  }
  const grid = {
    startMs: Date.parse(h.start),
    endMs: Date.parse(h.end),
    timeZone: h.tz,
    slotMinutes,
    window,
  };
  try {
    return slotCount(grid) > 0 ? grid : undefined;
  } catch {
    return undefined;
  }
}

/** The feed's own `X-WR-CALNAME`, else the host it is served from. */
function feedName(url: string, ics: string): string {
  const named = /^X-WR-CALNAME:(.+)$/im.exec(ics)?.[1]?.trim();
  if (named) return named.replace(/\\([\\;,])/g, '$1');
  return new URL(url.replace(/^webcal:/i, 'https:')).hostname;
}

// EventStore only exposes range-bounded queries (services/integrations has no "all events"
// method) — this stands in for "every event a calendar could plausibly hold". A recurring
// event's own end_utc doesn't bound it anyway (overlapsRange treats rrule !== null as
// always-in-range); this bound only matters for non-recurring events, and no calendar app needs
// one before 1900 or after 2200. PROJECT.md's debt register carries the note.
const ICS_EXPORT_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

/** `uid` (ADR-009: "not user-facing"), `etag`/`provider_event_id`/`updated_at` (#157) exist on the
 * row so the sync engine can address, dedupe against and detect local changes for a provider, but
 * none of the four are on `openapi.yaml`'s `Event` schema — strip them before any event reaches a
 * response body. */
function toPublicEvent({
  uid: _uid,
  etag: _etag,
  provider_event_id: _providerEventId,
  updated_at: _updatedAt,
  ...publicEvent
}: StoredEvent): Omit<StoredEvent, 'uid' | 'etag' | 'provider_event_id' | 'updated_at'> {
  return publicEvent;
}

export function buildApp(options: BuildOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  const solverUrl = options.solverUrl ?? process.env.KAIROS_SOLVER_URL ?? 'http://127.0.0.1:8000';
  const supabaseUrl = options.supabaseUrl ?? process.env.SUPABASE_URL;
  const supabaseAnonKey = options.supabaseAnonKey ?? process.env.SUPABASE_ANON_KEY;
  const googleOAuth: GoogleOAuthConfig | undefined =
    options.googleOAuth ??
    (process.env.GOOGLE_OAUTH_CLIENT_ID &&
    process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
    process.env.GOOGLE_OAUTH_REDIRECT_URI
      ? {
          clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
          clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
          redirectUri: process.env.GOOGLE_OAUTH_REDIRECT_URI,
        }
      : undefined);
  const microsoftOAuth: MicrosoftOAuthConfig | undefined =
    options.microsoftOAuth ??
    (process.env.MICROSOFT_OAUTH_CLIENT_ID &&
    process.env.MICROSOFT_OAUTH_CLIENT_SECRET &&
    process.env.MICROSOFT_OAUTH_REDIRECT_URI
      ? {
          clientId: process.env.MICROSOFT_OAUTH_CLIENT_ID,
          clientSecret: process.env.MICROSOFT_OAUTH_CLIENT_SECRET,
          redirectUri: process.env.MICROSOFT_OAUTH_REDIRECT_URI,
        }
      : undefined);
  const tokenEncryptionKey = options.tokenEncryptionKey ?? process.env.KAIROS_TOKEN_ENCRYPTION_KEY;
  const oauthRedirectAllowlist = options.oauthRedirectAllowlist ??
    process.env.KAIROS_OAUTH_REDIRECT_ALLOWLIST?.split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0) ?? ['kairos://', 'exp://'];
  const webOrigins = [
    ...(options.webOrigins ??
      process.env.KAIROS_WEB_ORIGINS?.split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0) ??
      []),
    ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:8082']),
  ];

  // #405: a browser preflights any call with a bearer token or a JSON body, and blocks the call
  // unless the answer names its origin. Native apps send no preflight. Another origin gets no
  // CORS headers at all, so its browser blocks it.
  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin === undefined) return;
    reply.header('vary', 'Origin');
    if (webOrigins.includes(origin)) reply.header('access-control-allow-origin', origin);
  });

  app.options('/v1/*', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin !== undefined && webOrigins.includes(origin)) {
      reply
        .header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE')
        .header('access-control-allow-headers', 'authorization, content-type')
        .header('access-control-max-age', '600');
    }
    return reply.code(204).send();
  });
  // The dev-mode data layer: in-memory, unauthenticated, seeded from @kairos/db's fixtures.
  // Used whenever Supabase isn't configured — local dev and most of this file's own tests.
  const devStore = createInMemoryEventStore(seedCalendars, seedEvents);

  // Picks the store a request should use. When Supabase is configured, every request must carry
  // the caller's own access token so Postgres RLS (0002_rls_policies.sql) evaluates as that
  // user — the API never queries with the anon key alone (SSD §12.2). Returns undefined when
  // auth is required but missing, which the route maps to 401.
  function storeFor(request: FastifyRequest): EventStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseEventStore(supabaseUrl, supabaseAnonKey, token);
  }

  const devUserStore = createInMemoryUserStore(seedUser);

  // Same selection rule as storeFor, for the one table storeFor doesn't cover.
  function userStoreFor(request: FastifyRequest): UserStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devUserStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseUserStore(supabaseUrl, supabaseAnonKey, token);
  }

  const devSubscriptionStore = createInMemorySubscriptionStore(options.subscriptions);
  const planLimits = options.planLimits ?? process.env.KAIROS_PLAN_LIMITS === 'on';

  // Same selection rule as userStoreFor: `my_subscriptions()` (0027) reads the caller's token.
  function subscriptionStoreFor(request: FastifyRequest): SubscriptionStore | undefined {
    const token = callerToken(request);
    if (token === undefined) return undefined;
    return subscriptionStoreForToken(token);
  }

  // The OAuth callbacks' counterpart, like `connectionStoreForToken`.
  function subscriptionStoreForToken(accessToken: string): SubscriptionStore {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devSubscriptionStore;
    return createSupabaseSubscriptionStore(supabaseUrl, supabaseAnonKey, accessToken);
  }

  // #712: §9.2's limits, read from the caller's plan on every write that could pass one
  // (ADR-034), whatever the device's cached entitlements say. Each refusal is a 403 whose `code`
  // names the limit. A downgrade deletes nothing: what is already over stays readable, and is
  // refused only where a write would keep it over. Nothing is read or refused while `planLimits`
  // is off.
  async function planFor(subscriptions: SubscriptionStore) {
    return entitlementsFor(await subscriptions.listActiveSubscriptions());
  }

  function planLimit(plan: Awaited<ReturnType<typeof planFor>>, limit: Limit) {
    return problem('Plan limit', 403, limitDetail(plan, limit), `plan_limit_${limit}`);
  }

  /** A new account past the plan's `connected_accounts`. Reconnecting one the caller has is never
   * refused, and a disconnected (`revoked`) one doesn't count. */
  async function accountRefusal(
    store: ConnectionStore,
    subscriptions: SubscriptionStore,
    provider: AccountConnection['provider'],
    account: string,
  ) {
    if (!planLimits) return;
    const connected = (await store.listConnections()).filter((c) => c.status !== 'revoked');
    if (connected.some((c) => c.provider === provider && c.account_email === account)) return;
    const plan = await planFor(subscriptions);
    if (exceeds(plan, 'connected_accounts', connected.length + 1)) {
      return planLimit(plan, 'connected_accounts');
    }
  }

  /** A job whose request is past the plan's people, or, when `solve` is set, a solve past the
   * plan's `active_jobs`: the caller's jobs `queued` or `running`, other than `jobId` itself. */
  async function jobRefusal(
    store: ScheduleJobStore,
    subscriptions: SubscriptionStore,
    spec: unknown,
    solve: boolean,
    jobId?: string,
  ) {
    if (!planLimits) return;
    const plan = await planFor(subscriptions);
    if (exceeds(plan, 'participants_per_job', participantCount(spec))) {
      return planLimit(plan, 'participants_per_job');
    }
    if (!solve) return;
    const active = (await store.listJobs()).filter(
      (job) => job.id !== jobId && (job.status === 'queued' || job.status === 'running'),
    );
    if (exceeds(plan, 'active_jobs', active.length + 1)) return planLimit(plan, 'active_jobs');
  }

  const devConnectionStore = createInMemoryConnectionStore();

  // Dev mode (no Supabase configured) ignores auth entirely for every other store here — a
  // request with no Authorization header still reaches the shared dev store (see
  // events-write.test.ts). The connect flow still needs *some* token-shaped value to key
  // `state` by, so it stands in with a fixed placeholder rather than requiring a bearer header
  // dev mode otherwise never asks for.
  function callerToken(request: FastifyRequest): string | undefined {
    const token = bearerToken(request.headers.authorization);
    if (token !== undefined) return token;
    return supabaseUrl === undefined || supabaseAnonKey === undefined ? 'dev' : undefined;
  }

  // Same selection rule as storeFor/userStoreFor. `connectionStoreForToken` exists alongside this
  // because the OAuth callback (`GET /v1/connections/google/callback`) is a plain browser
  // redirect — it carries no Authorization header at all, only `state` (see
  // `consumePendingConnectionState`), which resolves back to the caller's own access token.
  function connectionStoreFor(request: FastifyRequest): ConnectionStore | undefined {
    const token = callerToken(request);
    if (token === undefined) return undefined;
    return connectionStoreForToken(token);
  }

  function connectionStoreForToken(accessToken: string): ConnectionStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devConnectionStore;
    if (tokenEncryptionKey === undefined) return undefined;
    return createSupabaseConnectionStore(
      supabaseUrl,
      supabaseAnonKey,
      accessToken,
      tokenEncryptionKey,
    );
  }

  const devScheduleJobStore = createInMemoryScheduleJobStore();

  // Same selection rule as storeFor: the caller's own token, so RLS (0013) scopes every read.
  function scheduleJobStoreFor(request: FastifyRequest): ScheduleJobStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devScheduleJobStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseScheduleJobStore(supabaseUrl, supabaseAnonKey, token);
  }

  const devGroupStore = createInMemoryGroupStore();

  // Same selection rule again: the caller's own token, so RLS (0014) scopes every group.
  function groupStoreFor(request: FastifyRequest): GroupStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devGroupStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseGroupStore(supabaseUrl, supabaseAnonKey, token);
  }

  // #458: in dev mode the seed user is the one who can share free/busy, from the dev events.
  const devAvailabilityStore = createInMemoryAvailabilityStore(devScheduleJobStore, Date.now, {
    user_id: seedUser.id,
    display_name: seedUser.display_name,
    email: seedUser.email,
    async events(horizon) {
      const events = await devStore.listEvents({ from: horizon.start, to: horizon.end });
      const exceptions = await devStore.listExceptions(events.map((event) => event.id));
      return events.map((event) => ({
        start_utc: event.start_utc,
        end_utc: event.end_utc,
        tz: event.tz,
        all_day: event.all_day,
        busy_status: event.busy_status,
        rrule: event.rrule,
        exceptions: exceptions
          .filter((exception) => exception.event_id === event.id)
          .map((exception) => ({
            recurrence_id: exception.recurrence_id,
            cancelled: exception.cancelled,
            start_utc: exception.override_payload?.start_utc ?? null,
            end_utc: exception.override_payload?.end_utc ?? null,
            all_day: exception.override_payload?.all_day ?? null,
            busy_status: exception.override_payload?.busy_status ?? null,
          })),
      }));
    },
  });

  // #457: the job's owner, by their own token (RLS and `0018`'s ownership check).
  function availabilityStoreFor(request: FastifyRequest): AvailabilityStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devAvailabilityStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseAvailabilityStore(supabaseUrl, supabaseAnonKey, token);
  }

  // A respondent has no account: the anon key alone, so the link's token is the only key.
  function publicAvailabilityStore(): AvailabilityStore {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devAvailabilityStore;
    return createSupabaseAvailabilityStore(supabaseUrl, supabaseAnonKey, supabaseAnonKey);
  }

  const linkBaseUrl = (options.linkBaseUrl ?? process.env.KAIROS_LINK_BASE_URL)?.replace(
    /\/+$/,
    '',
  );

  function toPublicLink(link: AvailabilityLink) {
    const path = `/availability/${link.token}`;
    return { ...link, path, url: linkBaseUrl === undefined ? null : `${linkBaseUrl}${path}` };
  }

  // #457's rate limit on the public routes: a fixed window per address, in this process. One API
  // instance today, like `pendingConnections`; PROJECT.md's debt register carries both. Behind
  // Railway's proxy the caller is the last `x-forwarded-for` entry, the one the proxy added.
  const publicRateLimit = options.publicRateLimit ?? 120;
  const publicRateWindowMs = options.publicRateWindowMs ?? 10 * 60 * 1000;
  const publicHits = new Map<string, { count: number; resetAt: number }>();

  function rateLimited(request: FastifyRequest, reply: FastifyReply): boolean {
    const forwarded = request.headers['x-forwarded-for'];
    const chain = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',');
    const caller = chain.at(-1)?.trim() || request.ip;
    const now = Date.now();
    if (publicHits.size > 10_000) {
      for (const [key, entry] of publicHits) if (entry.resetAt <= now) publicHits.delete(key);
    }
    let entry = publicHits.get(caller);
    if (entry === undefined || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + publicRateWindowMs };
      publicHits.set(caller, entry);
    }
    entry.count += 1;
    if (entry.count <= publicRateLimit) return false;
    void reply
      .code(429)
      .header('retry-after', String(Math.ceil((entry.resetAt - now) / 1000)))
      .send(problem('Too many requests', 429));
    return true;
  }

  // #459: invitation emails (ADR-030). The coordinator's by their own token, the unsubscribe
  // link's signed out, the webhook's as the service role.
  const devInvitationStore = createInMemoryInvitationStore();
  const serviceRoleKey = options.supabaseServiceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

  function invitationStoreFor(request: FastifyRequest): InvitationStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devInvitationStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseInvitationStore(supabaseUrl, supabaseAnonKey, token);
  }

  function publicInvitationStore(): InvitationStore {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devInvitationStore;
    return createSupabaseInvitationStore(supabaseUrl, supabaseAnonKey, supabaseAnonKey);
  }

  function serviceInvitationStore(): InvitationStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devInvitationStore;
    if (serviceRoleKey === undefined) return undefined;
    return createSupabaseInvitationStore(supabaseUrl, serviceRoleKey, serviceRoleKey);
  }

  const resendKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.KAIROS_EMAIL_FROM;
  const emailSender =
    options.emailSender ??
    (resendKey && emailFrom ? createResendSender(resendKey, emailFrom) : undefined);
  const emailWebhookSecret = options.emailWebhookSecret ?? process.env.RESEND_WEBHOOK_SECRET;
  const invitationDailyLimit = options.invitationDailyLimit ?? 100;

  // #460: a user's device tokens and a job's notifications, by the caller's own token.
  const devNotificationStore = createInMemoryNotificationStore();

  function notificationStoreFor(request: FastifyRequest): NotificationStore | undefined {
    if (supabaseUrl === undefined || supabaseAnonKey === undefined) return devNotificationStore;
    const token = bearerToken(request.headers.authorization);
    if (token === undefined) return undefined;
    return createSupabaseNotificationStore(supabaseUrl, supabaseAnonKey, token);
  }

  function publicOrigin(request: FastifyRequest): string {
    const configured = options.apiBaseUrl ?? process.env.KAIROS_API_BASE_URL;
    if (configured) return configured.replace(/\/+$/, '');
    const forwarded = request.headers['x-forwarded-proto'];
    const proto = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
    return `${proto || request.protocol}://${request.headers.host}`;
  }

  // #406: a store throws alike when PostgREST rejects the caller's token and when the database is
  // down, so the catches answered an expired or broken session as an outage. Only once a store
  // has failed, Supabase Auth is asked whether it accepts the token; a network failure there
  // proves nothing, so it leaves the answer a 502.
  async function tokenRejected(request: FastifyRequest): Promise<boolean> {
    const token = bearerToken(request.headers.authorization);
    if (token === undefined || supabaseUrl === undefined || supabaseAnonKey === undefined) {
      return false;
    }
    try {
      const response = await fetch(new URL('/auth/v1/user', supabaseUrl), {
        headers: { apikey: supabaseAnonKey, authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2000),
      });
      return response.status === 401 || response.status === 403;
    } catch {
      return false;
    }
  }

  function invalidToken(reply: FastifyReply) {
    return reply.code(401).send(problem('Unauthorized', 401, 'Invalid or expired bearer token'));
  }

  /** A store call failed: 401 for a token Supabase rejects, else 502 with the cause logged
   * (#234). `withDetail` keeps the cause on the answer, where a route already sent it. */
  async function databaseFailure(
    request: FastifyRequest,
    reply: FastifyReply,
    err: unknown,
    withDetail = false,
  ) {
    if (await tokenRejected(request)) return invalidToken(reply);
    const message = err instanceof Error ? err.message : String(err);
    app.log.error(
      `${request.method} ${request.routeOptions.url} failed (request ${request.id}): ${message}`,
    );
    return reply
      .code(502)
      .send(problem('Database unavailable', 502, withDetail ? message : undefined));
  }

  // `POST /v1/connections/google/start` has the caller's bearer token (an ordinary authenticated
  // API call); the browser then leaves for Google's consent screen and comes back on
  // `GET .../callback` with no headers of our choosing, only `state`. Rather than round-tripping
  // the live access token through a URL that also passes through Google's own redirect chain and
  // logs, `state` is a random, short-lived, server-side correlation id — a small in-process map,
  // the same single-instance stand-in class as `main.ts`'s interval loop (PROJECT.md's debt
  // register carries both).
  interface PendingConnection {
    accessToken: string;
    expiresAt: number;
    /** #212: where the callback sends the browser once it's done, so an in-app browser
     * (`openAuthSessionAsync`) closes itself instead of leaving the user looking at raw JSON.
     * Unset means the callback answers JSON as before — the pre-#212 behaviour, still exercised
     * by anything that doesn't pass one. */
    redirectTo?: string;
  }
  const pendingConnections = new Map<string, PendingConnection>();
  const PENDING_CONNECTION_TTL_MS = 10 * 60 * 1000;

  function createPendingConnectionState(accessToken: string, redirectTo?: string): string {
    const state = randomUUID();
    pendingConnections.set(state, {
      accessToken,
      expiresAt: Date.now() + PENDING_CONNECTION_TTL_MS,
      redirectTo,
    });
    return state;
  }

  function consumePendingConnectionState(state: string): PendingConnection | undefined {
    const entry = pendingConnections.get(state);
    pendingConnections.delete(state);
    if (entry === undefined || entry.expiresAt < Date.now()) return undefined;
    return entry;
  }

  // #212: an open-redirect guard — `redirect_to` may only be one of the app's own deep-link
  // targets, never an arbitrary URL the callback would then 302 a browser to.
  function isAllowedRedirect(url: string): boolean {
    return oauthRedirectAllowlist.some((prefix) => url.startsWith(prefix));
  }

  // ADR-008's all-day mapping needs "the calendar's own zone", which `calendar` has no column
  // for (SSD §6.4 doesn't give it one). The ICS import route already faces the identical gap and
  // resolves it the same way: the connecting/syncing user's own `home_tz`, falling back to 'UTC'
  // rather than blocking the sync on a missing profile.
  async function homeTzFor(request: FastifyRequest): Promise<string> {
    try {
      const result = await userStoreFor(request)?.getCurrentUser();
      if (result?.ok) return result.value.home_tz;
    } catch {
      // fall through to 'UTC'
    }
    return 'UTC';
  }

  // #158: one connection's sync, whichever provider — `sync-loop.ts`'s `syncConnection`, the
  // same loop the automatic sweep runs. `discover: false` only on a new connection's first sync,
  // which has just discovered its calendars.
  async function syncOneConnection(
    connectionStore: ConnectionStore,
    connection: Pick<AccountConnection, 'id' | 'provider' | 'account_email'>,
    eventStore: EventStore,
    calendarTz: string,
    discover = true,
  ): Promise<number> {
    return syncConnection(
      connectionStore,
      eventStore,
      connection,
      { google: googleOAuth, microsoft: microsoftOAuth },
      calendarTz,
      discover,
      (message) => app.log.error(`syncOneConnection: ${message}`),
    );
  }

  // #335: a new connection's first sync runs after the answer, not before it. A phone's browser
  // closes only once it reaches the redirect, and a whole first pull kept it loading; iCloud's
  // `Connect` waited as long. The connection and its calendars are stored first, and the client
  // already says its calendars "will appear shortly". A failure here is logged, not answered: the
  // sweep syncs the connection again within 30 s and sets its status the way it always does.
  function firstSyncAfterAnswer(route: string, sync: () => Promise<unknown>): void {
    sync().catch((err) =>
      app.log.error(
        `${route}: first sync failed: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  }

  app.get('/health', async () => {
    const [solver, database] = await Promise.all([
      checkSolver(solverUrl),
      checkDatabase(supabaseUrl, supabaseAnonKey),
    ]);

    return {
      status: solver === 'ok' && database !== 'unreachable' ? 'ok' : 'degraded',
      service: 'api',
      version: API_VERSION,
      dependencies: { solver, database },
    };
  });

  // FR-1: exposes the signed-in caller's own home_tz, the piece Dev A's client needs to render
  // the calendar in the right zone instead of the seeded fixture's. See user-store.ts for the
  // open question this leaves for the caller-has-no-app_user-row-yet case.
  app.get('/v1/me', async (request, reply) => {
    const store = userStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      const result = await store.getCurrentUser();
      if (!result.ok) return reply.code(404).send(problem('Not found', 404));
      return { data: result.value };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // #711, ADR-034: the caller's tier, what it grants and when it renews or ends, evaluated here
  // against `subscription` (§9.4). The device caches it; D-4 and D-5 read that cache.
  app.get('/v1/me/entitlements', async (request, reply) => {
    const store = subscriptionStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      return { data: entitlementsFor(await store.listActiveSubscriptions()) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.get('/v1/calendars', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      return { data: await store.listCalendars() };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // FR-10: one calendar's events as one VCALENDAR. Series masters only, same as GET /v1/events —
  // recurrence stays client-expanded. listCalendars() is RLS-scoped to the caller (or the dev
  // store's whole fixture set), so finding the id there doubles as the ownership check listEvents
  // alone wouldn't give: an unknown or unowned calendar_id there just returns no rows, which would
  // read as "empty calendar" instead of 404.
  app.get<{ Params: { id: string } }>('/v1/calendars/:id/ics', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      const calendar = (await store.listCalendars()).find((c) => c.id === request.params.id);
      if (!calendar) return reply.code(404).send(problem('Not found', 404));

      const events = await store.listEvents({ ...ICS_EXPORT_RANGE, calendarId: calendar.id });
      // #159: cancelled occurrences as EXDATE, overrides as RECURRENCE-ID VEVENTs.
      const exceptions = await store.listExceptions(events.map((event) => event.id));
      return reply
        .type('text/calendar; charset=utf-8')
        .send(calendarToIcs(calendar.name, events, new Date(), exceptions));
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // FR-10, the reverse: a whole .ics file's text in, events created in the caller's calendar.
  // A VEVENT icsToEvents can't place is reported in `skipped` rather than failing the request;
  // a VEVENT it places but the store then rejects (a race against the calendar being deleted
  // mid-import, say) is folded into the same list rather than a second, differently-shaped error.
  app.post<{ Params: { id: string }; Body: unknown }>(
    '/v1/calendars/:id/import',
    async (request, reply) => {
      const store = storeFor(request);
      if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

      const body = validateIcsImportBody(request.body);
      if (!body.ok) {
        return reply.code(400).send(problem('Invalid import', 400, body.error, 'validation_error'));
      }

      try {
        const calendar = (await store.listCalendars()).find((c) => c.id === request.params.id);
        if (!calendar) return reply.code(404).send(problem('Not found', 404));
        // #293: a read-only provider calendar refuses the next push, and a feed's next refresh
        // rewrites it, so neither can take an import.
        if (!calendar.writable) {
          return reply
            .code(400)
            .send(
              problem('Invalid calendar', 400, 'the calendar is read-only', 'invalid_calendar'),
            );
        }

        // The importing user's own zone resolves an all-day or floating-local-time VEVENT
        // (icsToEvents' defaultTz). A profile that's missing or unreachable shouldn't block an
        // otherwise-working import, so this falls back to 'UTC' rather than joining the outer
        // try/catch's 502.
        let defaultTz = 'UTC';
        try {
          const currentUser = await userStoreFor(request)?.getCurrentUser();
          if (currentUser?.ok) defaultTz = currentUser.value.home_tz;
        } catch {
          // fall through with 'UTC'
        }

        const parsed = icsToEvents(body.value, calendar.id, defaultTz);
        const { exceptions, skipped } = parsed;
        // #656: lessons a timetable wrote one by one, where they are plainly one series.
        const events = foldRepeats(parsed.events, exceptions, defaultTz);
        const imported = [];
        const failed: SkippedVevent[] = [...skipped];
        // #223 / ADR-009 decision 2: an event whose UID is already in this calendar is updated,
        // not duplicated. #284: its colour and tags change only where the file says otherwise.
        const existing = await store.listEvents({ ...ICS_EXPORT_RANGE, calendarId: calendar.id });
        const existingByUid = new Map(
          existing
            .filter((event) => event.uid != null)
            .map((event) => [event.uid as string, event.id]),
        );
        for (const input of events) {
          const existingId = input.uid == null ? undefined : existingByUid.get(input.uid);
          const previous = existing.find((event) => event.id === existingId);
          const result =
            existingId === undefined
              ? await store.createEvent(input)
              : await store.updateEvent(existingId, {
                  ...(previous === undefined
                    ? {}
                    : pulledAppearance(previous, icsAppearance(input))),
                  title: input.title,
                  start_utc: input.start_utc,
                  end_utc: input.end_utc,
                  tz: input.tz,
                  all_day: input.all_day,
                  rrule: input.rrule,
                  location: input.location,
                  notes: input.notes,
                  url: input.url,
                  busy_status: input.busy_status,
                  alerts: input.alerts,
                  alarm: input.alarm,
                });
          if (result.ok) {
            imported.push(toPublicEvent(result.value));
            if (input.uid != null) existingByUid.set(input.uid, result.value.id);
          } else {
            failed.push({ uid: input.uid ?? null, reason: `Could not save: ${result.error}` });
          }
        }
        // #223: EXDATEs and RECURRENCE-ID VEVENTs onto their series' `event_exception` rows.
        for (const exception of exceptions) {
          const eventId = existingByUid.get(exception.uid);
          if (eventId === undefined) {
            failed.push({ uid: exception.uid, reason: 'Its series was not imported' });
            continue;
          }
          const saved = await store.upsertException(
            exception.cancelled
              ? {
                  event_id: eventId,
                  recurrence_id: exception.recurrence_id,
                  cancelled: true,
                  override_payload: null,
                }
              : {
                  event_id: eventId,
                  recurrence_id: exception.recurrence_id,
                  cancelled: false,
                  override_payload: exception.override_payload,
                },
          );
          if (!saved.ok) {
            failed.push({ uid: exception.uid, reason: `Could not save: ${saved.error}` });
          }
        }

        return { data: { imported, skipped: failed } };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // #160: subscribe to a remote ICS feed. The feed is fetched before anything is created, so a
  // URL that doesn't answer with a calendar leaves no empty calendar behind.
  app.post<{ Body: unknown }>('/v1/calendars/subscriptions', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    const body = validateSubscriptionBody(request.body);
    if (!body.ok) {
      return reply
        .code(400)
        .send(problem('Invalid subscription', 400, body.error, 'validation_error'));
    }

    const fetched = await fetchIcsFeed(body.value.url);
    if (fetched.status !== 'ok' || !/BEGIN:VCALENDAR/i.test(fetched.body ?? '')) {
      return reply
        .code(502)
        .send(
          problem(
            'Feed unavailable',
            502,
            fetched.status === 'ok'
              ? 'the response is not an iCalendar feed'
              : (fetched.message ?? 'the feed could not be fetched'),
          ),
        );
    }

    try {
      const name = body.value.name ?? feedName(body.value.url, fetched.body ?? '');
      const calendar = await store.createFeedCalendar({
        name,
        feedUrl: body.value.url,
        overlay: body.value.overlay,
      });
      // #294: answered once the calendar exists; its events follow. Writing a real feed's events
      // took up to two minutes, and the client already says they "will appear shortly". A fill
      // that fails leaves `feed_refreshed_at` null, which the next sweep treats as due.
      const homeTz = await homeTzFor(request);
      void refreshIcsFeed(
        {
          id: calendar.id,
          name,
          feed_url: body.value.url,
          feed_etag: null,
          feed_last_modified: null,
          feed_refreshed_at: null,
          feed_error: null,
          home_tz: homeTz,
        },
        store,
        new Date(),
        fetched,
      ).catch((err: unknown) =>
        app.log.error(
          `Filling feed calendar ${calendar.id} failed (request ${request.id}): ` +
            (err instanceof Error ? err.message : String(err)),
        ),
      );
      return reply.code(201).send({ data: calendar });
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.get<{ Querystring: { from?: string; to?: string; calendar_id?: string } }>(
    '/v1/events',
    async (request, reply) => {
      const store = storeFor(request);
      if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

      const { from, to, calendar_id: calendarId } = request.query;

      const fromMs = from === undefined ? NaN : Date.parse(from);
      const toMs = to === undefined ? NaN : Date.parse(to);
      if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
        return reply
          .code(400)
          .send(
            problem(
              'Invalid range',
              400,
              '`from` and `to` must be RFC 3339 UTC instants',
              'validation_error',
            ),
          );
      }
      if (toMs <= fromMs) {
        return reply
          .code(400)
          .send(problem('Invalid range', 400, '`to` must be after `from`', 'invalid_range'));
      }

      try {
        // Not undefined: the checks above already returned 400 for that case.
        const data = await store.listEvents({ from: from!, to: to!, calendarId });
        return { data: data.map(toPublicEvent) };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.post<{ Body: unknown }>('/v1/events', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    const input = validateEventInput(request.body);
    if (!input.ok) {
      return reply.code(400).send(problem('Invalid event', 400, input.error, 'validation_error'));
    }

    try {
      const result = await store.createEvent(input.value);
      if (!result.ok) {
        return reply
          .code(400)
          .send(
            problem(
              'Invalid calendar',
              400,
              '`calendar_id` does not exist or is not yours',
              'invalid_calendar',
            ),
          );
      }
      return reply.code(201).send({ data: toPublicEvent(result.value) });
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.patch<{ Params: { id: string }; Body: unknown }>('/v1/events/:id', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    const patch = validateEventPatch(request.body);
    if (!patch.ok) {
      return reply.code(400).send(problem('Invalid event', 400, patch.error, 'validation_error'));
    }

    try {
      const result = await store.updateEvent(request.params.id, patch.value);
      if (!result.ok) {
        if (result.error === 'invalid_range') {
          return reply
            .code(400)
            .send(
              problem(
                'Invalid event',
                400,
                '`end_utc` must not be before `start_utc`',
                'invalid_range',
              ),
            );
        }
        return reply.code(404).send(problem('Not found', 404));
      }
      return { data: toPublicEvent(result.value) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.delete<{ Params: { id: string } }>('/v1/events/:id', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      const result = await store.deleteEvent(request.params.id);
      if (!result.ok) return reply.code(404).send(problem('Not found', 404));
      return reply.code(204).send();
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.get('/v1/connections', async (request, reply) => {
    const store = connectionStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      return { data: await store.listConnections() };
    } catch (err) {
      // #234: a bare `catch {}` here answered a missing column exactly like a real outage — a
      // schema drift and a down database both read as "Database unavailable" with nothing to
      // tell them apart, which cost a session about an hour chasing the wrong cause. The
      // `detail` on the response helps whoever is holding the phone; this line is for whoever
      // is reading the server's own output.
      return databaseFailure(request, reply, err, true);
    }
  });

  app.post<{ Body: { redirect_to?: string } | undefined }>(
    '/v1/connections/google/start',
    async (request, reply) => {
      const token = callerToken(request);
      if (!token) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      if (!googleOAuth) {
        return reply.code(502).send(problem('Google is not configured', 502));
      }

      const redirectTo = request.body?.redirect_to;
      if (redirectTo !== undefined && !isAllowedRedirect(redirectTo)) {
        return reply
          .code(400)
          .send(
            problem(
              'Invalid redirect',
              400,
              '`redirect_to` is not an allowed target',
              'validation_error',
            ),
          );
      }

      const state = createPendingConnectionState(token, redirectTo);
      return { data: { url: getGoogleAuthUrl(googleOAuth, state) } };
    },
  );

  app.get<{ Querystring: { code?: string; state?: string } }>(
    '/v1/connections/google/callback',
    async (request, reply) => {
      const { code, state } = request.query;
      if (!code || !state) {
        return reply
          .code(400)
          .send(
            problem('Invalid callback', 400, '`code` and `state` are required', 'validation_error'),
          );
      }
      if (!googleOAuth) {
        return reply.code(502).send(problem('Google is not configured', 502));
      }

      const pending = consumePendingConnectionState(state);
      if (!pending) {
        return reply
          .code(400)
          .send(problem('Invalid callback', 400, 'Unknown or expired state', 'validation_error'));
      }
      const { accessToken, redirectTo } = pending;
      // #212: once `state` names a redirect target, the browser is the thing to answer from here
      // on — a phone's `openAuthSessionAsync` only closes itself once the browser reaches that
      // target, so every remaining exit from this handler goes through `finish` instead of a
      // plain JSON reply.
      function finish(outcome: 'connected' | 'failed', body: unknown, status = 200, code?: string) {
        if (redirectTo === undefined) return reply.code(status).send(body);
        return reply.redirect(`${redirectTo}?status=${outcome}${code ? `&code=${code}` : ''}`);
      }
      const connectionStore = connectionStoreForToken(accessToken);
      if (!connectionStore) {
        // #234: this is never a database outage — `connectionStoreForToken` only returns
        // undefined here because `tokenEncryptionKey` (`KAIROS_TOKEN_ENCRYPTION_KEY`) is unset,
        // a config problem the old "Database unavailable" text actively misnamed.
        return finish(
          'failed',
          problem('Kairos is not configured', 502, 'KAIROS_TOKEN_ENCRYPTION_KEY is not set'),
          502,
        );
      }

      try {
        const tokens = await exchangeGoogleCode(googleOAuth, code);

        // #211: the account this connection is *for*, so a second Google account creates a
        // second row instead of overwriting the first. The Calendar API documents the primary
        // calendar's own id as the authenticated user's email address — already fetched below,
        // no extra scope or call needed.
        const googleCalendars = await listGoogleCalendars(tokens.accessToken);
        const primaryCalendar = googleCalendars.find((calendar) => calendar.primary);
        if (!primaryCalendar) {
          throw new Error('Google calendarList had no primary calendar to identify the account by');
        }
        const refused = await accountRefusal(
          connectionStore,
          subscriptionStoreForToken(accessToken),
          'google',
          primaryCalendar.id,
        );
        if (refused) return finish('failed', refused, 403, refused.code);
        const connection = await connectionStore.upsertConnection(
          'google',
          tokens,
          primaryCalendar.id,
        );

        await connectionStore.upsertProviderCalendars(
          connection.id,
          toNewProviderCalendars(googleCalendars),
        );

        // The initial full sync (#157's own acceptance criterion), not just the connection row,
        // after the redirect (#335) — a fake bearer-authenticated request object isn't available
        // here, so `home_tz` falls back to 'UTC' the same way `homeTzFor` does for a missing
        // profile; the interval loop and the manual `/sync` endpoint both redo this with the real
        // value shortly after. `discoverCalendars: false` — the calendars were just discovered and
        // mirrored above; syncing again would only repeat the same Google API call.
        const eventStore =
          supabaseUrl && supabaseAnonKey
            ? createSupabaseEventStore(supabaseUrl, supabaseAnonKey, accessToken)
            : devStore;
        firstSyncAfterAnswer('GET /v1/connections/google/callback', () =>
          syncOneConnection(connectionStore, connection, eventStore, 'UTC', false),
        );

        return finish('connected', { data: connection });
      } catch (err) {
        return finish(
          'failed',
          problem(
            'Google connection failed',
            502,
            err instanceof Error ? err.message : String(err),
          ),
          502,
        );
      }
    },
  );

  // #158: connect a Microsoft (Outlook / Microsoft 365) account — the same state-keyed OAuth
  // round trip as Google's, and the same `redirect_to` rule (#212).
  app.post<{ Body: { redirect_to?: string } | undefined }>(
    '/v1/connections/microsoft/start',
    async (request, reply) => {
      const token = callerToken(request);
      if (!token) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      if (!microsoftOAuth) return reply.code(502).send(problem('Microsoft is not configured', 502));
      const redirectTo = request.body?.redirect_to;
      if (redirectTo !== undefined && !isAllowedRedirect(redirectTo)) {
        return reply
          .code(400)
          .send(
            problem(
              'Invalid redirect',
              400,
              '`redirect_to` is not an allowed target',
              'validation_error',
            ),
          );
      }
      const state = createPendingConnectionState(token, redirectTo);
      return { data: { url: getMicrosoftAuthUrl(microsoftOAuth, state) } };
    },
  );

  app.get<{ Querystring: { code?: string; state?: string } }>(
    '/v1/connections/microsoft/callback',
    async (request, reply) => {
      const { code, state } = request.query;
      if (!code || !state) {
        return reply
          .code(400)
          .send(
            problem('Invalid callback', 400, '`code` and `state` are required', 'validation_error'),
          );
      }
      if (!microsoftOAuth) return reply.code(502).send(problem('Microsoft is not configured', 502));
      const pending = consumePendingConnectionState(state);
      if (!pending) {
        return reply
          .code(400)
          .send(problem('Invalid callback', 400, 'Unknown or expired state', 'validation_error'));
      }
      const { accessToken, redirectTo } = pending;
      function finish(outcome: 'connected' | 'failed', body: unknown, status = 200, code?: string) {
        if (redirectTo === undefined) return reply.code(status).send(body);
        return reply.redirect(`${redirectTo}?status=${outcome}${code ? `&code=${code}` : ''}`);
      }
      const connectionStore = connectionStoreForToken(accessToken);
      if (!connectionStore) {
        return finish(
          'failed',
          problem('Kairos is not configured', 502, 'KAIROS_TOKEN_ENCRYPTION_KEY is not set'),
          502,
        );
      }
      try {
        const tokens = await exchangeMicrosoftCode(microsoftOAuth, code);
        const account = await getMicrosoftAccount(tokens.accessToken);
        const refused = await accountRefusal(
          connectionStore,
          subscriptionStoreForToken(accessToken),
          'microsoft',
          account,
        );
        if (refused) return finish('failed', refused, 403, refused.code);
        const connection = await connectionStore.upsertConnection('microsoft', tokens, account);
        await discoverMicrosoftCalendars(connectionStore, connection.id, tokens.accessToken);
        const eventStore =
          supabaseUrl && supabaseAnonKey
            ? createSupabaseEventStore(supabaseUrl, supabaseAnonKey, accessToken)
            : devStore;
        firstSyncAfterAnswer('GET /v1/connections/microsoft/callback', () =>
          syncOneConnection(connectionStore, connection, eventStore, 'UTC', false),
        );
        return finish('connected', { data: connection });
      } catch (err) {
        return finish(
          'failed',
          problem(
            'Microsoft connection failed',
            502,
            err instanceof Error ? err.message : String(err),
          ),
          502,
        );
      }
    },
  );

  // #158: connect an iCloud account over CalDAV. No OAuth exists for it: the person makes an
  // app-specific password at appleid.apple.com and gives it here once. Discovery runs first, so a
  // refused password creates nothing and says so (`reauth_required`, the same way out as later).
  app.post<{ Body: unknown }>('/v1/connections/caldav', async (request, reply) => {
    const store = connectionStoreFor(request);
    const eventStore = storeFor(request);
    const subscriptions = subscriptionStoreFor(request);
    if (!store || !eventStore || !subscriptions) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (
      typeof body.username !== 'string' ||
      body.username.trim() === '' ||
      typeof body.password !== 'string' ||
      body.password.trim() === ''
    ) {
      return reply
        .code(400)
        .send(
          problem(
            'Invalid connection',
            400,
            '`username` and `password` are required strings',
            'validation_error',
          ),
        );
    }
    const creds = { username: body.username.trim(), password: body.password.trim() };

    let calendars: CalDavCalendar[];
    try {
      calendars = await discoverCalDavCalendars(creds, ICLOUD_CALDAV_URL);
    } catch (err) {
      if (err instanceof CalDavAuthError) {
        return reply
          .code(400)
          .send(
            problem(
              'Credentials refused',
              400,
              'iCloud refused this Apple ID and app-specific password',
              'reauth_required',
            ),
          );
      }
      return reply
        .code(502)
        .send(problem('iCloud unavailable', 502, err instanceof Error ? err.message : String(err)));
    }

    try {
      const refused = await accountRefusal(store, subscriptions, 'caldav', creds.username);
      if (refused) return reply.code(403).send(refused);
      const connection = await store.upsertConnection(
        'caldav',
        { accessToken: creds.password, refreshToken: '', expiresAt: '9999-12-31T23:59:59.000Z' },
        creds.username,
      );
      // #335: the calendars the password check just found, stored before the answer; the sync
      // after it has nothing new to discover.
      await storeCalDavCalendars(store, connection.id, calendars);
      firstSyncAfterAnswer('POST /v1/connections/caldav', async () =>
        syncOneConnection(store, connection, eventStore, await homeTzFor(request), false),
      );
      return reply.code(201).send({ data: connection });
    } catch (err) {
      if (await tokenRejected(request)) return invalidToken(reply);
      app.log.error(
        `POST /v1/connections/caldav failed (request ${request.id}): ` +
          (err instanceof Error ? err.message : String(err)),
      );
      return reply
        .code(502)
        .send(
          problem(
            'iCloud connection failed',
            502,
            err instanceof Error ? err.message : String(err),
          ),
        );
    }
  });

  app.delete<{ Params: { id: string } }>('/v1/connections/:id', async (request, reply) => {
    const store = connectionStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      // RLS-scoped, so this is also the ownership check.
      const connection = (await store.listConnections()).find((c) => c.id === request.params.id);
      if (!connection) return reply.code(404).send(problem('Not found', 404));

      // #212: disconnect used to only flip `status` — the tokens kept working at Google and the
      // mirrored calendars stayed on the board. A revoke failure (already revoked, a transient
      // Google outage) is logged and doesn't block the rest: the connection is `revoked` in
      // Kairos either way, and the tokens are cleared either way.
      const tokens = await store.getConnectionTokens(request.params.id);
      // Only a Google grant can be revoked from here; an iCloud app-specific password is revoked
      // by its owner at appleid.apple.com, and clearing it below is all Kairos can do (#158).
      if (tokens && googleOAuth && connection?.provider === 'google') {
        try {
          await revokeGoogleToken(tokens.accessToken);
        } catch (err) {
          app.log.error(
            `disconnect: Google token revoke failed for connection ${request.params.id}: ` +
              (err instanceof Error ? err.message : String(err)),
          );
        }
      }
      await store.clearConnectionTokens(request.params.id);
      // The product decision (#212, recorded on the issue): delete the mirrored calendars rather
      // than keep them read-only — "disconnected" means the board stops drawing that account.
      await store.deleteConnectionCalendars(request.params.id);
      // #299: last, so a failure above leaves the connection active. The app hides a revoked one,
      // so marking it first stranded its calendars with nothing left to disconnect.
      await store.setConnectionStatus(request.params.id, 'revoked');

      return reply.code(204).send();
    } catch (err) {
      // #234: see the matching comment on GET /v1/connections — same bare catch, same masking.
      return databaseFailure(request, reply, err, true);
    }
  });

  app.post<{ Params: { id: string } }>('/v1/connections/:id/sync', async (request, reply) => {
    const connectionStore = connectionStoreFor(request);
    const eventStore = storeFor(request);
    if (!connectionStore || !eventStore) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }

    try {
      const tokens = await connectionStore.getConnectionTokens(request.params.id);
      const connection =
        tokens === null
          ? undefined
          : (await connectionStore.listConnections()).find(
              (candidate) => candidate.id === request.params.id,
            );
      if (!connection) return reply.code(404).send(problem('Not found', 404));
      if (connection.provider === 'google' && !googleOAuth) {
        return reply.code(502).send(problem('Google is not configured', 502));
      }
      if (connection.provider === 'microsoft' && !microsoftOAuth) {
        return reply.code(502).send(problem('Microsoft is not configured', 502));
      }
      const calendarTz = await homeTzFor(request);
      const calendars = await syncOneConnection(
        connectionStore,
        connection,
        eventStore,
        calendarTz,
      );
      // #209: mirrors the automatic loop's own success/failure status write — a manual "sync
      // now" that reaches the caller as 200 must also clear whatever status an earlier failure
      // left on the row, not just tell this one caller it worked.
      await connectionStore.setConnectionStatus(request.params.id, 'active');
      return { data: { calendars } };
    } catch (err) {
      // #406: before the status write below, which a rejected token would fail as well.
      if (await tokenRejected(request)) return invalidToken(reply);
      await connectionStore.setConnectionStatus(
        request.params.id,
        isCredentialFailure(err) ? 'reauth_required' : 'error',
      );
      // #234: same masking as the bare catches above — this one already had `err` in scope but
      // was dropping it on the floor instead of naming it.
      app.log.error(
        `POST /v1/connections/${request.params.id}/sync failed (request ${request.id}): ` +
          (err instanceof Error ? err.message : String(err)),
      );
      // #257: `code` is what a client branches on; `detail` stays the underlying message, for logs.
      return reply
        .code(502)
        .send(
          problem(
            'Sync failed',
            502,
            err instanceof Error ? err.message : String(err),
            isCredentialFailure(err) ? 'reauth_required' : undefined,
          ),
        );
    }
  });

  app.post<{ Body: SolveRequest }>('/v1/schedule-jobs/validate', async (request, reply) => {
    try {
      const response = await fetch(new URL('/validate', solverUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request.body),
        signal: AbortSignal.timeout(5000),
      });
      // The solver owns feasibility. The API is a pass-through so that the rules live in exactly
      // one place (SSD §6.5) — duplicating validation here is how the two sides drift apart.
      return reply.code(response.status).send((await response.json()) as ValidateResult);
    } catch {
      return reply
        .code(502)
        .send(problem('Solver unavailable', 502, `No response from ${solverUrl}`));
    }
  });

  // #360: submit, follow and read back a solve. `POST` only queues the job; the worker
  // (`schedule-worker.ts`, started in `main.ts` with the service role) runs it, so no request
  // waits on the solver (NFR-4). In dev mode there is no service role, so the in-memory job runs
  // in this process straight after it is queued. #469: `?solve=false` saves a `draft` instead,
  // solved later in place by `POST /v1/schedule-jobs/{id}/solve`.
  app.post<{ Body: unknown; Querystring: { solve?: string } }>(
    '/v1/schedule-jobs',
    async (request, reply) => {
      const store = scheduleJobStoreFor(request);
      const subscriptions = subscriptionStoreFor(request);
      if (!store || !subscriptions) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      const spec = request.body;
      // The solver judges the request itself and says why in the job's `error`; the API checks
      // only that there is a request to store (SSD §6.5, as for `/validate` above).
      if (typeof spec !== 'object' || spec === null || Array.isArray(spec)) {
        return reply
          .code(400)
          .send(
            problem('Bad request', 400, 'Body must be a SolveRequest object', 'validation_error'),
          );
      }

      const solve = request.query.solve !== 'false';

      let job: ScheduleJob;
      try {
        const refused = await jobRefusal(store, subscriptions, spec, solve);
        if (refused) return reply.code(403).send(refused);
        job = await store.createJob(spec as Record<string, unknown>, solve);
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
      if (!solve) return reply.code(201).send({ data: toPublicJob(job) });
      runInDevMode(store);
      return reply.code(202).send({ data: toPublicJob(job) });
    },
  );

  /** A job was queued: the worker is woken (#807). Dev mode has no worker, so a job queued there
   * runs in this process at once. */
  function runInDevMode(store: ScheduleJobStore): void {
    options.onJobQueued?.();
    if (store !== devScheduleJobStore) return;
    void runQueuedScheduleJobs(devScheduleJobStore, solverUrl, (err) =>
      app.log.error(err, 'schedule job failed to reach the solver'),
    ).catch((err: unknown) => app.log.error(err, 'schedule job run failed'));
  }

  const jobBeingSolved = (reply: FastifyReply) =>
    reply
      .code(409)
      .send(problem('Conflict', 409, 'The job is being solved; wait for it to finish'));

  // #469: a job stays editable once solved. An edit replaces its request and makes it a `draft`;
  // its last solve's solutions stay readable until it is solved again. Neither while it is
  // `queued` or `running` (`0021`).
  app.patch<{ Params: { id: string }; Body: unknown }>(
    '/v1/schedule-jobs/:id',
    async (request, reply) => {
      const store = scheduleJobStoreFor(request);
      const subscriptions = subscriptionStoreFor(request);
      if (!store || !subscriptions) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
      const spec = (request.body as { spec?: unknown } | null)?.spec;
      if (typeof spec !== 'object' || spec === null || Array.isArray(spec)) {
        return reply
          .code(400)
          .send(
            problem('Bad request', 400, '`spec` must be a SolveRequest object', 'validation_error'),
          );
      }
      try {
        const refused = await jobRefusal(store, subscriptions, spec, false);
        if (refused) return reply.code(403).send(refused);
        const job = await store.editJob(request.params.id, spec as Record<string, unknown>);
        if (job === undefined) return reply.code(404).send(problem('Not found', 404));
        if (job === 'busy') return jobBeingSolved(reply);
        return { data: toPublicJob(job) };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // #469: solves the job again in place, as its next revision, so its links, responses and feed
  // stay with it. Answers like `POST /v1/schedule-jobs`.
  app.post<{ Params: { id: string } }>('/v1/schedule-jobs/:id/solve', async (request, reply) => {
    const store = scheduleJobStoreFor(request);
    const subscriptions = subscriptionStoreFor(request);
    if (!store || !subscriptions) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }
    if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
    try {
      const saved = await store.getJob(request.params.id);
      if (!saved) return reply.code(404).send(problem('Not found', 404));
      const refused = await jobRefusal(store, subscriptions, saved.spec, true, saved.id);
      if (refused) return reply.code(403).send(refused);
      const job = await store.solveJob(request.params.id);
      if (job === undefined) return reply.code(404).send(problem('Not found', 404));
      if (job === 'busy') return jobBeingSolved(reply);
      runInDevMode(store);
      return reply.code(202).send({ data: toPublicJob(job) });
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.get('/v1/schedule-jobs', async (request, reply) => {
    const store = scheduleJobStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    try {
      return { data: (await store.listJobs()).map((job) => toPublicJob(job)) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.get<{ Params: { id: string } }>('/v1/schedule-jobs/:id', async (request, reply) => {
    const store = scheduleJobStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    // Not a uuid is no such job, rather than Postgres's cast error surfacing as a 502.
    if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
    try {
      const job = await store.getJob(request.params.id);
      if (!job) return reply.code(404).send(problem('Not found', 404));
      return { data: { ...toPublicJob(job), spec: job.spec, solutions: job.solutions } };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // #456: a job's solution published as a subscribable ICS feed (D-3). Publishing again makes
  // version n+1 behind the same feed; withdrawing it stops the feed, and the next publish has a
  // new token (`0017`). Only the job's owner sees it here: RLS, and `0017`'s functions, check.
  app.post<{ Params: { id: string }; Body: unknown }>(
    '/v1/schedule-jobs/:id/publish',
    async (request, reply) => {
      const store = scheduleJobStoreFor(request);
      if (!store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
      const body = validatePublishBody(request.body);
      if (!body.ok) {
        return reply.code(400).send(problem('Bad request', 400, body.error, 'validation_error'));
      }
      try {
        const job = await store.getJob(request.params.id);
        if (!job) return reply.code(404).send(problem('Not found', 404));
        const { rank, names } = body.value;
        if (!job.solutions.some((solution) => solution.rank === rank)) {
          return reply
            .code(400)
            .send(
              problem(
                'Bad request',
                400,
                `The job has no solution ranked ${rank}`,
                'validation_error',
              ),
            );
        }
        const published = await store.publishSolution(job.id, rank, names);
        if (!published) return reply.code(404).send(problem('Not found', 404));
        return reply.code(201).send({ data: toPublicPublished(published) });
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { id: string } }>('/v1/schedule-jobs/:id/published', async (request, reply) => {
    const store = scheduleJobStoreFor(request);
    if (!store) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }
    if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
    try {
      if (!(await store.getJob(request.params.id))) {
        return reply.code(404).send(problem('Not found', 404));
      }
      return { data: (await store.listPublished(request.params.id)).map(toPublicPublished) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // #503: the caller's live feeds in one call, so a coordinator can find one again by its name.
  app.get('/v1/published-schedules', async (request, reply) => {
    const store = scheduleJobStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    try {
      return { data: (await store.listLiveFeeds()).map(toPublicPublished) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.delete<{ Params: { id: string } }>('/v1/schedule-jobs/:id/feed', async (request, reply) => {
    const store = scheduleJobStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
    try {
      if (!(await store.getJob(request.params.id))) {
        return reply.code(404).send(problem('Not found', 404));
      }
      await store.revokeFeed(request.params.id);
      return reply.code(204).send();
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // The feed itself: public, no account (SSD §9.3: subscribing is never paywalled or gated). It
  // reads through `0017`'s `published_feed` with the anon key alone, so the token is the only key.
  app.get<{ Params: { file: string }; Querystring: { version?: string } }>(
    '/v1/feeds/:file',
    async (request, reply) => {
      const token = /^(.+)\.ics$/.exec(request.params.file)?.[1];
      if (token === undefined) return reply.code(404).send(problem('Not found', 404));
      const { version } = request.query;
      if (version !== undefined && !/^[1-9]\d{0,8}$/.test(version)) {
        return reply
          .code(400)
          .send(problem('Bad request', 400, '`version` must be a whole number, at least 1'));
      }
      const store =
        supabaseUrl === undefined || supabaseAnonKey === undefined
          ? devScheduleJobStore
          : createSupabaseScheduleJobStore(supabaseUrl, supabaseAnonKey, supabaseAnonKey);
      try {
        const feed = await store.readFeed(
          token,
          version === undefined ? undefined : Number(version),
        );
        if (!feed) return reply.code(404).send(problem('Not found', 404));
        return reply
          .type('text/calendar; charset=utf-8')
          .send(scheduleToIcs(feed as PublishedScheduleIcs));
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // #360: where a job's people and rooms come from. A group is its creator's alone (0014's RLS);
  // an id that is not a group of the caller's is 404 everywhere below.
  app.get('/v1/groups', async (request, reply) => {
    const store = groupStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    try {
      return { data: await store.listGroups() };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.post<{ Body: unknown }>('/v1/groups', async (request, reply) => {
    const store = groupStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    const name = validateGroupBody(request.body);
    if (!name.ok) {
      return reply.code(400).send(problem('Bad request', 400, name.error, 'validation_error'));
    }
    try {
      return reply.code(201).send({ data: await store.createGroup(name.value) });
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  /** The caller's group, or `undefined` with the reply already sent: 404, or 502. */
  async function groupOrReply(
    store: GroupStore,
    id: string,
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    if (!UUID.test(id)) return void reply.code(404).send(problem('Not found', 404));
    try {
      const group = await store.getGroup(id);
      if (!group) return void reply.code(404).send(problem('Not found', 404));
      return group;
    } catch (err) {
      return void (await databaseFailure(request, reply, err));
    }
  }

  app.get<{ Params: { id: string } }>('/v1/groups/:id/members', async (request, reply) => {
    const store = groupStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    const group = await groupOrReply(store, request.params.id, request, reply);
    if (!group) return reply;
    try {
      return { data: await store.listMembers(group.id) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // The roster CSV (`roster-csv.ts`) is added to the group. A person whose email is already on
  // the roster, or earlier in the same file, is skipped, not doubled; a person with no email
  // cannot be matched and is always added. Nothing is written unless the file reads as a roster.
  app.post<{ Params: { id: string }; Body: unknown }>(
    '/v1/groups/:id/roster',
    async (request, reply) => {
      const store = groupStoreFor(request);
      if (!store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      const body = validateRosterBody(request.body);
      if (!body.ok) {
        return reply.code(400).send(problem('Bad request', 400, body.error, 'validation_error'));
      }
      const group = await groupOrReply(store, request.params.id, request, reply);
      if (!group) return reply;
      const parsed = parseRosterCsv(body.value);
      if (!parsed.ok) {
        return reply.code(400).send(problem('Not a roster', 400, parsed.error, 'invalid_roster'));
      }
      try {
        const known = new Set((await store.listMembers(group.id)).map((member) => member.email));
        const skipped = [...parsed.skipped];
        const fresh: NewMember[] = [];
        for (const { line, ...person } of parsed.people) {
          if (person.email !== null && known.has(person.email)) {
            skipped.push({ line, reason: 'Already on the roster' });
            continue;
          }
          if (person.email !== null) known.add(person.email);
          fresh.push(person);
        }
        skipped.sort((a, b) => a.line - b.line);
        const imported = await store.addMembers(group.id, fresh);
        return reply.code(201).send({ data: { imported, skipped } });
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { id: string } }>('/v1/groups/:id/resources', async (request, reply) => {
    const store = groupStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    const group = await groupOrReply(store, request.params.id, request, reply);
    if (!group) return reply;
    try {
      return { data: await store.listResources(group.id) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/v1/groups/:id/resources',
    async (request, reply) => {
      const store = groupStoreFor(request);
      if (!store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      const resource = validateResourceBody(request.body);
      if (!resource.ok) {
        return reply
          .code(400)
          .send(problem('Bad request', 400, resource.error, 'validation_error'));
      }
      const group = await groupOrReply(store, request.params.id, request, reply);
      if (!group) return reply;
      try {
        return reply.code(201).send({ data: await store.createResource(group.id, resource.value) });
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // #457: availability links (D-2). The job's owner makes a link and reads what came back;
  // anyone with the link answers, with no account (SSD §9.3). The grid is the one agreed on
  // #457: 30-minute slots from the job's horizon start, offered inside the daily window.
  app.post<{ Params: { id: string }; Body: unknown }>(
    '/v1/schedule-jobs/:id/availability-links',
    async (request, reply) => {
      const jobs = scheduleJobStoreFor(request);
      const store = availabilityStoreFor(request);
      if (!jobs || !store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
      const body = validateLinkBody(request.body);
      if (!body.ok) {
        return reply.code(400).send(problem('Bad request', 400, body.error, 'validation_error'));
      }
      try {
        const job = await jobs.getJob(request.params.id);
        if (!job) return reply.code(404).send(problem('Not found', 404));
        const grid = gridOf(job.spec.horizon, body.value.window);
        if (grid === undefined) {
          return reply
            .code(400)
            .send(
              problem(
                'Bad request',
                400,
                'The job’s horizon offers no slot inside this window',
                'validation_error',
              ),
            );
        }
        const now = Date.now();
        const expiresAt = Date.parse(body.value.expires_at ?? new Date(grid.endMs).toISOString());
        if (expiresAt <= now || expiresAt > now + MAX_LINK_LIFETIME_MS) {
          return reply
            .code(400)
            .send(
              problem(
                'Bad request',
                400,
                '`expires_at` (by default the horizon’s end) must be in the next 90 days',
                'validation_error',
              ),
            );
        }
        const link = await store.createLink(job.id, {
          job_name: body.value.job_name,
          window: body.value.window,
          expires_at: new Date(expiresAt).toISOString(),
        });
        if (!link) return reply.code(404).send(problem('Not found', 404));
        return reply.code(201).send({ data: toPublicLink(link) });
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { id: string } }>(
    '/v1/schedule-jobs/:id/availability-links',
    async (request, reply) => {
      const jobs = scheduleJobStoreFor(request);
      const store = availabilityStoreFor(request);
      if (!jobs || !store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
      try {
        if (!(await jobs.getJob(request.params.id))) {
          return reply.code(404).send(problem('Not found', 404));
        }
        return { data: (await store.listLinks(request.params.id)).map(toPublicLink) };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { id: string } }>(
    '/v1/schedule-jobs/:id/availability-responses',
    async (request, reply) => {
      const jobs = scheduleJobStoreFor(request);
      const store = availabilityStoreFor(request);
      if (!jobs || !store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
      try {
        if (!(await jobs.getJob(request.params.id))) {
          return reply.code(404).send(problem('Not found', 404));
        }
        return { data: await store.listResponses(request.params.id) };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  /** The live link behind `token` and its grid, or `undefined` with the reply sent: 404 unknown,
   * 410 expired, 502. Every public answer is uncached and sends no referrer. */
  async function liveLinkOrReply(token: string, request: FastifyRequest, reply: FastifyReply) {
    reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
    try {
      const link = await publicAvailabilityStore().readLink(token);
      if (!link) return void reply.code(404).send(problem('Not found', 404));
      if (Date.parse(link.expires_at) <= Date.now()) {
        return void reply.code(410).send(problem('Gone', 410, 'This link has closed'));
      }
      const grid = gridOf(link.horizon, link.window, link.slot_minutes);
      if (grid === undefined) return void reply.code(404).send(problem('Not found', 404));
      return { link, grid };
    } catch (err) {
      return void (await databaseFailure(request, reply, err));
    }
  }

  /** The body as an answer on `grid`, or `undefined` with a 400 sent. */
  function answerOrReply(body: unknown, grid: SlotGrid, reply: FastifyReply) {
    const answer = validateAnswerBody(body);
    if (!answer.ok) {
      return void reply
        .code(400)
        .send(problem('Bad request', 400, answer.error, 'validation_error'));
    }
    try {
      decodeSlotBitmap(grid, answer.value.slots);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return void reply.code(400).send(problem('Bad request', 400, detail, 'validation_error'));
    }
    try {
      // #571: the same grid and length as `slots`.
      if (answer.value.avoid !== null) decodeSlotBitmap(grid, answer.value.avoid);
    } catch (err) {
      const detail = `\`avoid\`: ${err instanceof Error ? err.message : String(err)}`;
      return void reply.code(400).send(problem('Bad request', 400, detail, 'validation_error'));
    }
    return answer.value;
  }

  app.get<{ Params: { token: string } }>('/v1/availability/:token', async (request, reply) => {
    if (rateLimited(request, reply)) return reply;
    const live = await liveLinkOrReply(request.params.token, request, reply);
    if (!live) return reply;
    const { job_name, horizon, window, slot_minutes } = live.link;
    return { data: { job_name, horizon, window, slot_minutes } };
  });

  app.post<{ Params: { token: string }; Body: unknown }>(
    '/v1/availability/:token/responses',
    async (request, reply) => {
      if (rateLimited(request, reply)) return reply;
      const live = await liveLinkOrReply(request.params.token, request, reply);
      if (!live) return reply;
      const answer = answerOrReply(request.body, live.grid, reply);
      if (!answer) return reply;
      try {
        const respondentToken = await publicAvailabilityStore().submitResponse(
          request.params.token,
          answer,
        );
        if (respondentToken === undefined) {
          return reply.code(410).send(problem('Gone', 410, 'This link has closed'));
        }
        return reply.code(201).send({ data: { respondent_token: respondentToken } });
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { token: string; respondent: string } }>(
    '/v1/availability/:token/responses/:respondent',
    async (request, reply) => {
      if (rateLimited(request, reply)) return reply;
      const live = await liveLinkOrReply(request.params.token, request, reply);
      if (!live) return reply;
      try {
        const answer = await publicAvailabilityStore().readResponse(
          request.params.token,
          request.params.respondent,
        );
        if (!answer) return reply.code(404).send(problem('Not found', 404));
        return { data: answer };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.put<{ Params: { token: string; respondent: string }; Body: unknown }>(
    '/v1/availability/:token/responses/:respondent',
    async (request, reply) => {
      if (rateLimited(request, reply)) return reply;
      const live = await liveLinkOrReply(request.params.token, request, reply);
      if (!live) return reply;
      const answer = answerOrReply(request.body, live.grid, reply);
      if (!answer) return reply;
      try {
        const changed = await publicAvailabilityStore().updateResponse(
          request.params.token,
          request.params.respondent,
          answer,
        );
        if (!changed) return reply.code(404).send(problem('Not found', 404));
        return { data: answer };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // #458: a Kairos user shares their free/busy with the job behind a link, signed in, instead of
  // answering the grid by hand (D-2). The owner then reads busy intervals only, computed here
  // from the sharer's events' times (`0019`): never a title, place or calendar.
  //
  // #716: a sharer who answered the grid on this page first hands back that answer's
  // `respondent_token`, which joins the answer to their account for §9.4's funnel (`0028`).
  app.put<{ Params: { token: string }; Body: unknown }>(
    '/v1/availability/:token/free-busy',
    async (request, reply) => {
      const store = availabilityStoreFor(request);
      if (!store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      const respondentToken = (request.body as { respondent_token?: unknown } | undefined)
        ?.respondent_token;
      if (respondentToken !== undefined && typeof respondentToken !== 'string') {
        const detail = '`respondent_token`, when given, must be a string';
        return reply.code(400).send(problem('Bad request', 400, detail, 'validation_error'));
      }
      const live = await liveLinkOrReply(request.params.token, request, reply);
      if (!live) return reply;
      try {
        const sharedAt = await store.shareFreeBusy(request.params.token);
        if (sharedAt === undefined) {
          return reply.code(410).send(problem('Gone', 410, 'This link has closed'));
        }
        // The funnel is measurement: a failure to record it never fails the share.
        if (respondentToken !== undefined) {
          await store.joinFunnelAnswer(respondentToken).catch((err: unknown) => {
            request.log.warn({ err }, 'funnel join failed (#716)');
          });
        }
        return { data: { shared_at: sharedAt } };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { token: string } }>(
    '/v1/availability/:token/free-busy',
    async (request, reply) => {
      const store = availabilityStoreFor(request);
      if (!store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      try {
        if (!(await publicAvailabilityStore().readLink(request.params.token))) {
          return reply.code(404).send(problem('Not found', 404));
        }
        return { data: { shared_at: await store.freeBusySharedAt(request.params.token) } };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // Revoking works on an expired link too: consent outlives the link that gave it.
  app.delete<{ Params: { token: string } }>(
    '/v1/availability/:token/free-busy',
    async (request, reply) => {
      const store = availabilityStoreFor(request);
      if (!store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      try {
        await store.unshareFreeBusy(request.params.token);
        return reply.code(204).send();
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { id: string } }>('/v1/schedule-jobs/:id/free-busy', async (request, reply) => {
    const jobs = scheduleJobStoreFor(request);
    const store = availabilityStoreFor(request);
    if (!jobs || !store) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }
    if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
    try {
      const job = await jobs.getJob(request.params.id);
      if (!job) return reply.code(404).send(problem('Not found', 404));
      const horizon = job.spec.horizon as { start?: unknown; end?: unknown } | undefined;
      const range = {
        rangeStart: Date.parse(String(horizon?.start)),
        rangeEnd: Date.parse(String(horizon?.end)),
      };
      if (!(range.rangeEnd > range.rangeStart)) return { data: [] };
      const sharers = await store.listFreeBusy(job.id);
      return {
        data: sharers.map(({ user_id, display_name, email, shared_at, events }) => ({
          user_id,
          display_name,
          email,
          shared_at,
          busy: sharedBusy(events, range).map(({ startMs, endMs }) => ({
            start: new Date(startMs).toISOString(),
            end: new Date(endMs).toISOString(),
          })),
        })),
      };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // #459: a coordinator emails the people on a group's roster a job's availability link or its
  // published feed, one email each (D-2, D-3; ADR-030). Every email's outcome is recorded and
  // listed back (NFR-9); an unsubscribed or bounced address is never emailed (NFR-5).
  app.post<{ Params: { id: string }; Body: unknown }>(
    '/v1/groups/:id/invitations',
    async (request, reply) => {
      const groups = groupStoreFor(request);
      const jobs = scheduleJobStoreFor(request);
      const availability = availabilityStoreFor(request);
      const invitations = invitationStoreFor(request);
      const me = userStoreFor(request);
      if (!groups || !jobs || !availability || !invitations || !me) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      const body = validateInvitationBody(request.body);
      if (!body.ok) {
        return reply.code(400).send(problem('Bad request', 400, body.error, 'validation_error'));
      }
      if (emailSender === undefined) {
        return reply
          .code(503)
          .send(problem('Email unavailable', 503, 'Email is not configured on this server'));
      }
      const group = await groupOrReply(groups, request.params.id, request, reply);
      if (!group) return reply;
      const bad = (detail: string) =>
        reply.code(400).send(problem('Bad request', 400, detail, 'validation_error'));
      try {
        const job = await jobs.getJob(body.value.job_id);
        if (!job) return reply.code(404).send(problem('Not found', 404));

        let url: string;
        let jobName: string;
        if (body.value.kind === 'availability_link') {
          const link = (await availability.listLinks(job.id)).find(
            (each) => each.id === body.value.link_id,
          );
          if (!link) return reply.code(404).send(problem('Not found', 404));
          if (Date.parse(link.expires_at) <= Date.now()) return bad('The link has closed');
          const publicUrl = toPublicLink(link).url;
          if (publicUrl === null) {
            return reply
              .code(503)
              .send(problem('Email unavailable', 503, 'Links have no web address on this server'));
          }
          url = publicUrl;
          jobName = link.job_name;
        } else {
          const live = (await jobs.listPublished(job.id)).find((each) => each.revoked_at === null);
          if (!live) return bad('The job has no live feed');
          url = `${publicOrigin(request)}${toPublicPublished(live).feed_path}`;
          jobName = live.name ?? 'Kairos schedule';
        }

        const members = await groups.listMembers(group.id);
        const wanted = body.value.member_ids;
        if (wanted !== undefined) {
          const known = new Set(members.map((member) => member.id));
          const unknown = wanted.find((id) => !known.has(id));
          if (unknown !== undefined) return bad(`No member ${unknown} on this roster`);
        }
        const seen = new Set<string>();
        const recipients: { membership_id: string; email: string }[] = [];
        for (const member of members) {
          if (wanted !== undefined && !wanted.includes(member.id)) continue;
          if (member.email === null || seen.has(member.email)) continue;
          seen.add(member.email);
          recipients.push({ membership_id: member.id, email: member.email });
        }
        if (recipients.length === 0) return bad('Nobody chosen has an email address');
        if (recipients.length > MAX_BATCH) return bad(`At most ${MAX_BATCH} people at a time`);
        const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        if ((await invitations.countSince(dayAgo)) + recipients.length > invitationDailyLimit) {
          return reply
            .code(429)
            .header('retry-after', String(60 * 60))
            .send(
              problem(
                'Too many requests',
                429,
                `At most ${invitationDailyLimit} invitation emails a day`,
              ),
            );
        }

        const queued = await invitations.queueInvitations(group.id, {
          job_id: job.id,
          kind: body.value.kind,
          url,
          recipients,
        });
        if (!queued) return reply.code(404).send(problem('Not found', 404));
        const profile = await me.getCurrentUser();
        const senderName = profile.ok
          ? (profile.value.display_name ?? profile.value.email)
          : 'Someone';
        const origin = publicOrigin(request);
        const toSend = queued.filter((each) => each.status === 'queued');
        const results = await emailSender.send(
          toSend.map((each) => ({
            to: each.email,
            ...invitationEmail({
              kind: body.value.kind,
              jobName,
              senderName,
              url,
              unsubscribeUrl: `${origin}/v1/email/unsubscribe/${each.unsubscribe_token}`,
              unsubscribePageUrl: `${linkBaseUrl ?? origin}/unsubscribe/${each.unsubscribe_token}`,
            }),
          })),
        );
        const outcome = new Map<string, { status: 'sent' | 'failed'; error: string | null }>();
        for (const [index, each] of toSend.entries()) {
          const result = results[index] ?? { ok: false, error: 'No answer from the provider' };
          if (result.ok) {
            await invitations.recordSent(each.id, result.id);
            outcome.set(each.id, { status: 'sent', error: null });
          } else {
            await invitations.recordFailed(each.id, result.error);
            outcome.set(each.id, { status: 'failed', error: result.error });
          }
        }
        return reply.code(201).send({
          data: queued.map(({ unsubscribe_token: _token, ...each }) => ({
            ...each,
            ...outcome.get(each.id),
          })),
        });
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  app.get<{ Params: { id: string } }>('/v1/groups/:id/invitations', async (request, reply) => {
    const groups = groupStoreFor(request);
    const invitations = invitationStoreFor(request);
    if (!groups || !invitations) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }
    const group = await groupOrReply(groups, request.params.id, request, reply);
    if (!group) return reply;
    try {
      return { data: await invitations.listInvitations(group.id) };
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // #460: a phone registers its Expo push token, so a feed its user subscribes to can tell it
  // about a new version. Registering a token another user had makes it the caller's.
  app.put<{ Body: unknown }>('/v1/me/push-tokens', async (request, reply) => {
    const store = notificationStoreFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    const b = (request.body ?? {}) as Record<string, unknown>;
    if (
      typeof b.token !== 'string' ||
      b.token.length === 0 ||
      b.token.length > 200 ||
      !PUSH_PLATFORMS.includes(b.platform as PushPlatform)
    ) {
      return reply
        .code(400)
        .send(
          problem(
            'Bad request',
            400,
            '`token` (up to 200 characters) and `platform` (`ios` or `android`) are required',
            'validation_error',
          ),
        );
    }
    try {
      await store.registerPushToken(b.token, b.platform as PushPlatform);
      return reply.code(204).send();
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  app.delete<{ Params: { token: string } }>('/v1/me/push-tokens/:token', async (request, reply) => {
    const store = notificationStoreFor(request);
    if (!store) {
      return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
    }
    try {
      await store.deletePushToken(request.params.token);
      return reply.code(204).send();
    } catch (err) {
      return databaseFailure(request, reply, err);
    }
  });

  // #460: who was told about each version of the job's feed, and whether it went (NFR-9).
  app.get<{ Params: { id: string } }>(
    '/v1/schedule-jobs/:id/notifications',
    async (request, reply) => {
      const jobs = scheduleJobStoreFor(request);
      const store = notificationStoreFor(request);
      if (!jobs || !store) {
        return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));
      }
      if (!UUID.test(request.params.id)) return reply.code(404).send(problem('Not found', 404));
      try {
        if (!(await jobs.getJob(request.params.id))) {
          return reply.code(404).send(problem('Not found', 404));
        }
        return { data: await store.listNotifications(request.params.id) };
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // An email's unsubscribe link, signed out: RFC 8058's one-click POST, which a mail app's own
  // Unsubscribe button sends. Never a GET, which a mail scanner follows by itself.
  app.post<{ Params: { token: string } }>(
    '/v1/email/unsubscribe/:token',
    async (request, reply) => {
      if (rateLimited(request, reply)) return reply;
      reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
      try {
        if (!(await publicInvitationStore().unsubscribe(request.params.token))) {
          return reply.code(404).send(problem('Not found', 404));
        }
        return reply.code(204).send();
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    },
  );

  // Resend's webhook: what became of each email. Its signature is over the raw body, so this
  // route reads the body as text, in a scope of its own.
  void app.register(async (scope) => {
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) =>
      done(null, body),
    );
    scope.post<{ Body: string }>('/v1/webhooks/email', async (request, reply) => {
      const store = serviceInvitationStore();
      if (emailWebhookSecret === undefined || store === undefined) {
        return reply.code(503).send(problem('Webhook unavailable', 503));
      }
      const header = (name: string) => {
        const value = request.headers[name];
        return Array.isArray(value) ? value[0] : value;
      };
      const body = typeof request.body === 'string' ? request.body : '';
      const signed = verifyWebhook(
        emailWebhookSecret,
        {
          id: header('svix-id'),
          timestamp: header('svix-timestamp'),
          signature: header('svix-signature'),
        },
        body,
      );
      if (!signed) return reply.code(401).send(problem('Unauthorized', 401, 'Bad signature'));
      let payload: { type?: string; data?: { email_id?: string; bounce?: { message?: string } } };
      try {
        payload = JSON.parse(body) as typeof payload;
      } catch {
        return reply.code(400).send(problem('Bad request', 400, 'Body must be JSON'));
      }
      const event = WEBHOOK_EVENTS[payload.type ?? ''];
      const messageId = payload.data?.email_id;
      // Every other event type is acknowledged and ignored, so the provider stops retrying it.
      if (event === undefined || typeof messageId !== 'string') return reply.code(204).send();
      try {
        await store.recordEvent(messageId, event, payload.data?.bounce?.message ?? null);
        return reply.code(204).send();
      } catch (err) {
        return databaseFailure(request, reply, err);
      }
    });
  });

  return app;
}

const INVITATION_KINDS: InvitationKind[] = ['availability_link', 'published_feed'];
const PUSH_PLATFORMS: PushPlatform[] = ['ios', 'android'];

function validateInvitationBody(body: unknown): ValidationResult<{
  job_id: string;
  kind: InvitationKind;
  link_id?: string;
  member_ids?: string[];
}> {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Body must be an object' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.job_id !== 'string' || !UUID.test(b.job_id)) {
    return { ok: false, error: '`job_id` must be a uuid' };
  }
  if (!INVITATION_KINDS.includes(b.kind as InvitationKind)) {
    return { ok: false, error: '`kind` must be `availability_link` or `published_feed`' };
  }
  const kind = b.kind as InvitationKind;
  if (kind === 'availability_link' && (typeof b.link_id !== 'string' || !UUID.test(b.link_id))) {
    return { ok: false, error: '`link_id` must be a uuid for an availability link' };
  }
  if (
    b.member_ids !== undefined &&
    !(
      Array.isArray(b.member_ids) &&
      b.member_ids.length > 0 &&
      b.member_ids.every((id) => typeof id === 'string' && UUID.test(id))
    )
  ) {
    return { ok: false, error: '`member_ids` must be a non-empty array of uuids' };
  }
  return {
    ok: true,
    value: {
      job_id: b.job_id,
      kind,
      ...(kind === 'availability_link' ? { link_id: b.link_id as string } : {}),
      ...(b.member_ids === undefined ? {} : { member_ids: b.member_ids as string[] }),
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How long a solve is expected to take at most: the solver's own budget for an optimised
 * answer (NFR-4's 60 s names the ceiling). Since #413 that is rank 1's
 * `MAX_OPTIMIZING_TOTAL_SECONDS` (20 s) plus `ALTERNATIVES` × `ALTERNATIVE_SECONDS` (2 × 10 s)
 * in `services/solver`. `progress` while running is the share of it used, never 1. */
const EXPECTED_SOLVE_MS = 40_000;

/** A version as `openapi.yaml`'s `PublishedSchedule`: the row, plus where its feed is served. */
function toPublicPublished(published: PublishedSchedule) {
  return { ...published, feed_path: `/v1/feeds/${published.ics_feed_token}.ics` };
}

/** A job as `openapi.yaml`'s `ScheduleJob`: the row, plus `progress`. The solver reports no
 * progress of its own, so it is 0 while queued, 1 once finished, and elapsed time in between. */
export function toPublicJob(
  job: ScheduleJob,
  now = Date.now(),
): ScheduleJob & { progress: number } {
  const { id, status, revision, solver_version, error, created_at, started_at, finished_at } = job;
  const progress =
    status === 'queued' || status === 'draft'
      ? 0
      : status === 'running'
        ? Math.min(0.95, (now - Date.parse(started_at ?? created_at)) / EXPECTED_SOLVE_MS)
        : 1;
  return {
    id,
    status,
    revision,
    progress,
    solver_version,
    error,
    created_at,
    started_at,
    finished_at,
  };
}
