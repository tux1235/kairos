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
import { encodeSlots } from '@kairos/ui';
import { ScheduleRunProvider, useScheduleRun, type ScheduleRun } from '../src/schedule-run';
import { EntitlementsProvider } from '../src/entitlements-store';
import type { Entitlements } from '../src/entitlements';
import { clipboardState } from './expo-clipboard';
import { navigation, resetNavigation } from './expo-router';
import { renderScreen } from './screen';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SCHEDULE_DRAFT_KEY } from '../src/schedule-draft-store';
import { AppState } from 'react-native';
import type * as ReactNative from 'react-native';

// react-native-web's RefreshControl drops `onRefresh`, and jsdom has no pull: the test pulls by
// calling what the screen handed it (#624).
const refreshState = vi.hoisted(() => ({ onRefresh: undefined as (() => void) | undefined }));
vi.mock('react-native', async (importOriginal) => {
  const native = await importOriginal<typeof ReactNative>();
  const RefreshControl = (props: { onRefresh?: () => void }) => {
    refreshState.onRefresh = props.onRefresh;
    return (native.RefreshControl as unknown as (it: object) => unknown)(props);
  };
  return { ...native, RefreshControl };
});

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
  /** #469: jobs saved as drafts, edits to them, and solves of them in place. */
  drafts: [] as SolveRequest[],
  edits: [] as SolveRequest[],
  solves: 0,
  /** Each link's body as asked for, and the links the job has, newest first. */
  linkBodies: [] as unknown[],
  links: [] as unknown[],
  /** Answers to the link: a label and the slots marked busy, on the saved job's grid. */
  answers: [] as { id: string; label: string; busy: number[]; avoid?: number[] }[],
};

/** The saved job's horizon in 30-minute slots: what an answer's bitmap must cover. */
function slotCount(): number {
  const spec = server.edits.at(-1) ?? server.drafts.at(-1)!;
  return (Date.parse(spec.horizon.end) - Date.parse(spec.horizon.start)) / (30 * 60_000);
}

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
  server.drafts = [];
  server.edits = [];
  server.solves = 0;
  server.linkBodies = [];
  server.links = [];
  server.answers = [];
  clipboardState.reset();
  heldRun = null;
  resetNavigation();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/schedule-jobs/validate')) {
        server.sent.push(JSON.parse(init?.body as string) as SolveRequest);
        return Response.json(server.answer, { status: server.status });
      }
      if (url.endsWith('/v1/schedule-jobs?solve=false') && init?.method === 'POST') {
        server.drafts.push(JSON.parse(init.body as string) as SolveRequest);
        return Response.json(
          { data: { id: 'job-1', status: 'draft', revision: 1, progress: 0 } },
          { status: 201 },
        );
      }
      if (url.endsWith('/v1/schedule-jobs/job-1') && init?.method === 'PATCH') {
        server.edits.push((JSON.parse(init.body as string) as { spec: SolveRequest }).spec);
        return Response.json({ data: { id: 'job-1', status: 'draft', revision: 1, progress: 0 } });
      }
      if (url.endsWith('/v1/schedule-jobs/job-1/solve') && init?.method === 'POST') {
        server.solves += 1;
        return Response.json(
          { data: { id: 'job-1', status: 'queued', revision: 2, progress: 0 } },
          { status: 202 },
        );
      }
      if (url.endsWith('/v1/schedule-jobs/job-1/availability-links')) {
        if (init?.method === 'POST') {
          const body = JSON.parse(init.body as string) as { name: string; window: object };
          server.linkBodies.push(body);
          const link = {
            id: 'link-1',
            job_id: 'job-1',
            token: 'tok',
            job_name: body.name,
            window: body.window,
            slot_minutes: 30,
            expires_at: '2099-01-01T00:00:00Z',
            created_at: '2026-10-09T10:00:00Z',
            path: '/availability/tok',
            url: 'https://kairos.test/availability/tok',
          };
          server.links = [link, ...server.links];
          return Response.json({ data: link }, { status: 201 });
        }
        return Response.json({ data: server.links });
      }
      if (url.endsWith('/v1/schedule-jobs/job-1/availability-responses')) {
        return Response.json({
          data: server.answers.map((answer) => ({
            id: answer.id,
            link_id: 'link-1',
            respondent_label: answer.label,
            slots: encodeSlots(new Set(answer.busy), slotCount()),
            avoid:
              answer.avoid === undefined ? null : encodeSlots(new Set(answer.avoid), slotCount()),
            expires_at: '2099-01-01T00:00:00Z',
            created_at: '2026-10-09T11:00:00Z',
            updated_at: '2026-10-09T11:00:00Z',
          })),
        });
      }
      if (url.endsWith('/v1/schedule-jobs/job-1/free-busy')) return Response.json({ data: [] });
      if (url.endsWith('/v1/groups')) return Response.json({ data: [] });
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

