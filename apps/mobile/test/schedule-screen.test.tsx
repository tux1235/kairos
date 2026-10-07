// @vitest-environment jsdom
/**
 * The Schedule tab (#362, D-1): a job described in five steps (#538) and checked through
 * `POST /v1/schedule-jobs/validate`, each conflict drawn on the row it concerns.
 *
 * What the request holds is `schedule-job.test.ts`; this is what the coordinator sees.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SolveRequest, ValidateResult } from '@kairos/contracts';
import ScheduleScreen from '../app/(app)/schedule/index';
import { ScheduleRunProvider, useScheduleRun, type ScheduleRun } from '../src/schedule-run';
import { navigation, resetNavigation } from './expo-router';
import { renderScreen } from './screen';

const API_URL = 'http://api.test';
const USER = { id: 'user-1', email: 'tomas@school.example' };

function fakeSupabase(signedIn: boolean): SupabaseClient {
  const session = signedIn
    ? { access_token: 'token-1', refresh_token: 'r', expires_at: 1, user: USER }
    : null;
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

/**
 * `services/api`: sign-in's reads, the validate endpoint answering `server.answer`, and the
 * submit endpoint answering `server.submitStatus` (#364).
 */
const server = {
  status: 200,
  answer: { feasible: true, conflicts: [] } as ValidateResult,
  sent: [] as SolveRequest[],
  submitStatus: 202,
  submitted: [] as SolveRequest[],
};

/** What the Schedule stack holds for the result screen, read back by the test. */
let heldRun: ScheduleRun | null = null;

let setHeldRun: (run: ScheduleRun) => void = () => {};

function RunProbe() {
  const state = useScheduleRun();
  heldRun = state.run;
  setHeldRun = state.setRun;
  return null;
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server.status = 200;
  server.answer = { feasible: true, conflicts: [] };
  server.sent = [];
  server.submitStatus = 202;
  server.submitted = [];
  heldRun = null;
  resetNavigation();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/schedule-jobs/validate')) {
        server.sent.push(JSON.parse(init?.body as string) as SolveRequest);
        return Response.json(server.answer, { status: server.status });
      }
      if (url.endsWith('/v1/schedule-jobs') && init?.method === 'POST') {
        server.submitted.push(JSON.parse(init.body as string) as SolveRequest);
        return Response.json(
          { data: { id: 'job-1', status: 'queued', progress: 0 } },
          { status: server.submitStatus },
        );
      }
      // The accounts the shell reads for every screen since #250.
      if (url.endsWith('/v1/connections')) return Response.json({ data: [] });
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

