import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ajv2020Module from 'ajv/dist/2020.js';
import type { Ajv2020 as Ajv2020Instance } from 'ajv/dist/2020.js';
import type { Options } from 'ajv';
import ajvFormatsModule from 'ajv-formats';
import type { FormatsPlugin } from 'ajv-formats';
import { solverSchema, type Conflict, type SolveRequest } from '@kairos/contracts';
import {
  buildSolveRequest,
  jobHorizon,
  parseNames,
  placeConflicts,
  rosterOf,
  validateJob,
  PRIORITY_WEIGHT,
  type JobDraft,
  type RuleDraft,
} from '../src/schedule-job';

// ajv and ajv-formats are CommonJS; `packages/contracts/test/schema.test.ts` explains the `.default`.
type Ajv2020Constructor = new (options?: Options) => Ajv2020Instance;
const Ajv2020 = (ajv2020Module as unknown as { default: Ajv2020Constructor }).default;
const addFormats = (ajvFormatsModule as unknown as { default: FormatsPlugin }).default;

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
const acceptedBySchema = ajv.compile(solverSchema);

/** The issue's manual check: 2 sessions, 3 people, 1 room. */
function smallJob(overrides: Partial<JobDraft> = {}): JobDraft {
  return {
    timeZone: 'Europe/Zagreb',
    firstDay: '2026-09-07',
    lastDay: '2026-09-11',
    sessions: [
      {
        key: 's1',
        name: 'Maths',
        durationMin: 120,
        people: ['Ana', 'Ben'],
        roomKind: 'Exam hall',
      },
      { key: 's2', name: 'Physics', durationMin: 90, people: ['Ben', 'Cleo'] },
    ],
    rooms: [{ key: 'r1', name: 'Hall A', kind: 'Exam hall', capacity: 60 }],
    rules: [],
    ...overrides,
  };
}

function built(draft: JobDraft): SolveRequest {
  const result = buildSolveRequest(draft);
  if (!result.ok) throw new Error(`expected a request, got ${JSON.stringify(result.problems)}`);
  return result.request;
}

