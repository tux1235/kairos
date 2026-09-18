import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import {
  createInMemoryEventStore,
  createSupabaseEventStore,
  createInMemoryUserStore,
  createSupabaseUserStore,
  seedCalendars,
  seedEvents,
  seedUser,
  type EventInput,
  type EventPatch,
  type EventStore,
  type UserStore,
} from '@kairos/db';
import { calendarToIcs, icsToEvents, type SkippedVevent } from '@kairos/integrations';
import type { SolveRequest, ValidateResult } from '@kairos/contracts';

export interface BuildOptions {
  /** Base URL of the solver service. Requests are proxied, never re-implemented here. */
  solverUrl?: string;
  /** Supabase project URL, e.g. https://xyz.supabase.co. Backs the calendar/event data layer;
   * unset means fall back to the in-memory dev store (see `buildApp`). */
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  logger?: boolean;
}

export const API_VERSION = '0.1.0';

/** Only where one status covers more than one cause a client must handle differently — see the
 * `code` property's description in `openapi.yaml` (Dev A's #17 review finding 3). */
type ProblemCode = 'validation_error' | 'invalid_calendar' | 'invalid_range';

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

// EventStore only exposes range-bounded queries (services/integrations has no "all events"
// method) — this stands in for "every event a calendar could plausibly hold". A recurring
// event's own end_utc doesn't bound it anyway (overlapsRange treats rrule !== null as
// always-in-range); this bound only matters for non-recurring events, and no calendar app needs
// one before 1900 or after 2200. PROJECT.md's debt register carries the note.
const ICS_EXPORT_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

export function buildApp(options: BuildOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  const solverUrl = options.solverUrl ?? process.env.KAIROS_SOLVER_URL ?? 'http://127.0.0.1:8000';
  const supabaseUrl = options.supabaseUrl ?? process.env.SUPABASE_URL;
  const supabaseAnonKey = options.supabaseAnonKey ?? process.env.SUPABASE_ANON_KEY;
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
    } catch {
      return reply.code(502).send(problem('Database unavailable', 502));
    }
  });

  app.get('/v1/calendars', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      return { data: await store.listCalendars() };
    } catch {
      return reply.code(502).send(problem('Database unavailable', 502));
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
      return reply.type('text/calendar; charset=utf-8').send(calendarToIcs(calendar.name, events));
    } catch {
      return reply.code(502).send(problem('Database unavailable', 502));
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

        const { events, skipped } = icsToEvents(body.value, calendar.id, defaultTz);
        const imported = [];
        const failed: SkippedVevent[] = [...skipped];
        for (const input of events) {
          const result = await store.createEvent(input);
          if (result.ok) imported.push(result.value);
          else failed.push({ uid: null, reason: `Could not create: ${result.error}` });
        }

        return { data: { imported, skipped: failed } };
      } catch {
        return reply.code(502).send(problem('Database unavailable', 502));
      }
    },
  );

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
        return { data };
      } catch {
        return reply.code(502).send(problem('Database unavailable', 502));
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
      return reply.code(201).send({ data: result.value });
    } catch {
      return reply.code(502).send(problem('Database unavailable', 502));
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
      return { data: result.value };
    } catch {
      return reply.code(502).send(problem('Database unavailable', 502));
    }
  });

  app.delete<{ Params: { id: string } }>('/v1/events/:id', async (request, reply) => {
    const store = storeFor(request);
    if (!store) return reply.code(401).send(problem('Unauthorized', 401, 'Missing bearer token'));

    try {
      const result = await store.deleteEvent(request.params.id);
      if (!result.ok) return reply.code(404).send(problem('Not found', 404));
      return reply.code(204).send();
    } catch {
      return reply.code(502).send(problem('Database unavailable', 502));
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

  return app;
}
