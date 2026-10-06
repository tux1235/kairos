import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ajv2020Module from 'ajv/dist/2020.js';
import type { Ajv2020 as Ajv2020Instance } from 'ajv/dist/2020.js';
import type { Options } from 'ajv';
import ajvFormatsModule from 'ajv-formats';
import type { FormatsPlugin } from 'ajv-formats';
import { parse as parseYaml } from 'yaml';

// ajv and ajv-formats are CommonJS. Under NodeNext resolution TypeScript models a default
// import as `module.exports`, which is the namespace object, not the callable — so the
// constructor has to be taken off `.default`. Both packages alias `.default` back to
// themselves, so this is the one form that works under Node ESM *and* under the bundler
// interop vitest applies. Reaching for the plain default import typechecks nowhere and
// works only by accident under vitest.
type Ajv2020Constructor = new (options?: Options) => Ajv2020Instance;

const Ajv2020 = (ajv2020Module as unknown as { default: Ajv2020Constructor }).default;
const addFormats = (ajvFormatsModule as unknown as { default: FormatsPlugin }).default;
import {
  OPENAPI_PATH,
  SOLVER_CONTRACT_VERSION,
  loadFixture,
  solverSchema,
  type SolveRequest,
} from '../src/index.js';

function compileSolverSchema() {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  return ajv.compile(solverSchema);
}