describe('buildSolveRequest', () => {
  it('builds the small job into a request the solver contract accepts', () => {
    const request = built(smallJob());
    expect(acceptedBySchema(request), JSON.stringify(acceptedBySchema.errors)).toBe(true);
    expect(request).toEqual({
      horizon: {
        start: '2026-09-06T22:00:00.000Z',
        end: '2026-09-11T22:00:00.000Z',
        tz: 'Europe/Zagreb',
      },
      sessions: [
        { id: 's1', duration_min: 120, participants: ['p1', 'p2'], resource_class: 'Exam hall' },
        { id: 's2', duration_min: 90, participants: ['p2', 'p3'] },
      ],
      participants: [
        { id: 'p1', busy: [] },
        { id: 'p2', busy: [] },
        { id: 'p3', busy: [] },
      ],
      resources: [{ id: 'r1', class: 'Exam hall', capacity: 60 }],
      objective: 'balanced',
    });
  });

  it('declares no constraints for a job with no rules, leaving the solver its own defaults', () => {
    const request = built(smallJob());
    expect(request).not.toHaveProperty('hard');
    expect(request).not.toHaveProperty('soft');
  });

  it('asks for the balanced objective, which is all the solver has today', () => {
    expect(built(smallJob()).objective).toBe('balanced');
  });

  it('names each person once, however their name was typed', () => {
    const draft = smallJob();
    draft.sessions[1] = { ...draft.sessions[1]!, people: ['ben', 'Cleo', ' BEN '] };
    const request = built(draft);
    expect(request.participants.map((participant) => participant.id)).toEqual(['p1', 'p2', 'p3']);
    expect(request.sessions[1]!.participants).toEqual(['p2', 'p3']);
  });

  it('sends a session with nobody in it as it is', () => {
    const draft = smallJob();
    draft.sessions[1] = { ...draft.sessions[1]!, people: [] };
    const request = built(draft);
    expect(acceptedBySchema(request)).toBe(true);
    expect(request.sessions[1]!.participants).toEqual([]);
  });

  // #489 (#463, ADR-027): people invited who need not come.
  describe('optional people', () => {
    it('sends them as optional_participants, never also as participants', () => {
      const draft = smallJob();
      draft.sessions[0] = { ...draft.sessions[0]!, people: ['Ana'], optional: ['Cleo', 'ana'] };
      const request = built(draft);
      expect(acceptedBySchema(request), JSON.stringify(acceptedBySchema.errors)).toBe(true);
      // Named in both lists, Ana is required: the optional list keeps only Cleo.
      expect(request.sessions[0]!.participants).toEqual(['p1']);
      expect(request.sessions[0]!.optional_participants).toEqual(['p2']);
      expect(request.participants.map((participant) => participant.id)).toEqual(['p1', 'p2', 'p3']);
    });

    it('sends a session with nobody required, everyone optional', () => {
      const draft = smallJob();
      draft.sessions[1] = { ...draft.sessions[1]!, people: [], optional: ['Ben', 'Cleo'] };
      const request = built(draft);
      expect(acceptedBySchema(request)).toBe(true);
      expect(request.sessions[1]!.participants).toEqual([]);
      expect(request.sessions[1]!.optional_participants).toEqual(['p2', 'p3']);
    });

    it('leaves the key out when nobody in a session is optional', () => {
      const draft = smallJob();
      draft.sessions[0] = { ...draft.sessions[0]!, optional: ['Ben'] };
      const request = built(draft);
      expect(request.sessions[0]!).not.toHaveProperty('optional_participants');
      expect(request.sessions[1]!).not.toHaveProperty('optional_participants');
    });
  });

  describe('the horizon', () => {
    it('runs from midnight of the first day to midnight after the last, in the job’s zone', () => {
      const request = built(smallJob({ timeZone: 'America/New_York' }));
      expect(request.horizon).toEqual({
        start: '2026-09-07T04:00:00.000Z',
        end: '2026-09-12T04:00:00.000Z',
        tz: 'America/New_York',
      });
    });

    it('is an hour longer across the autumn change', () => {
      // Europe/Zagreb leaves summer time at 03:00 on Sunday 25 October 2026.
      const { horizon } = built(smallJob({ firstDay: '2026-10-24', lastDay: '2026-10-26' }));
      expect(horizon.start).toBe('2026-10-23T22:00:00.000Z');
      expect(horizon.end).toBe('2026-10-26T23:00:00.000Z');
      expect(Date.parse(horizon.end) - Date.parse(horizon.start)).toBe(73 * 3_600_000);
    });

    it('is an hour shorter across the spring change', () => {
      // Europe/Zagreb enters summer time at 02:00 on Sunday 29 March 2026.
      const { horizon } = built(smallJob({ firstDay: '2026-03-28', lastDay: '2026-03-29' }));
      expect(horizon.start).toBe('2026-03-27T23:00:00.000Z');
      expect(horizon.end).toBe('2026-03-29T22:00:00.000Z');
      expect(Date.parse(horizon.end) - Date.parse(horizon.start)).toBe(47 * 3_600_000);
    });

    it('refuses a last day before the first, on When (#687)', () => {
      const draft = smallJob({ firstDay: '2026-09-11', lastDay: '2026-09-07' });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'when', field: 'dayOrder' }],
      });
      expect(jobHorizon(draft)).toBeNull();
    });

    it('takes a first and last day on the same date as one day', () => {
      const { horizon } = built(smallJob({ firstDay: '2026-09-07', lastDay: '2026-09-07' }));
      expect(Date.parse(horizon.end) - Date.parse(horizon.start)).toBe(24 * 3_600_000);
    });
  });

  describe('a session’s window', () => {
    function withWindow(start: string, end: string): JobDraft {
      const draft = smallJob({ firstDay: '2026-10-24', lastDay: '2026-10-26' });
      draft.sessions[0] = { ...draft.sessions[0]!, window: { start, end } };
      return draft;
    }

    it('is read as wall-clock time in the job’s zone, either side of a change', () => {
      const summer = built(withWindow('2026-10-24T09:00', '2026-10-24T12:00'));
      expect(summer.sessions[0]!.window).toEqual({
        start: '2026-10-24T07:00:00.000Z',
        end: '2026-10-24T10:00:00.000Z',
      });
      const winter = built(withWindow('2026-10-26T09:00', '2026-10-26T12:00'));
      expect(winter.sessions[0]!.window).toEqual({
        start: '2026-10-26T08:00:00.000Z',
        end: '2026-10-26T11:00:00.000Z',
      });
    });

    it('spans the autumn change at its real length', () => {
      const request = built(withWindow('2026-10-25T00:00', '2026-10-25T06:00'));
      const { start, end } = request.sessions[0]!.window!;
      expect(Date.parse(end) - Date.parse(start)).toBe(7 * 3_600_000);
    });

    it('is emitted even outside the horizon, for /validate to report', () => {
      const request = built(withWindow('2026-11-02T09:00', '2026-11-02T12:00'));
      expect(acceptedBySchema(request)).toBe(true);
      expect(request.sessions[0]!.window).toEqual({
        start: '2026-11-02T08:00:00.000Z',
        end: '2026-11-02T11:00:00.000Z',
      });
    });
  });

  it('leaves out a blank room kind rather than sending an empty class', () => {
    const draft = smallJob();
    draft.sessions[0] = { ...draft.sessions[0]!, roomKind: '  ' };
    expect(built(draft).sessions[0]).not.toHaveProperty('resource_class');
  });

  it('trims room kinds, so a session and its room agree on the class', () => {
    const draft = smallJob({
      rooms: [{ key: 'r1', name: 'Hall A', kind: ' Exam hall ', capacity: 60 }],
    });
    draft.sessions[0] = { ...draft.sessions[0]!, roomKind: 'Exam hall ' };
    const request = built(draft);
    expect(request.resources![0]!.class).toBe('Exam hall');
    expect(request.sessions[0]!.resource_class).toBe('Exam hall');
  });

  describe('the rules', () => {
    /** The issue's manual check: rooms open Mon–Fri 08:00–16:00, an hour between sessions. */
    const MANUAL_CHECK: RuleDraft[] = [
      {
        type: 'opening_hours',
        days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        start: '08:00',
        end: '16:00',
      },
      { type: 'min_gap_between_sessions', minutes: 60 },
    ];

    it('sends the manual check’s rules as hard constraints the contract accepts', () => {
      const request = built(smallJob({ rules: MANUAL_CHECK }));
      expect(acceptedBySchema(request), JSON.stringify(acceptedBySchema.errors)).toBe(true);
      expect(request.hard).toEqual([
        {
          type: 'opening_hours',
          params: { days: ['mon', 'tue', 'wed', 'thu', 'fri'], start: '08:00', end: '16:00' },
        },
        { type: 'min_gap_between_sessions', params: { min_gap_min: 60 } },
      ]);
      expect(request).not.toHaveProperty('soft');
    });

    it('sends sharing rooms by seats as resource_capacity, with no params', () => {
      const request = built(smallJob({ rules: [{ type: 'resource_capacity' }] }));
      expect(acceptedBySchema(request)).toBe(true);
      expect(request.hard).toEqual([{ type: 'resource_capacity' }]);
    });

    it('sends each preference as a soft constraint weighted by its priority', () => {
      const request = built(
        smallJob({
          rules: [
            { type: 'compactness', priority: 'low' },
            { type: 'max_sessions_per_day', max: 2, priority: 'high' },
            { type: 'fair_load', priority: 'medium' },
            { type: 'minimise_span', priority: 'low' },
          ],
        }),
      );
      expect(acceptedBySchema(request), JSON.stringify(acceptedBySchema.errors)).toBe(true);
      expect(request).not.toHaveProperty('hard');
      expect(request.soft).toEqual([
        { type: 'compactness', weight: PRIORITY_WEIGHT.low },
        { type: 'max_sessions_per_day', weight: PRIORITY_WEIGHT.high, params: { max: 2 } },
        { type: 'fair_load', weight: PRIORITY_WEIGHT.medium },
        { type: 'minimise_span', weight: PRIORITY_WEIGHT.low },
      ]);
    });

    it('weighs the priorities as increasing, and every one above zero', () => {
      expect(PRIORITY_WEIGHT.low).toBeGreaterThan(0);
      expect(PRIORITY_WEIGHT.medium).toBeGreaterThan(PRIORITY_WEIGHT.low);
      expect(PRIORITY_WEIGHT.high).toBeGreaterThan(PRIORITY_WEIGHT.medium);
    });

    it('sends opening days in week order, whatever order they were chosen in', () => {
      const request = built(
        smallJob({
          rules: [
            { type: 'opening_hours', days: ['fri', 'mon', 'wed'], start: '08:00', end: '16:00' },
          ],
        }),
      );
      expect(request.hard![0]).toMatchObject({ params: { days: ['mon', 'wed', 'fri'] } });
    });

    it('sends no applies_to for a rule that covers all of its kind', () => {
      const request = built(
        smallJob({ rules: [...MANUAL_CHECK, { type: 'fair_load', priority: 'low' }] }),
      );
      for (const constraint of [...request.hard!, ...request.soft!]) {
        expect(constraint).not.toHaveProperty('applies_to');
      }
    });
  });

  describe('what a rule covers (#382)', () => {
    /** The issue's manual check: a second room, Lab, and a session that needs it. */
    function withLab(rules: RuleDraft[]): JobDraft {
      const job = smallJob({ rules });
      return {
        ...job,
        sessions: [
          ...job.sessions,
          { key: 's3', name: 'Chemistry', durationMin: 60, people: ['Cleo'], roomKind: 'Lab' },
        ],
        rooms: [...job.rooms, { key: 'r2', name: 'Lab', kind: 'Lab', capacity: 20 }],
      };
    }
    const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;

    it('limits opening hours to the rooms chosen, by their keys', () => {
      const request = built(
        withLab([
          {
            type: 'opening_hours',
            days: [...WEEKDAYS],
            start: '08:00',
            end: '16:00',
            rooms: ['r1'],
          },
        ]),
      );
      expect(acceptedBySchema(request), JSON.stringify(acceptedBySchema.errors)).toBe(true);
      expect(request.hard).toEqual([
        {
          type: 'opening_hours',
          applies_to: ['r1'],
          params: { days: [...WEEKDAYS], start: '08:00', end: '16:00' },
        },
      ]);
    });

    it('sends two sets of opening hours, one per room', () => {
      const request = built(
        withLab([
          {
            type: 'opening_hours',
            days: [...WEEKDAYS],
            start: '08:00',
            end: '16:00',
            rooms: ['r1'],
          },
          { type: 'opening_hours', days: ['sat'], start: '10:00', end: '14:00', rooms: ['r2'] },
        ]),
      );
      expect(acceptedBySchema(request)).toBe(true);
      expect(request.hard!.map((it) => it.applies_to)).toEqual([['r1'], ['r2']]);
    });

    it('names people by their participant keys, however their names were typed', () => {
      const request = built(
        smallJob({
          rules: [{ type: 'compactness', priority: 'high', people: ['  cleo ', 'Ben'] }],
        }),
      );
      expect(acceptedBySchema(request)).toBe(true);
      // Ana p1, Ben p2, Cleo p3, in the order they first appear.
      expect(request.soft).toEqual([
        { type: 'compactness', weight: PRIORITY_WEIGHT.high, applies_to: ['p3', 'p2'] },
      ]);
    });

    it('limits each rule to the kind the solver reads for it', () => {
      const request = built(
        smallJob({
          rules: [
            { type: 'resource_capacity', rooms: ['r1'] },
            { type: 'max_sessions_per_day', max: 1, priority: 'low', people: ['Ana'] },
            { type: 'fair_load', priority: 'low', people: ['Ben'] },
            { type: 'minimise_span', priority: 'low', sessions: ['s2'] },
          ],
        }),
      );
      expect(acceptedBySchema(request), JSON.stringify(acceptedBySchema.errors)).toBe(true);
      expect(request.hard).toEqual([{ type: 'resource_capacity', applies_to: ['r1'] }]);
      expect(request.soft!.map((it) => it.applies_to)).toEqual([['p1'], ['p2'], ['s2']]);
    });

    it('leaves out a room, session or person no longer in the job', () => {
      const request = built(
        smallJob({
          rules: [
            { type: 'resource_capacity', rooms: ['r1', 'r9'] },
            { type: 'minimise_span', priority: 'low', sessions: ['s9', 's1'] },
            { type: 'compactness', priority: 'low', people: ['Dora', 'Ana'] },
          ],
        }),
      );
      expect(request.hard![0]!.applies_to).toEqual(['r1']);
      expect(request.soft!.map((it) => it.applies_to)).toEqual([['s1'], ['p1']]);
    });

    it('refuses a rule that covers nothing, which the solver would read as everything', () => {
      const result = buildSolveRequest(
        withLab([
          { type: 'opening_hours', days: ['mon'], start: '08:00', end: '16:00' },
          { type: 'opening_hours', days: ['sat'], start: '10:00', end: '14:00', rooms: [] },
          { type: 'resource_capacity', rooms: ['r9'] },
          { type: 'compactness', priority: 'low', people: [] },
          { type: 'minimise_span', priority: 'low', sessions: [] },
        ]),
      );
      expect(result).toEqual({
        ok: false,
        problems: [
          { step: 'rules', key: 'opening_hours.1', field: 'rooms' },
          { step: 'rules', key: 'resource_capacity', field: 'rooms' },
          { step: 'rules', key: 'compactness', field: 'people' },
          { step: 'rules', key: 'minimise_span', field: 'sessions' },
        ],
      });
    });
  });

  describe('refuses, rather than emit, what the contract would reject', () => {
    it('a job with no sessions', () => {
      expect(buildSolveRequest(smallJob({ sessions: [] }))).toEqual({
        ok: false,
        problems: [{ step: 'sessions', field: 'sessions' }],
      });
    });

    it.each([0, -30, 1.5, Number.NaN])('a session lasting %s minutes', (durationMin) => {
      const draft = smallJob();
      draft.sessions[1] = { ...draft.sessions[1]!, durationMin };
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'sessions', key: 's2', field: 'durationMin' }],
      });
    });

    it.each([0, 2.5, Number.NaN])('a room holding %s people', (capacity) => {
      const draft = smallJob({
        rooms: [{ key: 'r1', name: 'Hall A', kind: 'Exam hall', capacity }],
      });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'rooms', key: 'r1', field: 'capacity' }],
      });
    });

    it('a room with no kind', () => {
      const draft = smallJob({ rooms: [{ key: 'r1', name: 'Hall A', kind: ' ', capacity: 60 }] });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'rooms', key: 'r1', field: 'kind' }],
      });
    });

    it('a zone that is not an IANA zone', () => {
      expect(buildSolveRequest(smallJob({ timeZone: 'Mars/Olympus' }))).toEqual({
        ok: false,
        problems: [{ step: 'when', field: 'timeZone' }],
      });
    });

    it.each(['2026-02-30', '2026-13-01', 'soon', '2026-9-7', ''])('a day of "%s"', (day) => {
      expect(buildSolveRequest(smallJob({ firstDay: day, lastDay: day }))).toEqual({
        ok: false,
        problems: [
          { step: 'when', field: 'firstDay' },
          { step: 'when', field: 'lastDay' },
        ],
      });
    });

    it.each([
      ['2026-09-08T25:00', '2026-09-08T12:00'],
      ['2026-09-08T09:00', 'noon'],
      ['2026-09-31T09:00', '2026-09-31T12:00'],
    ])('a window of %s to %s', (start, end) => {
      const draft = smallJob();
      draft.sessions[0] = { ...draft.sessions[0]!, window: { start, end } };
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'sessions', key: 's1', field: 'window' }],
      });
    });

    it.each([
      ['16:00', '08:00'],
      ['08:00', '08:00'],
      ['8:00', '16:00'],
      ['08:00', '24:00'],
    ])('opening hours from %s to %s', (start, end) => {
      const draft = smallJob({
        rules: [{ type: 'opening_hours', days: ['mon'], start, end }],
      });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'rules', key: 'opening_hours.0', field: 'hours' }],
      });
    });

    it('opening hours on no day', () => {
      const draft = smallJob({
        rules: [{ type: 'opening_hours', days: [], start: '08:00', end: '16:00' }],
      });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'rules', key: 'opening_hours.0', field: 'days' }],
      });
    });

    it.each([-15, 7.5, Number.NaN])('a gap of %s minutes', (minutes) => {
      const draft = smallJob({ rules: [{ type: 'min_gap_between_sessions', minutes }] });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'rules', key: 'min_gap_between_sessions', field: 'minutes' }],
      });
    });

    it.each([-1, 1.5, Number.NaN])('at most %s sessions a day', (max) => {
      const draft = smallJob({
        rules: [{ type: 'max_sessions_per_day', max, priority: 'medium' }],
      });
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [{ step: 'rules', key: 'max_sessions_per_day', field: 'max' }],
      });
    });

    it('every problem at once, in step order', () => {
      const draft = smallJob({
        timeZone: 'Nowhere',
        rooms: [{ key: 'r1', name: 'Hall A', kind: '', capacity: 0 }],
        rules: [{ type: 'min_gap_between_sessions', minutes: -1 }],
      });
      draft.sessions[0] = { ...draft.sessions[0]!, durationMin: 0 };
      expect(buildSolveRequest(draft)).toEqual({
        ok: false,
        problems: [
          { step: 'when', field: 'timeZone' },
          { step: 'sessions', key: 's1', field: 'durationMin' },
          { step: 'rooms', key: 'r1', field: 'kind' },
          { step: 'rooms', key: 'r1', field: 'capacity' },
          { step: 'rules', key: 'min_gap_between_sessions', field: 'minutes' },
        ],
      });
    });
  });
});

