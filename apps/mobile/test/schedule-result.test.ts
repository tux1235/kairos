import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoftConstraintType, Solution, SolveRequest, Violation } from '@kairos/contracts';
import { buildSolveRequest, type JobDraft } from '../src/schedule-job';
import {
  compareSolutions,
  absenceReading,
  explainSolution,
  feedUrl,
  lengthLabel,
  listLiveFeeds,
  editJob,
  listPublished,
  liveVersion,
  nameBookOf,
  publishJob,
  publishedAtLabel,
  publishedFromThisSolve,
  readJob,
  saveDraftJob,
  solveJob,
  withdrawFeed,
  spanOf,
  spanReading,
  submitJob,
  timetableOf,
  type PublishedSchedule,
  type ScheduleJob,
} from '../src/schedule-result';

/** The issue's manual check, as `schedule-job.test.ts` builds it: 2 sessions, 3 people, 1 room. */
const DRAFT: JobDraft = {
  timeZone: 'Europe/Zagreb',
  firstDay: '2026-09-07',
  lastDay: '2026-09-11',
  sessions: [
    { key: 's1', name: 'Maths', durationMin: 120, people: ['Ana', 'Ben'], roomKind: 'Exam hall' },
    { key: 's2', name: 'Physics', durationMin: 90, people: ['Ben', 'Cleo'] },
  ],
  rooms: [{ key: 'r1', name: 'Hall A', kind: 'Exam hall', capacity: 60 }],
  rules: [],
};

function request(soft: SolveRequest['soft'] = undefined): SolveRequest {
  const built = buildSolveRequest(DRAFT);
  if (!built.ok) throw new Error('the fixture draft should build');
  return { ...built.request, ...(soft && { soft }) };
}

/** Maths Monday 09:00–11:00 in Hall A, Physics Wednesday 13:00–14:30, Zagreb time. */
function solution(violations: Violation[] = [], relaxation?: string): Solution {
  return {
    rank: 1,
    score: -3210,
    assignments: [
      {
        session_id: 's2',
        start: '2026-09-09T11:00:00Z',
        end: '2026-09-09T12:30:00Z',
      },
      {
        session_id: 's1',
        start: '2026-09-07T07:00:00Z',
        end: '2026-09-07T09:00:00Z',
        resource_id: 'r1',
      },
    ],
    explanation: {
      violations,
      ...(relaxation && { most_valuable_relaxation: relaxation }),
    },
  };
}

const NAMES = nameBookOf(DRAFT);

const RULE_NAME: Record<SoftConstraintType, string> = {
  compactness: 'Keep each person’s sessions close together',
  max_sessions_per_day: 'Limit each person’s sessions a day',
  fair_load: 'Even out each person’s busiest day',
  minimise_span: 'Keep the whole schedule short',
  preferred_time_of_day: 'Keep to people’s preferred times',
};
const ruleName = (rule: SoftConstraintType) => RULE_NAME[rule];

function explain(soft: SolveRequest['soft'], violations: Violation[], relaxation?: string) {
  return explainSolution(solution(violations, relaxation), request(soft), NAMES, ruleName);
}

describe('nameBookOf', () => {
  it('names every key the request carries, people by the roster’s keys', () => {
    expect(NAMES).toEqual({
      sessions: { s1: 'Maths', s2: 'Physics' },
      rooms: { r1: 'Hall A' },
      people: { p1: 'Ana', p2: 'Ben', p3: 'Cleo' },
    });
  });

  it('names an untitled session and room the way the form lists them', () => {
    const names = nameBookOf({
      ...DRAFT,
      sessions: [{ key: 's9', name: '  ', durationMin: 30, people: [] }],
      rooms: [{ key: 'r9', name: '', kind: 'Lab', capacity: 1 }],
    });
    expect(names.sessions.s9).toBe('Untitled session');
    expect(names.rooms.r9).toBe('Untitled room');
  });
});

describe('timetableOf', () => {
  it('lists each session by name in start order, with its room and how many sit it', () => {
    expect(timetableOf(solution(), request(), NAMES)).toEqual([
      {
        id: 's1',
        name: 'Maths',
        startMs: Date.parse('2026-09-07T07:00:00Z'),
        endMs: Date.parse('2026-09-07T09:00:00Z'),
        room: 'Hall A',
        people: 2,
      },
      {
        id: 's2',
        name: 'Physics',
        startMs: Date.parse('2026-09-09T11:00:00Z'),
        endMs: Date.parse('2026-09-09T12:30:00Z'),
        people: 2,
      },
    ]);
  });
});