async function renderSchedule(signedIn = true, plan?: Entitlements) {
  const tab = (
    <ScheduleRunProvider>
      <ScheduleScreen />
      <RunProbe />
    </ScheduleRunProvider>
  );
  renderScreen(
    plan === undefined ? tab : <EntitlementsProvider initial={plan}>{tab}</EntitlementsProvider>,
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

// Each case renders the whole tab and walks its steps, which takes ~2 s alone and past the
// default 5 s on a loaded CI runner.
describe('the Schedule tab', { timeout: 15_000 }, () => {
  it('has one page heading, with the step’s own under it (#738)', async () => {
    await renderSchedule();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2, name: 'When' })).toBeTruthy();
  });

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

  it('puts Next under Back at the trailing end when the two don’t fit a line (#816)', async () => {
    await renderSchedule();
    goTo('Rooms');
    const next = screen.getByRole('button', { name: 'Next: Rules' });
    const slot = next.parentElement as HTMLElement;
    const strip = slot.parentElement as HTMLElement;
    // At 200% Text Size, Back and Next: Rules are wider than a phone together: the row wraps
    // rather than squeezing the words, and the action keeps the trailing end on its own line.
    expect(getComputedStyle(strip).flexWrap).toBe('wrap');
    expect(getComputedStyle(slot).marginLeft).toBe('auto');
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
      solve: expect.any(Number),
    });
  });

  it('offers a plan in place of sending a roster past the plan’s limit (#717)', async () => {
    process.env.EXPO_PUBLIC_PAYWALL = 'on';
    try {
      // Free's limit taken down to 2, so the small job's three people meet it.
      await renderSchedule(true, {
        tier: 'free',
        source: null,
        group_id: null,
        renews_at: null,
        ends_at: null,
        limits: { connected_accounts: 2, active_jobs: 1, participants_per_job: 2 },
        features: {
          true_free_time: false,
          conflict_radar: false,
          custom_widgets: false,
          groups: false,
          published_feeds: false,
          admin_console: false,
          priority_queue: false,
        },
      });
      buildSmallJob();
      fireEvent.click(checkButton());
      await screen.findByText(/^Feasible/);
      fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));

      expect(await screen.findByText('More than 2 people')).toBeTruthy();
      expect(server.submitted).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
      // Nothing is undone: the job is still there to make once the plan allows it.
      expect(await screen.findByRole('button', { name: 'Make the schedule' })).toBeTruthy();
    } finally {
      delete process.env.EXPO_PUBLIC_PAYWALL;
    }
  });

  it('hands the job’s name to its result, for the published calendar (#688)', async () => {
    await renderSchedule();
    type('Job name', '  Exam week ');
    buildSmallJob();
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));

    await waitFor(() => expect(navigation().push).toHaveBeenCalledWith('/schedule/job'));
    expect(heldRun?.name).toBe('Exam week');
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

  it('says a published feed keeps serving once the job is made again (#365, #469)', async () => {
    await renderSchedule();
    buildSmallJob();
    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));
    await waitFor(() => expect(heldRun).not.toBeNull());

    // The result screen says so once the job has a live feed.
    act(() => setHeldRun({ ...heldRun!, published: true }));
    expect(
      screen.getByText(
        'Feasible. Subscribers keep the published schedule until you publish the new one.',
      ),
    ).toBeTruthy();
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

  it('marks a last day before the first on When, without asking the server (#687)', async () => {
    await renderSchedule();
    addSession('Maths', '60', 'Ana');
    goTo('When');
    fireEvent.click(screen.getByRole('button', { name: /^Last day, / }));
    const lastYear = new Date().getFullYear() - 1;
    fireEvent.click(screen.getByRole('button', { name: `Last day year, ${lastYear}` }));
    fireEvent.click(checkButton());

    expect(await screen.findByText('1 to fix before it can be checked.')).toBeTruthy();
    expect(screen.getByText('The last day can’t be before the first.')).toBeTruthy();
    expect(screen.getByText('Time zone')).toBeTruthy();
    expect(server.sent).toHaveLength(0);
  });

  it('says a last day before the first on When as it is set, before Check (#699)', async () => {
    await renderSchedule();
    goTo('When');
    expect(screen.queryByText('The last day can’t be before the first.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Last day, / }));
    const thisYear = new Date().getFullYear();
    fireEvent.click(screen.getByRole('button', { name: `Last day year, ${thisYear - 1}` }));
    expect(screen.getByText('The last day can’t be before the first.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: `Last day year, ${thisYear + 1}` }));
    expect(screen.queryByText('The last day can’t be before the first.')).toBeNull();
    expect(server.sent).toHaveLength(0);
  });

  it('brings an opened day wheel into view, clear of the footer (#830)', async () => {
    // jsdom lays nothing out: the Last day row stands 300 below the list's top, the rest at 0.
    const offsetTop = vi
      .spyOn(HTMLElement.prototype, 'offsetTop', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.textContent?.startsWith('Last day') === true ? 300 : 0;
      });
    const scrolled: number[] = [];
    Object.defineProperty(Element.prototype, 'scroll', {
      configurable: true,
      value: (options: ScrollToOptions) => scrolled.push(options.top ?? 0),
    });
    try {
      await renderSchedule();
      goTo('When');
      fireEvent.click(screen.getByRole('button', { name: /^Last day, / }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(scrolled).toContain(300);
    } finally {
      offsetTop.mockRestore();
      delete (Element.prototype as { scroll?: unknown }).scroll;
    }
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

describe('asking for availability (#469, D-2)', () => {
  /** On Check, ask for availability and make the link as the sheet first offers it. */
  async function makeLink() {
    goTo('Check');
    fireEvent.click(screen.getByRole('button', { name: 'Ask for availability' }));
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }));
    await screen.findByRole('button', { name: 'Share availability link' });
  }

  /** Open Check again, as a coordinator coming back for the answers would. */
  async function reopenCheck() {
    goTo('When');
    goTo('Check');
    await act(async () => {});
  }

  it('saves the job as a draft, makes one link for it, and hands the link out', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();

    expect(server.drafts).toHaveLength(1);
    expect(server.submitted).toEqual([]);
    expect(server.linkBodies).toEqual([
      { name: expect.stringMatching(/^Availability, /), window: { start: '08:00', end: '20:00' } },
    ]);
    // jsdom has no share sheet, so the link is copied, and said.
    await waitFor(() =>
      expect(clipboardState.copied).toEqual(['https://kairos.test/availability/tok']),
    );
    expect(screen.getByText('Link copied: https://kairos.test/availability/tok')).toBeTruthy();
  });

  it('copies the link beside the share sheet, where there is one (#630)', async () => {
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      await renderSchedule();
      buildSmallJob();
      await makeLink();
      await waitFor(() => expect(share).toHaveBeenCalledOnce());
      expect(clipboardState.copied).toEqual([]);

      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
      await waitFor(() =>
        expect(clipboardState.copied).toEqual(['https://kairos.test/availability/tok']),
      );
      expect(screen.getByRole('button', { name: 'Link copied' })).toBeTruthy();
    } finally {
      Reflect.deleteProperty(navigator, 'share');
    }
  });

  it('offers no second copy where sharing already copies (#630)', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });

  it('offers to email the link to a group once there is one (#580)', async () => {
    await renderSchedule();
    buildSmallJob();
    goTo('Check');
    expect(screen.queryByRole('button', { name: 'Email a group' })).toBeNull();
    await makeLink();
    fireEvent.click(screen.getByRole('button', { name: 'Email a group' }));
    expect(await screen.findByText('Email the link')).toBeTruthy();
  });

  it('says who has answered, by the name they gave', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    server.answers = [{ id: 'a1', label: 'ana', busy: [] }];
    await reopenCheck();

    expect(await screen.findByText('1 of 3 answered')).toBeTruthy();
    expect(screen.getByLabelText('Ana, 1 session, Answered')).toBeTruthy();
    expect(screen.getByLabelText('Ben, 2 sessions, Not answered yet')).toBeTruthy();
  });

  it('still counts who answered while the job has an error, and weighs their times (#625)', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    server.answers = [{ id: 'a1', label: 'Ana', busy: [], avoid: [16, 17] }];
    // An error away from the job's dates: a session with no length.
    goTo('Sessions');
    fireEvent.click(screen.getByRole('button', { name: /^Physics,/ }));
    type('Minutes', '');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await reopenCheck();

    expect(await screen.findByText('1 of 3 answered')).toBeTruthy();
    expect(screen.getByLabelText('Ana, 1 session, Answered')).toBeTruthy();

    goTo('Rules');
    fireEvent.click(
      screen.getByRole('button', { name: 'Respect people’s preferred times, priority Off' }),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(
      screen.getByText('Weighs the times Ana would rather not have, from their answers.'),
    ).toBeTruthy();
  });

  it('reads the answers again when the app comes back to the front (#624)', async () => {
    const listeners: ((state: string) => void)[] = [];
    const listen = vi.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
      if (type === 'change') listeners.push(listener as (state: string) => void);
      return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
    });
    try {
      await renderSchedule();
      buildSmallJob();
      await makeLink();
      expect(await screen.findByText('0 of 3 answered')).toBeTruthy();

      server.answers = [{ id: 'a1', label: 'Ana', busy: [] }];
      await act(async () => listeners.forEach((listener) => listener('active')));

      expect(await screen.findByText('1 of 3 answered')).toBeTruthy();
    } finally {
      listen.mockRestore();
    }
  });

  it('reads the answers again on a pull (#624)', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    expect(await screen.findByText('0 of 3 answered')).toBeTruthy();

    server.answers = [{ id: 'a1', label: 'Ana', busy: [] }];
    await act(async () => refreshState.onRefresh?.());

    expect(await screen.findByText('1 of 3 answered')).toBeTruthy();
  });

  it('asks whose an answer is when its name is nobody’s in the job', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    server.answers = [{ id: 'a1', label: 'Benjamin', busy: [] }];
    await reopenCheck();

    fireEvent.click(await screen.findByRole('button', { name: /^Benjamin/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ben, 2 sessions' }));

    expect(await screen.findByLabelText('Ben, 2 sessions, Answered')).toBeTruthy();
    expect(screen.queryByText('Answers to match')).toBeNull();
  });

  it('sends what an answer marked busy, and solves the saved job in place', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    // Ana is busy all of the first day: slots 16 to 39 are 08:00 to 20:00.
    server.answers = [
      { id: 'a1', label: 'Ana', busy: Array.from({ length: 24 }, (_, i) => 16 + i) },
    ];
    await reopenCheck();
    await screen.findByText('1 of 3 answered');

    fireEvent.click(screen.getByRole('button', { name: 'Check the job' }));
    await screen.findByText(/^Feasible/);
    const [checked] = server.sent;
    const start = checked!.horizon.start;
    const ana = checked!.participants.find((it) => it.id === 'p1')!;
    // Marked and never offered alike: busy from midnight to 08:00 the next day.
    expect(ana.busy[0]!.start).toBe(new Date(Date.parse(start)).toISOString());
    expect(Date.parse(ana.busy[0]!.end) - Date.parse(start)).toBe(32 * 60 * 60_000);
    const ben = checked!.participants.find((it) => it.id === 'p2')!;
    expect(Date.parse(ben.busy[0]!.end) - Date.parse(start)).toBe(8 * 60 * 60_000);

    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));
    await waitFor(() => expect(navigation().push).toHaveBeenCalledWith('/schedule/job'));
    expect(server.edits.at(-1)).toEqual(checked);
    expect(server.solves).toBe(1);
    expect(server.submitted).toEqual([]);
    expect(heldRun?.jobId).toBe('job-1');
  });

  it('weighs the times people would rather not have, and says whose (#383)', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    // Ana would rather not have 08:00 to 10:00 on the first day: slots 16 to 19.
    server.answers = [{ id: 'a1', label: 'Ana', busy: [], avoid: [16, 17, 18, 19] }];
    await reopenCheck();
    await screen.findByText('1 of 3 answered');

    goTo('Rules');
    fireEvent.click(
      screen.getByRole('button', { name: 'Respect people’s preferred times, priority Off' }),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(
      screen.getByText('Weighs the times Ana would rather not have, from their answers.'),
    ).toBeTruthy();

    fireEvent.click(checkButton());
    await screen.findByText(/^Feasible/);
    const request = server.sent.at(-1)!;
    expect(request.soft).toEqual([{ type: 'preferred_time_of_day', weight: 9 }]);
    const start = Date.parse(request.horizon.start);
    expect(request.participants.find((it) => it.id === 'p1')!.preferences).toEqual([
      {
        interval: {
          start: new Date(start + 8 * 3_600_000).toISOString(),
          end: new Date(start + 10 * 3_600_000).toISOString(),
        },
        score: -1,
      },
    ]);
  });

  it('opens a job saved before preferred times with them off', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    cleanup();
    const stored = JSON.parse((await AsyncStorage.getItem(SCHEDULE_DRAFT_KEY))!);
    delete stored.job.rules.preferredTimes;
    await AsyncStorage.setItem(SCHEDULE_DRAFT_KEY, JSON.stringify(stored));

    await renderSchedule();
    await waitFor(() => expect(screen.getByRole('button', { name: 'New job' })).toBeTruthy());
    goTo('Rules');
    expect(
      screen.getByRole('button', { name: 'Respect people’s preferred times, priority Off' }),
    ).toBeTruthy();
  });

  it('names the link after the job, and keeps the name with the saved job (#688)', async () => {
    await renderSchedule();
    type('Job name', 'Exam week');
    buildSmallJob();
    await makeLink();
    expect(server.linkBodies).toEqual([
      { name: 'Exam week', window: { start: '08:00', end: '20:00' } },
    ]);
    cleanup();

    await renderSchedule();
    await waitFor(() => expect(screen.getByRole('button', { name: 'New job' })).toBeTruthy());
    expect(screen.getByLabelText('Job name')).toHaveProperty('value', 'Exam week');
  });

  it('opens a job saved before it had a name with none (#688)', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    cleanup();
    const stored = JSON.parse((await AsyncStorage.getItem(SCHEDULE_DRAFT_KEY))!);
    delete stored.job.name;
    await AsyncStorage.setItem(SCHEDULE_DRAFT_KEY, JSON.stringify(stored));

    await renderSchedule();
    await waitFor(() => expect(screen.getByRole('button', { name: 'New job' })).toBeTruthy());
    expect(screen.getByLabelText('Job name')).toHaveProperty('value', '');
  });

  it('saves an edit to a saved job once typing stops', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    addRoom('Hall B', 'Exam hall', '30');

    await waitFor(() => expect(server.edits).toHaveLength(1), { timeout: 3000 });
    expect(server.edits[0]!.resources).toHaveLength(2);
  });

  it('sends no late save of an edit after Make the schedule saved the job', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    addRoom('Hall B', 'Exam hall', '30');
    // Straight to Make, inside the wait before the edit would be saved on its own.
    goTo('Check');
    fireEvent.click(screen.getByRole('button', { name: 'Check the job' }));
    await screen.findByText(/^Feasible/);
    fireEvent.click(screen.getByRole('button', { name: 'Make the schedule' }));
    // Longer than `waitFor`'s 1 s: a loaded CI runner took longer to answer (#643's run).
    await waitFor(() => expect(server.solves).toBe(1), { timeout: 5000 });
    const made = server.edits.length;

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });
    expect(server.edits).toHaveLength(made);
  }, 15_000);

  it('opens on the last saved job, and New job starts again from nothing', async () => {
    await renderSchedule();
    buildSmallJob();
    await makeLink();
    cleanup();

    await renderSchedule();
    await waitFor(() => expect(screen.getByRole('button', { name: 'New job' })).toBeTruthy());
    goTo('Sessions');
    expect(screen.getByText('Maths')).toBeTruthy();

    goTo('When');
    fireEvent.click(screen.getByRole('button', { name: 'New job' }));
    expect(screen.queryByRole('button', { name: 'New job' })).toBeNull();
    goTo('Sessions');
    expect(screen.queryByText('Maths')).toBeNull();
  });
});