describe('parseNames', () => {
  it('reads one name per line, as a spreadsheet column pastes', () => {
    expect(parseNames('Ana Kovač\nBen Horvat\r\nCleo Novak\n')).toEqual([
      'Ana Kovač',
      'Ben Horvat',
      'Cleo Novak',
    ]);
  });

  it('keeps a comma inside a name, since "Surname, Name" is a name', () => {
    expect(parseNames('Kovač, Ana\nHorvat, Ben')).toEqual(['Kovač, Ana', 'Horvat, Ben']);
  });

  it('tidies spaces and tabs and drops blank lines', () => {
    expect(parseNames('  Ana   Kovač \n\n\t\nBen\tHorvat')).toEqual(['Ana Kovač', 'Ben Horvat']);
  });

  it('keeps a repeated name once, as first typed', () => {
    expect(parseNames('Ana Kovač\nana kovač\nBen')).toEqual(['Ana Kovač', 'Ben']);
  });

  it('reads nothing from an empty paste', () => {
    expect(parseNames(' \n ')).toEqual([]);
  });
});

describe('rosterOf', () => {
  it('lists everyone once, in the order they first appear, with their session count', () => {
    expect(rosterOf(smallJob())).toEqual([
      { key: 'p1', name: 'Ana', sessions: 1 },
      { key: 'p2', name: 'Ben', sessions: 2 },
      { key: 'p3', name: 'Cleo', sessions: 1 },
    ]);
  });

  it('treats names that differ only in case or spacing as one person', () => {
    const draft = smallJob();
    draft.sessions[1] = { ...draft.sessions[1]!, people: ['BEN', 'Cleo'] };
    expect(rosterOf(draft)[1]).toEqual({ key: 'p2', name: 'Ben', sessions: 2 });
  });

  it('does not guess that different spellings are one person', () => {
    const draft = smallJob();
    draft.sessions[1] = { ...draft.sessions[1]!, people: ['Anna'] };
    expect(rosterOf(draft).map((person) => person.name)).toEqual(['Ana', 'Ben', 'Anna']);
  });

  it('counts a session someone is only invited to (#489)', () => {
    const draft = smallJob();
    draft.sessions[1] = { ...draft.sessions[1]!, optional: ['Dan', 'Ana'] };
    expect(rosterOf(draft)).toEqual([
      { key: 'p1', name: 'Ana', sessions: 2 },
      { key: 'p2', name: 'Ben', sessions: 2 },
      { key: 'p3', name: 'Cleo', sessions: 1 },
      { key: 'p4', name: 'Dan', sessions: 1 },
    ]);
  });

  it('gives the same keys the request carries', () => {
    const request = built(smallJob());
    expect(rosterOf(smallJob()).map((person) => person.key)).toEqual(
      request.participants.map((participant) => participant.id),
    );
  });
});