// #489 (#463, ADR-027): Physics with Ben required and Cleo, Dan, Eve and Finn optional.
describe('who can’t come', () => {
  const OPTIONAL: JobDraft = {
    ...DRAFT,
    sessions: [
      DRAFT.sessions[0]!,
      { ...DRAFT.sessions[1]!, people: ['Ben'], optional: ['Cleo', 'Dan', 'Eve', 'Finn'] },
    ],
  };
  const names = nameBookOf(OPTIONAL);
  const optionalRequest = (): SolveRequest => {
    const built = buildSolveRequest(OPTIONAL);
    if (!built.ok) throw new Error('the fixture draft should build');
    return built.request;
  };
  /** Physics leaving out the people keyed in `absent`; Maths, `mathsAbsent`. */
  const leaving = (absent: string[], mathsAbsent: string[] = []): Solution => {
    const it = solution();
    return {
      ...it,
      assignments: it.assignments.map((assignment) => {
        const out = assignment.session_id === 's2' ? absent : mathsAbsent;
        return out.length === 0 ? assignment : { ...assignment, absent: out };
      }),
    };
  };

  it('counts who comes, and names who can’t, on the session’s row', () => {
    // p1 Ana, p2 Ben, p3 Cleo, p4 Dan, p5 Eve, p6 Finn.
    const physics = timetableOf(leaving(['p3', 'p5']), optionalRequest(), names)[1]!;
    expect(physics).toMatchObject({ name: 'Physics', people: 3, absent: ['Cleo', 'Eve'] });
    const everyone = timetableOf(leaving([]), optionalRequest(), names)[1]!;
    expect(everyone.people).toBe(5);
    expect(everyone).not.toHaveProperty('absent');
  });

  it('says nothing when everyone invited comes', () => {
    expect(absenceReading(leaving([]), optionalRequest(), names)).toBeNull();
  });

  it('names who can’t come to the one session missing anyone', () => {
    expect(absenceReading(leaving(['p3']), optionalRequest(), names)).toBe(
      'Cleo can’t come to Physics.',
    );
    expect(absenceReading(leaving(['p3', 'p4', 'p5']), optionalRequest(), names)).toBe(
      'Cleo, Dan and Eve can’t come to Physics.',
    );
    expect(absenceReading(leaving(['p3', 'p4', 'p5', 'p6']), optionalRequest(), names)).toBe(
      '4 people can’t come to Physics.',
    );
  });

  it('says which session loses the most, when several are missing someone', () => {
    const maths: JobDraft = {
      ...OPTIONAL,
      sessions: [{ ...OPTIONAL.sessions[0]!, optional: ['Cleo'] }, OPTIONAL.sessions[1]!],
    };
    const built = buildSolveRequest(maths);
    if (!built.ok) throw new Error('the fixture draft should build');
    expect(absenceReading(leaving(['p4', 'p5'], ['p3']), built.request, nameBookOf(maths))).toBe(
      'Physics loses the most people: Dan and Eve can’t come. 2 sessions are missing someone.',
    );
  });
});

describe('spanOf and spanReading', () => {
  it('counts the days from the first session’s day to the last one’s, in the job’s zone', () => {
    const entries = timetableOf(solution(), request(), NAMES);
    const span = spanOf(entries, 'Europe/Zagreb');
    expect(span).toEqual({ days: 3, firstDay: '2026-09-07', lastDay: '2026-09-09' });
    expect(spanReading(span!, 'en-US')).toBe('Runs 3 days · Mon, Sep 7 – Wed, Sep 9');
  });

  it('reads a session that ends at midnight as the day it ran on', () => {
    const span = spanOf(
      [
        {
          id: 's1',
          name: 'Late',
          // 22:00–00:00 Zagreb time on 7 September.
          startMs: Date.parse('2026-09-07T20:00:00Z'),
          endMs: Date.parse('2026-09-07T22:00:00Z'),
          people: 1,
        },
      ],
      'Europe/Zagreb',
    );
    expect(span).toEqual({ days: 1, firstDay: '2026-09-07', lastDay: '2026-09-07' });
    expect(spanReading(span!, 'en-US')).toBe('Runs on 1 day · Mon, Sep 7');
  });

  it('has no span without sessions', () => {
    expect(spanOf([], 'Europe/Zagreb')).toBeNull();
  });
});