describe('solver.schema.json', () => {
  it('is a compilable draft 2020-12 schema', () => {
    expect(() => compileSolverSchema()).not.toThrow();
  });

  it('carries a contract version that consumers can pin a job to', () => {
    expect(SOLVER_CONTRACT_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('accepts the exam-week fixture', () => {
    const validate = compileSolverSchema();
    // The same file is validated by the Python solver's test suite. If the two ever disagree,
    // the TS and Python sides of the seam have drifted.
    const fixture = loadFixture<SolveRequest>('solve-request.valid.json');
    expect(validate(fixture), JSON.stringify(validate.errors)).toBe(true);
  });

  it('rejects an unknown constraint type rather than ignoring it (SSD §6.5)', () => {
    const validate = compileSolverSchema();
    const fixture = loadFixture('solve-request.unknown-constraint.json');
    expect(validate(fixture)).toBe(false);
    expect(JSON.stringify(validate.errors)).toContain('hard/0/type');
  });

  it('rejects a naive local time where a UTC instant is required', () => {
    const validate = compileSolverSchema();
    const fixture = loadFixture<SolveRequest>('solve-request.valid.json');
    const naive = {
      ...fixture,
      horizon: { ...fixture.horizon, start: '2026-09-07T08:00:00' },
    };
    expect(validate(naive)).toBe(false);
  });

  it('rejects unknown top-level properties so typos cannot pass silently', () => {
    const validate = compileSolverSchema();
    const fixture = loadFixture<SolveRequest>('solve-request.valid.json');
    expect(validate({ ...fixture, objectives: 'compact' })).toBe(false);
  });

  // #361: the same cases run from Python in services/solver/tests/test_validate.py.
  describe('per-type constraint params (#361)', () => {
    const fixture = loadFixture<SolveRequest>('solve-request.valid.json');
    const withHard = (hard: unknown[]) => ({ ...fixture, hard });
    const withSoft = (soft: unknown[]) => ({ ...fixture, soft });

    it('names the missing key when opening_hours has no start', () => {
      const validate = compileSolverSchema();
      expect(validate(withHard([{ type: 'opening_hours', params: { end: '17:00' } }]))).toBe(false);
      expect(JSON.stringify(validate.errors)).toContain('start');
    });

    it('requires params on opening_hours', () => {
      const validate = compileSolverSchema();
      expect(validate(withHard([{ type: 'opening_hours' }]))).toBe(false);
    });

    it('accepts well-formed params for every type that takes them', () => {
      const validate = compileSolverSchema();
      const request = {
        ...withHard([
          { type: 'opening_hours', params: { days: ['mon', 'fri'], start: '08:00', end: '18:00' } },
          { type: 'min_gap_between_sessions', params: { min_gap_min: 15 } },
          { type: 'no_double_booking', params: {} },
        ]),
        soft: [{ type: 'max_sessions_per_day', params: { max: 2 }, weight: 1 }],
      };
      expect(validate(request), JSON.stringify(validate.errors)).toBe(true);
    });

    it.each([
      { start: '8:00', end: '17:00' },
      { start: '08:00', end: '24:00' },
      { start: '08:00', end: '17:00', days: ['monday'] },
      { start: '08:00', end: '17:00', days: [] },
      { start: '08:00', end: '17:00', tz: 'Europe/Zagreb' },
    ])('rejects malformed opening_hours params %j', (params) => {
      expect(compileSolverSchema()(withHard([{ type: 'opening_hours', params }]))).toBe(false);
    });

    it.each([{ min_gap_min: -5 }, { min_gap_min: 7.5 }, { gap: 10 }])(
      'rejects malformed min_gap_between_sessions params %j',
      (params) => {
        const validate = compileSolverSchema();
        expect(validate(withHard([{ type: 'min_gap_between_sessions', params }]))).toBe(false);
      },
    );

    it.each([{ max: -1 }, { max: '2' }, { cap: 2 }])(
      'rejects malformed max_sessions_per_day params %j',
      (params) => {
        const validate = compileSolverSchema();
        expect(validate(withSoft([{ type: 'max_sessions_per_day', params, weight: 1 }]))).toBe(
          false,
        );
      },
    );

    it('rejects any key on a type that takes no params', () => {
      const validate = compileSolverSchema();
      expect(validate(withHard([{ type: 'session_window', params: { max: 2 } }]))).toBe(false);
      expect(validate(withSoft([{ type: 'fair_load', params: { max: 2 }, weight: 1 }]))).toBe(
        false,
      );
    });
  });

  // #463: the solver side of these runs from Python in
  // services/solver/tests/test_solve_optional_participants.py.
  describe('optional attendance (#463)', () => {
    const fixture = loadFixture<SolveRequest>('solve-request.valid.json');
    const withFirstSession = (extra: Record<string, unknown>) => ({
      ...fixture,
      sessions: [{ ...fixture.sessions[0], ...extra }, ...fixture.sessions.slice(1)],
    });

    function compileDefinition(definition: string) {
      const ajv = new Ajv2020({ strict: false, allErrors: true });
      addFormats(ajv);
      return ajv.compile({ ...(solverSchema as object), $ref: `#/$defs/${definition}` });
    }

    it('accepts optional_participants on a session', () => {
      const validate = compileSolverSchema();
      const request = withFirstSession({ optional_participants: ['stu-3'] });
      expect(validate(request), JSON.stringify(validate.errors)).toBe(true);
    });

    it('rejects a repeated invitee, which is not one attendance decision', () => {
      const validate = compileSolverSchema();
      expect(validate(withFirstSession({ optional_participants: ['stu-3', 'stu-3'] }))).toBe(false);
    });

    it('accepts absent on an assignment, and rejects a repeat there too', () => {
      const validate = compileDefinition('Assignment');
      const assignment = {
        session_id: 's1',
        start: '2026-09-07T08:00:00.000Z',
        end: '2026-09-07T09:00:00.000Z',
      };
      expect(validate({ ...assignment, absent: ['stu-3'] })).toBe(true);
      expect(validate({ ...assignment, absent: ['stu-3', 'stu-3'] })).toBe(false);
    });

    it('says on the objective itself that max_attendance adds nothing of its own', () => {
      const objective = (solverSchema as { $defs: Record<string, { description?: string }> }).$defs
        .Objective;
      expect(objective?.description).toMatch(/max_attendance/);
    });
  });
});

describe('TypeScript types mirror the schema', () => {
  it('the valid fixture satisfies the SolveRequest type', () => {
    // Compile-time assertion: `pnpm typecheck` fails if types.ts and the schema disagree
    // about a required field.
    const fixture = loadFixture<SolveRequest>('solve-request.valid.json');
    const objective: SolveRequest['objective'] = fixture.objective;
    expect(['compact', 'max_attendance', 'balanced']).toContain(objective);
    expect(fixture.sessions[0]?.duration_min).toBeGreaterThan(0);
  });
});

describe('openapi.yaml', () => {
  const spec = parseYaml(readFileSync(OPENAPI_PATH, 'utf8')) as {
    openapi: string;
    paths: Record<string, Record<string, { operationId?: string }>>;
    components: { schemas: Record<string, JsonSchemaObject> };
  };

  it('parses and declares an OpenAPI 3.1 version', () => {
    expect(spec.openapi).toMatch(/^3\.1\./);
  });

  it('gives every operation a unique operationId, which client codegen depends on', () => {
    const ids = Object.values(spec.paths)
      .flatMap((methods) => Object.values(methods))
      .map((op) => op.operationId);
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('exposes the P0 surface the local dev orchestration depends on', () => {
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(['/health', '/v1/calendars', '/v1/events']),
    );
  });

  describe('ADR-008 event wire semantics (#151)', () => {
    const schemas = spec.components.schemas;

    it('documents the all-day midnight-in-tz rule on Event.all_day', () => {
      const allDay = schemas.Event?.properties?.all_day as JsonSchemaObject | undefined;
      expect(allDay?.description).toMatch(/midnight/i);
      expect(allDay?.description).toMatch(/tz/);
    });

    it.each(['Event', 'EventInput', 'EventPatch'])(
      '%s carries alerts (signed minutes) and alarm',
      (name) => {
        const props = schemas[name]?.properties as Record<string, JsonSchemaObject> | undefined;
        expect(props?.alerts).toMatchObject({
          type: 'array',
          items: { type: 'integer' },
        });
        expect(props?.alarm).toMatchObject({ type: 'boolean' });
      },
    );

    it('Event and EventInput default alerts/alarm so an event without either is well-formed', () => {
      for (const name of ['Event', 'EventInput']) {
        const props = schemas[name]?.properties as Record<string, JsonSchemaObject>;
        expect(props.alerts?.default).toEqual([]);
        expect(props.alarm?.default).toBe(false);
      }
    });

    it('defines EventOverride as a partial patch, never carrying rrule or calendar_id', () => {
      const override = schemas.EventOverride;
      expect(override?.type).toBe('object');
      const props = Object.keys(override?.properties ?? {});
      expect(props).toEqual(
        expect.arrayContaining([
          'title',
          'start_utc',
          'end_utc',
          'tz',
          'all_day',
          'location',
          'notes',
          'url',
          'busy_status',
          'alerts',
          'alarm',
        ]),
      );
      expect(props).not.toContain('rrule');
      expect(props).not.toContain('calendar_id');
      // A partial patch: nothing in EventOverride is required.
      expect(override?.required ?? []).toEqual([]);
    });
  });

  describe('ADR-010 event colour and tags (#188)', () => {
    const schemas = spec.components.schemas;
    const colourPattern = '^#[0-9a-fA-F]{6}$';

    it.each(['Event', 'EventInput', 'EventPatch'])(
      '%s carries a nullable hex colour and a tags array',
      (name) => {
        const props = schemas[name]?.properties as Record<string, JsonSchemaObject> | undefined;
        expect(props?.colour).toMatchObject({
          type: expect.arrayContaining(['string', 'null']),
          pattern: colourPattern,
        });
        expect(props?.tags).toMatchObject({
          type: 'array',
          items: { type: 'string' },
        });
      },
    );

    it('Event and EventInput default tags to an empty array', () => {
      for (const name of ['Event', 'EventInput']) {
        const props = schemas[name]?.properties as Record<string, JsonSchemaObject>;
        expect(props.tags?.default).toEqual([]);
      }
    });

    it('does not add colour or tags to EventOverride (decision 3: they belong to the series)', () => {
      const props = Object.keys(schemas.EventOverride?.properties ?? {});
      expect(props).not.toContain('colour');
      expect(props).not.toContain('tags');
    });
  });

  describe('Google connection surface (#157)', () => {
    const schemas = spec.components.schemas;

    it('exposes the connect/callback/list/disconnect/sync paths', () => {
      expect(Object.keys(spec.paths)).toEqual(
        expect.arrayContaining([
          '/v1/connections',
          '/v1/connections/google/start',
          '/v1/connections/google/callback',
          '/v1/connections/{id}',
          '/v1/connections/{id}/sync',
        ]),
      );
    });

    it('AccountConnection never carries tokens or a sync token (SSD §12.2)', () => {
      const props = Object.keys(schemas.AccountConnection?.properties ?? {});
      expect(props).toEqual(expect.arrayContaining(['id', 'provider', 'status', 'created_at']));
      expect(props).not.toContain('tokens');
      expect(props).not.toContain('sync_token');
    });

    it('does not put uid on the Event schema — ADR-009: "not user-facing"', () => {
      const props = Object.keys(schemas.Event?.properties ?? {});
      expect(props).not.toContain('uid');
    });
  });
});

interface JsonSchemaObject {
  type?: string | string[];
  description?: string;
  default?: unknown;
  required?: string[];
  properties?: Record<string, JsonSchemaObject>;
  items?: JsonSchemaObject;
}
