// @vitest-environment jsdom
/**
 * The result of making a Schedule Job (#364, D-1): the run while the solver has it, then the
 * schedule — how long it runs, how it went, and its timetable.
 *
 * What the words say is `schedule-result.test.ts`; this is what the coordinator sees, and when.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Solution, SolveRequest } from '@kairos/contracts';
import ScheduleJobScreen, { POLL_MS } from '../app/(app)/schedule/job';
import { buildSolveRequest } from '../src/schedule-job';
import { nameBookOf, type PublishedSchedule, type ScheduleJobDetail } from '../src/schedule-result';
import { ScheduleRunProvider, useScheduleRun, type ScheduleRun } from '../src/schedule-run';
import { clipboardState } from './expo-clipboard';
import { navigation, resetNavigation } from './expo-router';
import { renderScreen } from './screen';

const API_URL = 'http://api.test';
const USER = { id: 'user-1', email: 'tomas@school.example' };

function fakeSupabase(): SupabaseClient {
  const session = { access_token: 'token-1', refresh_token: 'r', expires_at: 1, user: USER };
  return {
    auth: {
      onAuthStateChange(callback: (event: string, next: typeof session) => void) {
        callback('INITIAL_SESSION', session);
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      startAutoRefresh: async () => {},
      stopAutoRefresh: async () => {},
      getSession: async () => ({ data: { session }, error: null }),
    },
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async () => ({ data: false, error: null }),
  } as unknown as SupabaseClient;
}

const DRAFT = {
  timeZone: 'Europe/Zagreb',
  firstDay: '2026-09-07',
  lastDay: '2026-09-11',
  sessions: [
    { key: 's1', name: 'Maths', durationMin: 120, people: ['Ana', 'Ben'], roomKind: 'Exam hall' },
    { key: 's2', name: 'Physics', durationMin: 90, people: ['Ben', 'Cleo'] },
  ],
  rooms: [{ key: 'r1', name: 'Hall A', kind: 'Exam hall', capacity: 60 }],
  rules: [{ type: 'compactness' as const, priority: 'medium' as const }],
};

function runOf(jobId = 'job-1'): ScheduleRun {
  const built = buildSolveRequest(DRAFT);
  if (!built.ok) throw new Error('the fixture draft should build');
  return { jobId, request: built.request, names: nameBookOf(DRAFT) };
}

/** Maths Monday 09:00–11:00 in Hall A, Physics Wednesday 13:00–14:30, Zagreb time. */
function solution(rank = 1, physicsDay = '2026-09-09'): Solution {
  return {
    rank,
    score: -3210,
    assignments: [
      {
        session_id: 's1',
        start: '2026-09-07T07:00:00Z',
        end: '2026-09-07T09:00:00Z',
        resource_id: 'r1',
      },
      { session_id: 's2', start: `${physicsDay}T11:00:00Z`, end: `${physicsDay}T12:30:00Z` },
    ],
    explanation: {
      violations: [
        { constraint_type: 'compactness', subject_id: 'p2', magnitude: 3210, penalty: 9630 },
      ],
      binding_participant_id: 'p2',
      most_valuable_relaxation: 'For p2, `compactness` carries the largest penalty (9630).',
    },
  };
}

function detail(overrides: Partial<ScheduleJobDetail> = {}): ScheduleJobDetail {
  return {
    id: 'job-1',
    status: 'queued',
    progress: 0,
    solver_version: null,
    error: null,
    created_at: '2026-09-30T10:00:00Z',
    started_at: null,
    finished_at: null,
    spec: runOf().request,
    solutions: [],
    ...overrides,
  };
}

/** What `GET /v1/schedule-jobs/{id}` answers, by job id; each read takes the next, then keeps the last. */
const server = {
  reads: {} as Record<string, ScheduleJobDetail[]>,
  submitted: [] as SolveRequest[],
  /** Each job solved again in place (#469), by id. */
  solved: [] as string[],
  /** The job's versions, newest first, as `/published` answers them. */
  published: [] as PublishedSchedule[],
  /** Each publish's body. */
  publishes: [] as unknown[],
  /** The status a publish or withdrawal answers with. */
  writeStatus: 201,
};