describe('placeConflicts', () => {
  const draft = smallJob();

  function conflict(code: Conflict['code'], subject_id?: string): Conflict {
    return subject_id === undefined
      ? { code, message: 'solver words' }
      : { code, message: 'solver words', subject_id };
  }

  it.each(['session_outside_horizon', 'session_window_too_short', 'unknown_resource'] as const)(
    'puts %s on the session it names',
    (code) => {
      expect(placeConflicts(draft, [conflict(code, 's2')])).toEqual([
        { step: 'sessions', key: 's2', code },
      ]);
    },
  );

  it('puts a fully busy participant on that person', () => {
    expect(placeConflicts(draft, [conflict('participant_fully_busy', 'p3')])).toEqual([
      { step: 'people', key: 'p3', code: 'participant_fully_busy' },
    ]);
  });

  it('puts a horizon that ends before it starts on the dates', () => {
    expect(placeConflicts(draft, [conflict('session_outside_horizon')])).toEqual([
      { step: 'when', code: 'session_outside_horizon' },
    ]);
  });

  it.each([
    conflict('schema_invalid'),
    conflict('unknown_constraint'),
    conflict('unknown_participant', 'p9'),
  ])('puts what belongs to no step on the job as a whole: $code', (c) => {
    expect(placeConflicts(draft, [c])).toEqual([{ step: 'job', code: c.code }]);
  });

  it('keeps the solver’s order', () => {
    expect(
      placeConflicts(draft, [
        conflict('participant_fully_busy', 'p1'),
        conflict('session_outside_horizon', 's1'),
      ]),
    ).toEqual([
      { step: 'people', key: 'p1', code: 'participant_fully_busy' },
      { step: 'sessions', key: 's1', code: 'session_outside_horizon' },
    ]);
  });
});