describe('lengthLabel', () => {
  it('says a length in minutes, hours and days, the minutes dropped once it runs to days', () => {
    expect(lengthLabel(45)).toBe('45 min');
    expect(lengthLabel(60)).toBe('1 h');
    expect(lengthLabel(200)).toBe('3 h 20 min');
    expect(lengthLabel(1440)).toBe('1 day');
    expect(lengthLabel(3070)).toBe('2 days 3 h');
  });
});

describe('explainSolution', () => {
  it('has nothing to weigh when the job asked for no preferences', () => {
    expect(explain(undefined, [], 'No soft constraint was declared to optimise.')).toEqual({
      rules: [],
      help: null,
      unweighed: false,
    });
  });

  it('says so when the solver had no time to weigh the preferences it was asked for', () => {
    const said = explain(
      [{ type: 'compactness', weight: 3 }],
      [],
      'Soft constraints were declared but not evaluated for this schedule.',
    );
    expect(said).toEqual({ rules: [], help: null, unweighed: true });
  });

  it('names who is furthest apart and what half of everyone fits within', () => {
    const said = explain(
      [{ type: 'compactness', weight: 3 }],
      [
        { constraint_type: 'compactness', subject_id: 'p2', magnitude: 3070, penalty: 9210 },
        { constraint_type: 'compactness', subject_id: 'p1', magnitude: 120, penalty: 360 },
        { constraint_type: 'compactness', subject_id: 'p3', magnitude: 90, penalty: 270 },
      ],
    );
    expect(said.rules).toEqual([
      {
        rule: 'compactness',
        name: 'Keep each person’s sessions close together',
        priority: 'medium',
        kept: false,
        outcome:
          'Ben’s are furthest apart, 2 days 3 h from first to last. Half of the 3 people with more than one fit theirs within 2 h.',
      },
    ]);
    expect(said.help).toBe(
      '“Keep each person’s sessions close together” costs this schedule the most, and Ben most of all. Setting it lower, or covering fewer people, gives the solver the most room.',
    );
  });

  it('says one person’s spread without a half of one', () => {
    const said = explain(
      [{ type: 'compactness', weight: 1 }],
      [{ constraint_type: 'compactness', subject_id: 'p2', magnitude: 200, penalty: 200 }],
    );
    expect(said.rules[0]!.outcome).toBe('Ben’s run over 3 h 20 min from first to last.');
    expect(said.help).toBe(
      '“Keep each person’s sessions close together” costs this schedule the most, and Ben most of all. Turning it off, or covering fewer people, gives the solver the most room.',
    );
  });

  it('says a closeness nobody could be held to is kept', () => {
    const said = explain(
      [{ type: 'compactness', weight: 3 }],
      [{ constraint_type: 'compactness', magnitude: 0, penalty: 0 }],
    );
    expect(said.rules[0]).toMatchObject({
      kept: true,
      outcome: 'No one has two sessions to keep together.',
    });
    expect(said.help).toBeNull();
  });

  it('counts who goes over the daily limit, and by how much the worst does', () => {
    const said = explain(
      [{ type: 'max_sessions_per_day', weight: 9, params: { max: 1 } }],
      [
        { constraint_type: 'max_sessions_per_day', subject_id: 'p2', magnitude: 2, penalty: 18 },
        { constraint_type: 'max_sessions_per_day', subject_id: 'p1', magnitude: 1, penalty: 9 },
        { constraint_type: 'max_sessions_per_day', subject_id: 'p3', magnitude: 0, penalty: 0 },
      ],
    );
    expect(said.rules[0]).toMatchObject({
      priority: 'high',
      kept: false,
      outcome: '2 people have more than 1 on a day. Ben has the most: 2 over, across the job.',
    });
  });

  it('says a daily limit everyone kept is kept, at the limit asked for', () => {
    const said = explain(
      [{ type: 'max_sessions_per_day', weight: 3, params: { max: 2 } }],
      [
        { constraint_type: 'max_sessions_per_day', subject_id: 'p1', magnitude: 0, penalty: 0 },
        { constraint_type: 'max_sessions_per_day', subject_id: 'p2', magnitude: 0, penalty: 0 },
      ],
    );
    expect(said.rules[0]).toMatchObject({
      kept: true,
      outcome: 'Kept for everyone: no one has more than 2 on a day.',
    });
  });

  it('reads the daily limit as one when the rule sets none, as the solver does', () => {
    const said = explain(
      [{ type: 'max_sessions_per_day', weight: 3 }],
      [{ constraint_type: 'max_sessions_per_day', subject_id: 'p2', magnitude: 1, penalty: 3 }],
    );
    expect(said.rules[0]!.outcome).toBe('Ben has more than 1 on a day: 1 over, across the job.');
  });

  it('names the busiest day, alone or shared', () => {
    const alone = explain(
      [{ type: 'fair_load', weight: 3 }],
      [
        { constraint_type: 'fair_load', subject_id: 'p2', magnitude: 2, penalty: 6 },
        { constraint_type: 'fair_load', subject_id: 'p1', magnitude: 1, penalty: 3 },
        { constraint_type: 'fair_load', subject_id: 'p3', magnitude: 1, penalty: 3 },
      ],
    );
    expect(alone.rules[0]!.outcome).toBe(
      'Ben alone has 2 on one day. Everyone else has at most 1.',
    );

    const shared = explain(
      [{ type: 'fair_load', weight: 3 }],
      [
        { constraint_type: 'fair_load', subject_id: 'p2', magnitude: 2, penalty: 6 },
        { constraint_type: 'fair_load', subject_id: 'p1', magnitude: 2, penalty: 6 },
        { constraint_type: 'fair_load', subject_id: 'p3', magnitude: 1, penalty: 3 },
      ],
    );
    expect(shared.rules[0]!.outcome).toBe('2 people have 2 on their busiest day. No one has more.');

    const even = explain(
      [{ type: 'fair_load', weight: 3 }],
      [
        { constraint_type: 'fair_load', subject_id: 'p2', magnitude: 1, penalty: 3 },
        { constraint_type: 'fair_load', subject_id: 'p1', magnitude: 1, penalty: 3 },
      ],
    );
    expect(even.rules[0]).toMatchObject({
      kept: true,
      outcome: 'Kept for everyone: no one has two on one day.',
    });
  });

  it('says how long the whole schedule, or the sessions it covers, runs', () => {
    const all = explain(
      [{ type: 'minimise_span', weight: 3 }],
      [{ constraint_type: 'minimise_span', magnitude: 3070, penalty: 9210 }],
    );
    expect(all.rules[0]!.outcome).toBe('The sessions run 2 days 3 h from first to last.');
    expect(all.help).toBe(
      '“Keep the whole schedule short” costs this schedule the most. Setting it lower, or covering fewer sessions, gives the solver the most room.',
    );

    const some = explain(
      [{ type: 'minimise_span', weight: 3, applies_to: ['s1'] }],
      [{ constraint_type: 'minimise_span', magnitude: 120, penalty: 360 }],
    );
    expect(some.rules[0]!.outcome).toBe('The chosen sessions run 2 h from first to last.');
  });

  it('lists the rules in the order the job asked for them, and helps with the costliest', () => {
    const said = explain(
      [
        { type: 'compactness', weight: 1 },
        { type: 'fair_load', weight: 9 },
      ],
      [
        { constraint_type: 'fair_load', subject_id: 'p1', magnitude: 2, penalty: 18 },
        { constraint_type: 'compactness', subject_id: 'p1', magnitude: 10, penalty: 10 },
      ],
    );
    expect(said.rules.map((rule) => rule.rule)).toEqual(['compactness', 'fair_load']);
    expect(said.help).toBe(
      '“Even out each person’s busiest day” costs this schedule the most, and Ana most of all. Setting it lower, or covering fewer people, gives the solver the most room.',
    );
  });

  it('never shows a key for a person the draft cannot name', () => {
    const said = explain(
      [{ type: 'compactness', weight: 3 }],
      [{ constraint_type: 'compactness', subject_id: 'p99', magnitude: 60, penalty: 180 }],
    );
    expect(said.rules[0]!.outcome).toBe('One person’s run over 1 h from first to last.');
    expect(said.help).not.toContain('p99');
  });
});