/** Version `n` of job-1's feed, behind token `tok`. */
function version(n: number, rank: number): PublishedSchedule {
  return {
    id: `pub-${n}`,
    job_id: 'job-1',
    rank,
    version: n,
    ics_feed_token: 'tok',
    published_at: '2026-10-05T12:05:00Z',
    revoked_at: null,
    feed_path: '/v1/feeds/tok.ics',
  };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server.reads = {};
  server.submitted = [];
  server.solved = [];
  server.published = [];
  server.publishes = [];
  server.writeStatus = 201;
  clipboardState.reset();
  resetNavigation();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/published')) return Response.json({ data: server.published });
      if (url.endsWith('/publish')) {
        if (server.writeStatus !== 201) return Response.json({}, { status: server.writeStatus });
        const body = JSON.parse(init!.body as string) as { rank: number };
        server.publishes.push(body);
        const next = version((server.published[0]?.version ?? 0) + 1, body.rank);
        server.published = [next, ...server.published];
        return Response.json({ data: next }, { status: 201 });
      }
      const solve = /\/v1\/schedule-jobs\/([^/]+)\/solve$/.exec(url);
      if (solve && init?.method === 'POST') {
        server.solved.push(solve[1]!);
        return Response.json({ data: detail({ id: solve[1]!, revision: 2 }) }, { status: 202 });
      }
      if (url.endsWith('/feed') && init?.method === 'DELETE') {
        if (server.writeStatus !== 201) return new Response(null, { status: server.writeStatus });
        return new Response(null, { status: 204 });
      }
      const job = /\/v1\/schedule-jobs\/([^/]+)$/.exec(url);
      if (job) {
        const queue = server.reads[job[1]!] ?? [];
        const next = queue.length > 1 ? queue.shift()! : queue[0];
        return next === undefined
          ? Response.json({}, { status: 404 })
          : Response.json({ data: next });
      }
      if (url.endsWith('/v1/schedule-jobs') && init?.method === 'POST') {
        server.submitted.push(JSON.parse(init.body as string) as SolveRequest);
        return Response.json({ data: detail({ id: 'job-2' }) }, { status: 202 });
      }
      if (url.endsWith('/v1/connections')) return Response.json({ data: [] });
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

/** The Schedule stack holding `run`, as the form leaves it after Make the schedule. */
function Seeded({ run }: { run: ScheduleRun | null }) {
  const { run: held, setRun } = useScheduleRun();
  useEffect(() => {
    if (run !== null) setRun(run);
  }, [run, setRun]);
  return run !== null && held === null ? null : <ScheduleJobScreen />;
}

async function renderJob(run: ScheduleRun | null = runOf()) {
  renderScreen(
    <ScheduleRunProvider>
      <Seeded run={run} />
    </ScheduleRunProvider>,
    390,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    fakeSupabase(),
  );
  await act(async () => {});
}

/**
 * A civil day as the screen writes it. `Intl` follows the machine's locale, so the expected
 * reading is formatted the same way rather than written out in one language.
 */
function day(key: string, month: 'short' | 'long' = 'short'): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month,
    timeZone: 'UTC',
  }).format(new Date(`${key}T00:00:00Z`));
}

async function beat() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(POLL_MS);
  });
}

