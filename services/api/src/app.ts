import Fastify, { type FastifyInstance } from 'fastify';
import { seedCalendars, seedEvents } from '@kairos/db';
import type { SolveRequest, ValidateResult } from '@kairos/contracts';

export interface BuildOptions {
  /** Base URL of the solver service. Requests are proxied, never re-implemented here. */
  solverUrl?: string;
  /** Supabase project URL, e.g. https://xyz.supabase.co. Health-checked only — no queries yet. */
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  logger?: boolean;
}

export const API_VERSION = '0.1.0';

function problem(title: string, status: number, detail?: string) {
  return { title, status, ...(detail === undefined ? {} : { detail }) };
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
    const response = await fetch(new URL('/rest/v1/', supabaseUrl), {
      headers: { apikey: supabaseAnonKey },
      signal: AbortSignal.timeout(1000),
    });
    // PostgREST answers 200 at its root with no table requested; anything else means the
    // project or the key is wrong.
    return response.ok ? 'ok' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export function buildApp(options: BuildOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  const solverUrl = options.solverUrl ?? process.env.KAIROS_SOLVER_URL ?? 'http://127.0.0.1:8000';
  const supabaseUrl = options.supabaseUrl ?? process.env.SUPABASE_URL;
  const supabaseAnonKey = options.supabaseAnonKey ?? process.env.SUPABASE_ANON_KEY;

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

  app.get('/v1/calendars', async () => ({ data: seedCalendars }));

  app.get<{ Querystring: { from?: string; to?: string; calendar_id?: string } }>(
    '/v1/events',
    async (request, reply) => {
      const { from, to, calendar_id: calendarId } = request.query;

      const fromMs = from === undefined ? NaN : Date.parse(from);
      const toMs = to === undefined ? NaN : Date.parse(to);
      if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
        return reply
          .code(400)
          .send(problem('Invalid range', 400, '`from` and `to` must be RFC 3339 UTC instants'));
      }
      if (toMs <= fromMs) {
        return reply.code(400).send(problem('Invalid range', 400, '`to` must be after `from`'));
      }

      const data = seedEvents.filter((event) => {
        if (calendarId !== undefined && event.calendar_id !== calendarId) return false;
        // A recurring series is always a candidate: its occurrences are expanded client-side by
        // packages/core, so the server cannot filter it on the master's own end instant.
        if (event.rrule !== null) return true;
        return Date.parse(event.start_utc) < toMs && Date.parse(event.end_utc) > fromMs;
      });

      return { data };
    },
  );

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