describe('compareSolutions', () => {
  /** `solution`'s sessions as rank `rank`, Physics moved to `physicsDay`. */
  function ranked(rank: number, violations: Violation[], physicsDay = '2026-09-09'): Solution {
    const base = solution(violations);
    return {
      ...base,
      rank,
      assignments: base.assignments.map((assignment) =>
        assignment.session_id === 's2'
          ? {
              ...assignment,
              start: `${physicsDay}T11:00:00Z`,
              end: `${physicsDay}T12:30:00Z`,
            }
          : assignment,
      ),
    };
  }

  function compare(soft: SolveRequest['soft'], solutions: Solution[]) {
    return compareSolutions(solutions, request(soft), NAMES, ruleName);
  }

  it('lists how long each runs, then each rule the job asked for, a figure per rank', () => {
    const rows = compare(
      [
        { type: 'max_sessions_per_day', weight: 9, params: { max: 1 } },
        { type: 'fair_load', weight: 3 },
        { type: 'compactness', weight: 1 },
      ],
      [
        ranked(1, [
          { constraint_type: 'max_sessions_per_day', subject_id: 'p1', magnitude: 1, penalty: 9 },
          { constraint_type: 'max_sessions_per_day', subject_id: 'p2', magnitude: 0, penalty: 0 },
          { constraint_type: 'fair_load', subject_id: 'p1', magnitude: 2, penalty: 6 },
          { constraint_type: 'fair_load', subject_id: 'p2', magnitude: 1, penalty: 3 },
          { constraint_type: 'compactness', subject_id: 'p1', magnitude: 3070, penalty: 1 },
          { constraint_type: 'compactness', subject_id: 'p2', magnitude: 120, penalty: 1 },
          { constraint_type: 'compactness', subject_id: 'p3', magnitude: 90, penalty: 1 },
        ]),
        ranked(
          2,
          [
            { constraint_type: 'max_sessions_per_day', subject_id: 'p1', magnitude: 1, penalty: 9 },
            {
              constraint_type: 'max_sessions_per_day',
              subject_id: 'p2',
              magnitude: 2,
              penalty: 18,
            },
            { constraint_type: 'fair_load', subject_id: 'p1', magnitude: 3, penalty: 9 },
            { constraint_type: 'fair_load', subject_id: 'p2', magnitude: 2, penalty: 6 },
            { constraint_type: 'compactness', subject_id: 'p1', magnitude: 60, penalty: 1 },
          ],
          '2026-09-07',
        ),
      ],
    );
    expect(rows).toEqual([
      {
        key: 'runs',
        name: 'Runs',
        measure: null,
        priority: null,
        figures: ['3 days', '1 day'],
        same: null,
      },
      {
        key: 'max_sessions_per_day',
        name: 'Limit each person’s sessions a day',
        measure: 'people over 1',
        priority: 'high',
        figures: ['1', '2'],
        same: null,
      },
      {
        key: 'fair_load',
        name: 'Even out each person’s busiest day',
        measure: 'most on one day',
        priority: 'medium',
        figures: ['2', '3'],
        same: null,
      },
      {
        key: 'compactness',
        name: 'Keep each person’s sessions close together',
        measure: 'half within',
        priority: 'low',
        figures: ['2 h', '1 h'],
        same: null,
      },
    ]);
  });

  it('reads a figure that is the same for every rank as one, in both or in all', () => {
    const span = (magnitude: number): Violation[] => [
      { constraint_type: 'minimise_span', magnitude, penalty: 1 },
    ];
    const soft: SolveRequest['soft'] = [{ type: 'minimise_span', weight: 3 }];

    const two = compare(soft, [ranked(1, span(3070)), ranked(2, span(3070))]);
    expect(two.map((row) => row.same)).toEqual(['3 days in both', '2 days 3 h in both']);
    expect(two[1]).toMatchObject({
      measure: 'first to last',
      figures: ['2 days 3 h', '2 days 3 h'],
    });

    const three = compare(soft, [ranked(1, span(60)), ranked(2, span(60)), ranked(3, span(90))]);
    expect(three.map((row) => row.same)).toEqual(['3 days in all three', null]);
  });

  it('has no figure for a rank the solver had no time to weigh, and so no tie', () => {
    const rows = compare(
      [{ type: 'compactness', weight: 3 }],
      [
        ranked(1, [
          { constraint_type: 'compactness', subject_id: 'p1', magnitude: 60, penalty: 1 },
        ]),
        ranked(2, []),
      ],
    );
    expect(rows[1]).toMatchObject({ figures: ['1 h', null], same: null });
  });

  it('counts who has a session at a time they asked to avoid', () => {
    const rows = compare(
      [{ type: 'preferred_time_of_day', weight: 3 }],
      [
        ranked(1, [
          { constraint_type: 'preferred_time_of_day', subject_id: 'p1', magnitude: 2, penalty: 1 },
          { constraint_type: 'preferred_time_of_day', subject_id: 'p2', magnitude: 0, penalty: 0 },
        ]),
        ranked(2, [{ constraint_type: 'preferred_time_of_day', magnitude: 0, penalty: 0 }]),
      ],
    );
    expect(rows[1]).toMatchObject({ measure: 'people at a time they avoid', figures: ['1', '0'] });
  });
});