describe('the result of making a Schedule Job', () => {
  it('follows the job from queued through running to its schedule', async () => {
    server.reads['job-1'] = [
      detail(),
      detail({ status: 'running', progress: 0.55 }),
      detail({ status: 'succeeded', progress: 1, solutions: [solution()] }),
    ];
    await renderJob();

    expect(await screen.findByText('Waiting for the solver.')).toBeTruthy();
    await beat();
    expect(await screen.findByText('Working · 22 s of about 40.')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('55');
    await beat();

    expect(
      await screen.findByText(
        `Runs 3 days · ${day('2026-09-07')} – ${day('2026-09-09')} · 2 sessions in 1 room`,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    // Rank 1 alone: nothing to compare, and nothing to choose.
    expect(screen.queryByRole('tablist', { name: 'Schedule' })).toBeNull();
  });

  it('stops following once the job has ended', async () => {
    server.reads['job-1'] = [detail({ status: 'succeeded', progress: 1, solutions: [solution()] })];
    await renderJob();
    await screen.findByText(/^Runs 3 days/);
    const reads = () =>
      vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/schedule-jobs/')).length;
    const before = reads();
    await beat();
    await beat();
    expect(reads()).toBe(before);
  });

  it('says how it went in the coordinator’s words, never the solver’s keys', async () => {
    server.reads['job-1'] = [detail({ status: 'succeeded', progress: 1, solutions: [solution()] })];
    await renderJob();
    await screen.findByText(/^Runs 3 days/);

    expect(
      screen.getByLabelText(
        'Keep each person’s sessions close together, priority Medium. Ben’s run over 2 days 5 h from first to last.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        '“Keep each person’s sessions close together” costs this schedule the most, and Ben most of all. Setting it lower, or covering fewer people, gives the solver the most room.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/p2|compactness|penalty/)).toBeNull();
  });

  it('lists the timetable by day, each session with its range, room and how many sit it', async () => {
    server.reads['job-1'] = [detail({ status: 'succeeded', progress: 1, solutions: [solution()] })];
    await renderJob();
    await screen.findByText(/^Runs 3 days/);

    expect(screen.getByLabelText('Maths, 09:00–11:00, Hall A · 2 people')).toBeTruthy();
    expect(screen.getByLabelText('Physics, 13:00–14:30, 2 people')).toBeTruthy();
    // Only the days a session falls on have a head.
    expect(screen.getByText(day('2026-09-07', 'long'))).toBeTruthy();
    expect(screen.getByText(day('2026-09-09', 'long'))).toBeTruthy();
    expect(screen.queryByText(day('2026-09-08', 'long'))).toBeNull();
  });

  it('says who can’t come, on the row and under How it went (#489)', async () => {
    const draft = {
      ...DRAFT,
      sessions: [DRAFT.sessions[0]!, { ...DRAFT.sessions[1]!, optional: ['Dan', 'Eve'] }],
    };
    const built = buildSolveRequest(draft);
    if (!built.ok) throw new Error('the fixture draft should build');
    const run = { jobId: 'job-1', request: built.request, names: nameBookOf(draft) };
    const solved = solution();
    // p1 Ana, p2 Ben, p3 Cleo, p4 Dan, p5 Eve: Dan can't come to Physics.
    solved.assignments[1] = { ...solved.assignments[1]!, absent: ['p4'] };
    server.reads['job-1'] = [
      detail({ status: 'succeeded', progress: 1, spec: built.request, solutions: [solved] }),
    ];
    await renderJob(run);
    await screen.findByText(/^Runs 3 days/);

    expect(screen.getByText('Dan can’t come to Physics.')).toBeTruthy();
    expect(screen.getByLabelText('Physics, 13:00–14:30, 3 people, Dan can’t come')).toBeTruthy();
  });

  it('draws the timetable as the week, a week at a time across the job', async () => {
    server.reads['job-1'] = [
      detail({ status: 'succeeded', progress: 1, solutions: [solution(1, '2026-09-15')] }),
    ];
    await renderJob();
    await screen.findByText(/^Runs 9 days/);

    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    expect(screen.getByText(`${day('2026-09-07')} – ${day('2026-09-13')}`)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Previous week' }).getAttribute('aria-disabled'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByText(`${day('2026-09-14')} – ${day('2026-09-20')}`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next week' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('draws no arrows for a job inside one week', async () => {
    server.reads['job-1'] = [detail({ status: 'succeeded', progress: 1, solutions: [solution()] })];
    await renderJob();
    await screen.findByText(/^Runs 3 days/);

    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    expect(screen.getByText(`${day('2026-09-07')} – ${day('2026-09-13')}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Previous week' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next week' })).toBeNull();
  });

  it('compares several solutions under their ranks, before one is opened', async () => {
    server.reads['job-1'] = [
      detail({
        status: 'succeeded',
        progress: 1,
        solutions: [solution(1), solution(2, '2026-09-07')],
      }),
    ];
    await renderJob();
    await screen.findByText(/^Runs 3 days/);
    expect(screen.getByLabelText('Runs: schedule 1, 3 days; schedule 2, 1 day')).toBeTruthy();
    // Both keep Ben's sessions as far apart, so the rule reads as a tie, said once.
    expect(
      screen.getByLabelText(
        'Keep each person’s sessions close together, priority Medium, half within: 2 days 5 h in both',
      ),
    ).toBeTruthy();
    expect(screen.getByText('2 days 5 h in both')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Schedule 2' }));
    expect(
      await screen.findByText(`Runs on 1 day · ${day('2026-09-07')} · 2 sessions in 1 room`),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Use this/ })).toBeNull();
  });

  it('says an infeasible job cannot be made, with what the solver said, and leads back to it', async () => {
    server.reads['job-1'] = [
      detail({
        status: 'infeasible',
        progress: 1,
        error: 'CP-SAT proved no schedule satisfies every hard constraint.',
      }),
    ];
    await renderJob();

    expect(
      await screen.findByText(
        'No schedule keeps every Must-hold rule. Loosen opening hours, the gap or the dates, then make it again.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'The solver said: CP-SAT proved no schedule satisfies every hard constraint.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change the job' }));
    expect(navigation().back).toHaveBeenCalled();
  });

  it('solves a failed job again in place and follows it (#469)', async () => {
    server.reads['job-1'] = [
      detail({
        status: 'failed',
        progress: 0,
        error: 'The solver exceeded its time budget.',
      }),
      detail({ status: 'succeeded', revision: 2, progress: 1, solutions: [solution()] }),
    ];
    await renderJob();
    expect(await screen.findByText(/^This run didn’t finish/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Make it again' }));

    expect(await screen.findByText(/^Runs 3 days/)).toBeTruthy();
    expect(server.solved).toEqual(['job-1']);
    expect(server.submitted).toEqual([]);
  });

  it('offers a new solve’s schedule to publish, though its rank is the one published (#469)', async () => {
    // Version 1 was published from the first solve; this one finished after it.
    server.published = [version(1, 1)];
    server.reads['job-1'] = [
      detail({
        status: 'succeeded',
        revision: 2,
        progress: 1,
        finished_at: '2026-10-06T09:00:00Z',
        solutions: [solution()],
      }),
    ];
    await renderJob();

    fireEvent.click(await screen.findByRole('button', { name: 'Publish this schedule instead' }));
    expect(
      screen.getByText(
        'Everyone subscribed sees their events move to this schedule. The link stays the same.',
      ),
    ).toBeTruthy();
  });

  it('offers to make it again when the solver had no time to weigh the preferences', async () => {
    const unweighed = solution();
    unweighed.explanation = { violations: [] };
    server.reads['job-1'] = [detail({ status: 'succeeded', progress: 1, solutions: [unweighed] })];
    await renderJob();

    expect(
      await screen.findByText(
        'There wasn’t time to weigh your Try-to rules. Make it again for a schedule that does.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Make it again' })).toBeTruthy();
  });

  it('keeps following through a read that fails, saying so', async () => {
    server.reads['job-1'] = [];
    await renderJob();
    expect(
      await screen.findByText('Couldn’t reach the server. The job is safe there; trying again.'),
    ).toBeTruthy();

    server.reads['job-1'] = [detail({ status: 'succeeded', progress: 1, solutions: [solution()] })];
    await beat();
    expect(await screen.findByText(/^Runs 3 days/)).toBeTruthy();
  });

  it('says there is nothing to show when no job has been made', async () => {
    await renderJob(null);
    expect(
      screen.getByText('No job has been made yet. Make one from the Schedule job form.'),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/schedule-jobs')),
      ).toBe(false),
    );
  });
});

describe('publishing the schedule (#365)', () => {
  const succeeded = (solutions = [solution()]) =>
    detail({ status: 'succeeded', progress: 1, solutions });

  it('publishes the schedule on screen under its name, and hands out its link', async () => {
    server.reads['job-1'] = [succeeded()];
    await renderJob();
    fireEvent.click(await screen.findByRole('button', { name: 'Publish this schedule' }));

    expect(screen.getByText(/^Every session goes into one feed/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Calendar name'), { target: { value: 'Exam week' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(await screen.findByText(/^This schedule is published · version 1 · /)).toBeTruthy();
    expect(server.publishes).toEqual([
      {
        rank: 1,
        name: 'Exam week',
        sessions: { s1: 'Maths', s2: 'Physics' },
        rooms: { r1: 'Hall A' },
      },
    ]);
    expect(screen.getByText(`${API_URL}/v1/feeds/tok.ics`)).toBeTruthy();
    // Published is what subscribers have; there is nothing more to publish from this rank.
    expect(screen.queryByRole('button', { name: /^Publish (this|schedule)/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeTruthy();
    expect(clipboardState.copied).toEqual([`${API_URL}/v1/feeds/tok.ics`]);
  });

  it('publishes another rank as the next version behind the same link', async () => {
    server.reads['job-1'] = [succeeded([solution(1), solution(2, '2026-09-07')])];
    server.published = [version(1, 1)];
    await renderJob();

    expect(await screen.findByText(/^Schedule 1 is published · version 1 · /)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Publish (this|schedule)/ })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Schedule 2' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish schedule 2 instead' }));
    expect(
      screen.getByText(
        'Everyone subscribed sees their events move to schedule 2. The link stays the same.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(await screen.findByText(/^Schedule 2 is published · version 2 · /)).toBeTruthy();
    expect(screen.getByLabelText(/^Version 2 · Schedule 2, /)).toBeTruthy();
    expect(screen.getByLabelText(/^Version 1 · Schedule 1, /)).toBeTruthy();
  });

  it('withdraws the feed once confirmed, and offers to publish again', async () => {
    server.reads['job-1'] = [succeeded()];
    server.published = [version(1, 1)];
    await renderJob();

    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw the feed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));

    expect(
      await screen.findByText(
        'The feed is withdrawn. Its link no longer works; publishing again makes a new one.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(`${API_URL}/v1/feeds/tok.ics`)).toBeNull();
    expect(screen.getByRole('button', { name: 'Publish this schedule' })).toBeTruthy();
  });

  it('offers the job’s name as the calendar’s (#688)', async () => {
    server.reads['job-1'] = [succeeded()];
    await renderJob({ ...runOf(), name: 'Exam week' });
    fireEvent.click(await screen.findByRole('button', { name: 'Publish this schedule' }));

    expect(screen.getByLabelText('Calendar name')).toHaveProperty('value', 'Exam week');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await screen.findByText(/^This schedule is published · version 1 · /);
    expect(server.publishes[0]).toMatchObject({ name: 'Exam week' });
  });

  it('keeps the sheet open, with what went wrong, when a publish is refused', async () => {
    server.reads['job-1'] = [succeeded()];
    server.writeStatus = 502;
    await renderJob();

    fireEvent.click(await screen.findByRole('button', { name: 'Publish this schedule' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(await screen.findByText('Couldn’t publish. Nothing was sent; try again.')).toBeTruthy();
    expect(screen.getByLabelText('Calendar name')).toBeTruthy();
    expect(screen.queryByText(/is published/)).toBeNull();
  });

  it('offers nothing to publish while the solver had no time to weigh the preferences', async () => {
    const unweighed = solution();
    unweighed.explanation = { violations: [] };
    server.reads['job-1'] = [succeeded([unweighed])];
    await renderJob();

    expect(await screen.findByRole('button', { name: 'Make it again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Publish (this|schedule)/ })).toBeNull();
  });
});