async function renderSchedule(signedIn = true) {
  renderScreen(
    <ScheduleRunProvider>
      <ScheduleScreen />
      <RunProbe />
    </ScheduleRunProvider>,
    390,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    fakeSupabase(signedIn),
  );
  await act(async () => {});
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** Opens a step from the step rule: its tab is `Sessions, step 2 of 5`. */
function goTo(step: string) {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${step}, step`) }));
}

function addSession(name: string, minutes: string, people: string, roomKind = '') {
  goTo('Sessions');
  fireEvent.click(screen.getByRole('button', { name: 'Add a session' }));
  type('Name', name);
  type('Minutes', minutes);
  type('Room kind', roomKind);
  type('People, one name per line', people);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

function addRoom(name: string, kind: string, seats: string) {
  goTo('Rooms');
  fireEvent.click(screen.getByRole('button', { name: 'Add a room' }));
  type('Name', name);
  type('Kind', kind);
  type('Seats', seats);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

/** The issue's manual check: 2 sessions, 3 people, 1 room. */
function buildSmallJob() {
  addSession('Maths', '120', 'Ana\nBen', 'Exam hall');
  addSession('Physics', '90', 'Ben\nCleo');
  addRoom('Hall A', 'Exam hall', '60');
}

/** Check is on the last step, so finding it goes there. */
function checkButton() {
  goTo('Check');
  return screen.getByRole('button', { name: /Check the job|Checking/ });
}

describe('the Schedule tab', () => {
  it('opens on When, shows one step at a time, and walks them with Next and Back', async () => {
    await renderSchedule();
    expect(screen.getByText('Time zone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a session' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(
      screen.getByRole('tab', { name: 'When, step 1 of 5' }).getAttribute('aria-selected'),
    ).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Next: Sessions' }));
    expect(screen.getByRole('button', { name: 'Add a session' })).toBeTruthy();
    expect(screen.queryByText('Time zone')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next: Rooms' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next: Rules' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next: Check' }));
    expect(screen.getByRole('button', { name: 'Check the job' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('switch', { name: 'Rooms open only at set hours' })).toBeTruthy();
  });

  it('recaps the job on Check, each row opening its step', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Check');
    expect(screen.getByRole('button', { name: 'Sessions, 2 sessions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rules, All off' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Rooms, 1 room' }));
    expect(screen.getByRole('button', { name: 'Add a room' })).toBeTruthy();
  });

  it('holds Check until there is a session to check', async () => {
    await renderSchedule();
    expect(checkButton().getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Add a session to check the job.')).toBeTruthy();
  });

  it('lists each session and room with what it holds', async () => {
    await renderSchedule();
    buildSmallJob();
    expect(screen.getByRole('button', { name: 'Hall A, Exam hall · 60 seats' })).toBeTruthy();
    goTo('Sessions');
    expect(
      screen.getByRole('button', { name: 'Maths, 120 min · 2 people · Exam hall' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Physics, 90 min · 2 people' })).toBeTruthy();
  });

  it('reads the pasted lists into one roster, each person once with their sessions', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Check');
    expect(screen.getByText('3 people across 2 sessions')).toBeTruthy();
    expect(screen.getByLabelText('Ben, 2 sessions')).toBeTruthy();
    expect(screen.getByLabelText('Cleo, 1 session')).toBeTruthy();
  });

  it('checks a job that fits and says it is feasible', async () => {
    await renderSchedule();
    buildSmallJob();
    fireEvent.click(checkButton());

    expect(await screen.findByText(/^Feasible/)).toBeTruthy();
    expect(server.sent).toHaveLength(1);
    const [request] = server.sent;
    expect(request!.sessions.map((session) => session.participants)).toEqual([
      ['p1', 'p2'],
      ['p2', 'p3'],
    ]);
    expect(request!.resources).toEqual([{ id: 'r3', class: 'Exam hall', capacity: 60 }]);
    expect(request!.horizon.tz).toBe('Europe/Zagreb');
  });

  it('offers to make a feasible job, queues it, and opens its result with the draft’s names', async () => {
    await renderSchedule();
    buildSmallJob();
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    expect(screen.queryByRole('button', { name: 'Check the job' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));

    await waitFor(() => expect(navigation().push).toHaveBeenCalledWith('/schedule/job'));
    expect(server.submitted).toEqual(server.sent);
    expect(heldRun).toEqual({
      jobId: 'job-1',
      request: server.sent[0],
      names: {
        sessions: { s1: 'Maths', s2: 'Physics' },
        rooms: { r3: 'Hall A' },
        people: { p1: 'Ana', p2: 'Ben', p3: 'Cleo' },
      },
    });
  });

  it('says when the job could not be sent, keeping it ready to make again', async () => {
    await renderSchedule();
    buildSmallJob();
    server.submitStatus = 502;
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));

    expect(
      await screen.findByText('Couldn’t send the job. Nothing was lost; make it again.'),
    ).toBeTruthy();
    expect(navigation().push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Make the schedule' })).toBeTruthy();
  });

  it('says making it again starts a new feed once the last job is published (#365)', async () => {
    await renderSchedule();
    buildSmallJob();
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));
    await waitFor(() => expect(heldRun).not.toBeNull());

    // The result screen says so once the job has a live feed.
    act(() => setHeldRun({ ...heldRun!, published: true }));
    expect(screen.getByText('Feasible. Making it again starts a new feed and link.')).toBeTruthy();
  });

  it('opens the list of live feeds from the masthead (#542)', async () => {
    await renderSchedule();
    fireEvent.click(screen.getByRole('button', { name: 'Published feeds' }));
    expect(navigation().push).toHaveBeenCalledWith('/schedule/published');
  });

  it('goes back to Check once a feasible job changes', async () => {
    await renderSchedule();
    buildSmallJob();
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    addRoom('Hall B', 'Exam hall', '30');
    expect(checkButton()).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make the schedule' })).toBeNull();
  });

  it('opens the step a conflict is on, draws it on its session, and counts it', async () => {
    await renderSchedule();
    buildSmallJob();
    server.answer = {
      feasible: false,
      conflicts: [
        {
          code: 'session_outside_horizon',
          message: 'Session s1 has a window outside the horizon',
          subject_id: 's1',
        },
      ],
    };
    fireEvent.click(checkButton());

    expect(await screen.findByText('Not feasible: 1 to fix, on Sessions.')).toBeTruthy();
    expect(
      screen
        .getByRole('tab', { name: 'Sessions, step 2 of 5, 1 to fix' })
        .getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      screen.getByRole('button', {
        name: 'Maths, 120 min · 2 people · Exam hall, Doesn’t fit between the first and last day.',
      }),
    ).toBeTruthy();
    expect(screen.getByText('1 to fix')).toBeTruthy();
    // The solver's own words are for logs, not for the coordinator.
    expect(screen.queryByText(/has a window outside the horizon/)).toBeNull();
  });

  it('marks what cannot be sent without asking the server', async () => {
    await renderSchedule();
    addSession('Maths', '', 'Ana');
    fireEvent.click(checkButton());

    expect(await screen.findByText('1 to fix before it can be checked.')).toBeTruthy();
    expect(screen.getByText('Give it a length in whole minutes.')).toBeTruthy();
    expect(server.sent).toHaveLength(0);
  });

  it('says that Kairos, not the coordinator, got it wrong when the solver cannot read the job', async () => {
    await renderSchedule();
    buildSmallJob();
    server.answer = {
      feasible: false,
      conflicts: [{ code: 'schema_invalid', message: 'sessions/0: bad' }],
    };
    fireEvent.click(checkButton());
    expect(
      await screen.findByText(
        'Kairos sent the solver a job it couldn’t read. That is our mistake.',
      ),
    ).toBeTruthy();
  });

  it('clears the answer once the job changes, since it described the job as it was', async () => {
    await renderSchedule();
    buildSmallJob();
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);

    addSession('Chemistry', '60', 'Ana');
    expect(screen.queryByText(/^Feasible/)).toBeNull();
  });

  it('asks a signed-out coordinator to sign in, and sends nothing', async () => {
    await renderSchedule(false);
    buildSmallJob();
    fireEvent.click(checkButton());
    expect(await screen.findByText(/Sign in to check a job/)).toBeTruthy();
    expect(server.sent).toHaveLength(0);
  });

  it('says when the solver cannot be reached, and checks again', async () => {
    await renderSchedule();
    buildSmallJob();
    server.status = 502;
    fireEvent.click(checkButton());
    expect(await screen.findByText(/Couldn’t reach the solver/)).toBeTruthy();

    server.status = 200;
    fireEvent.click(checkButton());
    await waitFor(() => expect(screen.getByText(/^Feasible/)).toBeTruthy());
  });

  it('sends the issue’s rules: rooms open Mon–Fri 08:00–16:00, an hour between sessions', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Rules');
    fireEvent.click(screen.getByRole('switch', { name: 'Rooms open only at set hours' }));
    fireEvent.click(screen.getByRole('switch', { name: 'A gap between a person’s sessions' }));
    type('Gap in minutes', '60');
    fireEvent.click(
      screen.getByRole('button', { name: 'Limit each person’s sessions a day, priority Off' }),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(screen.getByText('3 on')).toBeTruthy();

    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    const [request] = server.sent;
    expect(request!.hard).toEqual([
      {
        type: 'opening_hours',
        params: { days: ['mon', 'tue', 'wed', 'thu', 'fri'], start: '08:00', end: '16:00' },
      },
      { type: 'min_gap_between_sessions', params: { min_gap_min: 60 } },
    ]);
    expect(request!.soft).toEqual([
      { type: 'max_sessions_per_day', weight: 9, params: { max: 1 } },
    ]);
  });

  it('marks a rule that cannot be sent on the rule, without asking the server', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Rules');
    fireEvent.click(screen.getByRole('switch', { name: 'A gap between a person’s sessions' }));
    type('Gap in minutes', '');
    fireEvent.click(checkButton());

    expect(await screen.findByText('1 to fix before it can be checked.')).toBeTruthy();
    expect(
      screen.getByRole('switch', {
        name: 'A gap between a person’s sessions, Give it in whole minutes.',
      }),
    ).toBeTruthy();
    expect(server.sent).toHaveLength(0);
  });

  // #382's manual check, on the screen: a second room, and opening hours on Hall A only.
  it('narrows opening hours to one room, and sends that room by its key', async () => {
    await renderSchedule();
    buildSmallJob();
    addRoom('Lab', 'Lab', '20');
    goTo('Rules');
    fireEvent.click(screen.getByRole('switch', { name: 'Rooms open only at set hours' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Rooms open only at set hours, rooms, All rooms' }),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hall A, Exam hall' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(
      screen.getByRole('button', { name: 'Rooms open only at set hours, rooms, Hall A' }),
    ).toBeTruthy();

    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    const [request] = server.sent;
    const hall = request!.resources!.find((room) => room.class === 'Exam hall')!.id;
    expect(request!.hard).toEqual([
      {
        type: 'opening_hours',
        applies_to: [hall],
        params: { days: ['mon', 'tue', 'wed', 'thu', 'fri'], start: '08:00', end: '16:00' },
      },
    ]);
  });

  it('refuses a rule narrowed to nothing on the rule, without asking the server', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Rules');
    fireEvent.click(screen.getByRole('switch', { name: 'Rooms open only at set hours' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hours for other rooms' }));
    fireEvent.click(checkButton());

    expect(await screen.findByText('1 to fix before it can be checked.')).toBeTruthy();
    expect(screen.getByText('Choose at least one room, or all rooms.')).toBeTruthy();
    expect(server.sent).toHaveLength(0);
  });

  it('edits and deletes a session from its row', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Sessions');
    fireEvent.click(screen.getByRole('button', { name: /^Physics,/ }));
    type('Minutes', '45');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'Physics, 45 min · 2 people' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Physics,/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('button', { name: /^Physics,/ })).toBeNull();
    goTo('Check');
    expect(screen.getByText('2 people across 1 session')).toBeTruthy();
  });
});