describe('submitJob and readJob', () => {
  const API_URL = 'http://api.test';
  const JOB: ScheduleJob = {
    id: 'job-1',
    status: 'queued',
    progress: 0,
    solver_version: null,
    error: null,
    created_at: '2026-09-30T10:00:00Z',
    started_at: null,
    finished_at: null,
  };

  function stubApi(status: number, body?: unknown) {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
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

  it('queues the request and answers with the job', async () => {
    const fetchMock = stubApi(202, { data: JOB });
    const sent = request();
    expect(await submitJob('token-1', sent)).toEqual({ ok: true, job: JOB });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual(sent);
  });

  it('reads one job with its solutions', async () => {
    const detail = { ...JOB, status: 'succeeded', spec: request(), solutions: [solution()] };
    const fetchMock = stubApi(200, { data: detail });
    expect(await readJob('token-1', 'job-1')).toEqual({ ok: true, job: detail });
    expect(fetchMock.mock.calls[0]![0]).toBe(`${API_URL}/v1/schedule-jobs/job-1`);
  });

  it('answers unavailable for a refusal or no answer, and unconfigured without an API', async () => {
    stubApi(502);
    expect(await submitJob('token-1', request())).toEqual({ ok: false, reason: 'unavailable' });
    expect(await readJob('token-1', 'job-1')).toEqual({ ok: false, reason: 'unavailable' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    );
    expect(await readJob('token-1', 'job-1')).toEqual({ ok: false, reason: 'unavailable' });

    delete process.env.EXPO_PUBLIC_API_URL;
    expect(await submitJob('token-1', request())).toEqual({ ok: false, reason: 'unconfigured' });
  });
});

describe('publishing (#365)', () => {
  const API_URL = 'http://api.test';
  const VERSION: PublishedSchedule = {
    id: 'pub-2',
    job_id: 'job-1',
    rank: 2,
    version: 2,
    ics_feed_token: 'tok',
    published_at: '2026-10-05T12:05:00Z',
    revoked_at: null,
    feed_path: '/v1/feeds/tok.ics',
  };

  function stubApi(status: number, body?: unknown) {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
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

  it('publishes a rank with the sessions’ and rooms’ names, and never the people’s', async () => {
    const fetchMock = stubApi(201, { data: VERSION });
    expect(await publishJob('token-1', 'job-1', 2, '  Exam week  ', NAMES)).toEqual({
      ok: true,
      job: VERSION,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs/job-1/publish`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      rank: 2,
      name: 'Exam week',
      sessions: { s1: 'Maths', s2: 'Physics' },
      rooms: { r1: 'Hall A' },
    });
  });

  it('leaves a blank name out, so the feed reads the server’s own', async () => {
    const fetchMock = stubApi(201, { data: VERSION });
    await publishJob('token-1', 'job-1', 1, '   ', NAMES);
    expect(JSON.parse(fetchMock.mock.calls[0]![1]?.body as string)).not.toHaveProperty('name');
  });

  it('lists every version, newest first as the API sends them', async () => {
    const first = { ...VERSION, id: 'pub-1', rank: 1, version: 1 };
    const fetchMock = stubApi(200, { data: [VERSION, first] });
    expect(await listPublished('token-1', 'job-1')).toEqual({ ok: true, job: [VERSION, first] });
    expect(fetchMock.mock.calls[0]![0]).toBe(`${API_URL}/v1/schedule-jobs/job-1/published`);
  });

  it('lists every live feed, across jobs, with its name (#542)', async () => {
    const named = { ...VERSION, id: 'pub-9', job_id: 'job-2', name: 'Exam week' };
    const fetchMock = stubApi(200, { data: [named, VERSION] });
    expect(await listLiveFeeds('token-1')).toEqual({ ok: true, job: [named, VERSION] });
    expect(fetchMock.mock.calls[0]![0]).toBe(`${API_URL}/v1/published-schedules`);
  });

  it('withdraws the feed on a 204 with no body', async () => {
    const fetchMock = stubApi(204);
    expect(await withdrawFeed('token-1', 'job-1')).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs/job-1/feed`);
    expect(init?.method).toBe('DELETE');
  });

  it('answers unavailable for a refusal, and unconfigured without an API', async () => {
    stubApi(502);
    expect(await publishJob('token-1', 'job-1', 1, '', NAMES)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(await withdrawFeed('token-1', 'job-1')).toEqual({ ok: false, reason: 'unavailable' });
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(await withdrawFeed('token-1', 'job-1')).toEqual({ ok: false, reason: 'unconfigured' });
    expect(await listPublished('token-1', 'job-1')).toEqual({ ok: false, reason: 'unconfigured' });
    expect(await listLiveFeeds('token-1')).toEqual({ ok: false, reason: 'unconfigured' });
  });

  it('builds the feed’s https address on the API’s base', () => {
    expect(feedUrl(VERSION)).toBe(`${API_URL}/v1/feeds/tok.ics`);
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example/';
    expect(feedUrl(VERSION)).toBe('https://api.example/v1/feeds/tok.ics');
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(feedUrl(VERSION)).toBeNull();
  });

  it('reads the newest version as live until the feed is withdrawn', () => {
    const first = { ...VERSION, id: 'pub-1', rank: 1, version: 1 };
    expect(liveVersion([])).toBeNull();
    expect(liveVersion([VERSION, first])).toBe(VERSION);
    const withdrawn = '2026-10-05T13:00:00Z';
    expect(
      liveVersion([
        { ...VERSION, revoked_at: withdrawn },
        { ...first, revoked_at: withdrawn },
      ]),
    ).toBeNull();
  });

  it('says when a version was published on a 24-hour clock', () => {
    expect(publishedAtLabel('2026-10-05T12:05:00Z', 'en-GB')).toMatch(/Mon.*5 Oct.*\d{2}:05/);
  });
});

describe('a job saved, edited and solved again in place (#469)', () => {
  const API_URL = 'http://api.test';
  const DRAFT_JOB: ScheduleJob = {
    id: 'job-1',
    status: 'draft',
    revision: 1,
    progress: 0,
    solver_version: null,
    error: null,
    created_at: '2026-10-09T10:00:00Z',
    started_at: null,
    finished_at: null,
  };

  function stubApi(status: number, body?: unknown) {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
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

  it('saves a draft without solving it', async () => {
    const fetchMock = stubApi(201, { data: DRAFT_JOB });
    const sent = request();
    expect(await saveDraftJob('token-1', sent)).toEqual({ ok: true, job: DRAFT_JOB });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs?solve=false`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual(sent);
  });

  it('replaces the request whole', async () => {
    const fetchMock = stubApi(200, { data: DRAFT_JOB });
    const sent = request();
    expect(await editJob('token-1', 'job-1', sent)).toEqual({ ok: true, job: DRAFT_JOB });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs/job-1`);
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toEqual({ spec: sent });
  });

  it('solves the same job again', async () => {
    const queued = { ...DRAFT_JOB, status: 'queued', revision: 2 };
    const fetchMock = stubApi(202, { data: queued });
    expect(await solveJob('token-1', 'job-1')).toEqual({ ok: true, job: queued });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs/job-1/solve`);
    expect(init?.method).toBe('POST');
  });

  it('says the solver has it, apart from other refusals', async () => {
    stubApi(409);
    expect(await solveJob('token-1', 'job-1')).toEqual({ ok: false, reason: 'solving' });
    expect(await editJob('token-1', 'job-1', request())).toEqual({ ok: false, reason: 'solving' });
    stubApi(502);
    expect(await solveJob('token-1', 'job-1')).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('publishedFromThisSolve (#469)', () => {
  const version = { published_at: '2026-10-09T12:00:00Z' } as PublishedSchedule;

  it('is a version published after the solve finished', () => {
    expect(publishedFromThisSolve(version, { finished_at: '2026-10-09T11:00:00Z' })).toBe(true);
  });

  it('is not one published from an earlier solve', () => {
    expect(publishedFromThisSolve(version, { finished_at: '2026-10-09T13:00:00Z' })).toBe(false);
  });
});