describe('validateJob', () => {
  const API_URL = 'http://api.test';
  const TOKEN = 'token-1';

  function stubApi(status: number, body?: unknown) {
    const fetchMock = vi.fn(
      async () =>
        new Response(body === undefined ? null : JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = API_URL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EXPO_PUBLIC_API_URL;
  });

  it('posts the request to the validate endpoint with the caller’s token', async () => {
    const request = built(smallJob());
    const fetchMock = stubApi(200, { feasible: true, conflicts: [] });
    expect(await validateJob(TOKEN, request)).toEqual({
      ok: true,
      result: { feasible: true, conflicts: [] },
    });
    const [url, init] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
    expect(url).toBe(`${API_URL}/v1/schedule-jobs/validate`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual(request);
  });

  it('returns the solver’s conflicts as they came', async () => {
    const conflicts = [{ code: 'session_outside_horizon', message: 'x', subject_id: 's1' }];
    stubApi(200, { feasible: false, conflicts });
    expect(await validateJob(TOKEN, built(smallJob()))).toEqual({
      ok: true,
      result: { feasible: false, conflicts },
    });
  });

  it('says the solver is unavailable when the API cannot reach it', async () => {
    stubApi(502, { title: 'Solver unavailable' });
    expect(await validateJob(TOKEN, built(smallJob()))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('says unavailable when the request never arrives', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    );
    expect(await validateJob(TOKEN, built(smallJob()))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('asks nothing when no API is configured', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    const fetchMock = stubApi(200, { feasible: true, conflicts: [] });
    expect(await validateJob(TOKEN, built(smallJob()))).toEqual({
      ok: false,
      reason: 'unconfigured',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
