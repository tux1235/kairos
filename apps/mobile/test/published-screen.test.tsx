// @vitest-environment jsdom
/**
 * The Published list (#542, D-3): every live feed, found again after the app has closed, with its
 * link, Copy and Withdraw.
 *
 * What the call sends is `schedule-result.test.ts`; this is what the coordinator sees.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import PublishedScreen from '../app/(app)/schedule/published';
import type { PublishedSchedule } from '../src/schedule-result';
import { ScheduleRunProvider, useScheduleRun, type ScheduleRun } from '../src/schedule-run';
import { clipboardState } from './expo-clipboard';
import { renderScreen } from './screen';

const API_URL = 'http://api.test';
const USER = { id: 'user-1', email: 'tomas@school.example' };

function fakeSupabase(signedIn = true): SupabaseClient {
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

/** Job `jobId`'s live version, behind token `tok-<jobId>`. */
function feed(jobId: string, name: string | null, version = 1): PublishedSchedule {
  return {
    id: `pub-${jobId}`,
    job_id: jobId,
    rank: 1,
    version,
    ics_feed_token: `tok-${jobId}`,
    name,
    published_at: '2026-10-05T12:05:00Z',
    revoked_at: null,
    feed_path: `/v1/feeds/tok-${jobId}.ics`,
  };
}

const server = {
  feeds: [] as PublishedSchedule[],
  /** What `/published-schedules` answers with. */
  listStatus: 200,
  /** What a withdrawal answers with. */
  withdrawStatus: 204,
  /** Each withdrawn job's id. */
  withdrawn: [] as string[],
};

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server.feeds = [];
  server.listStatus = 200;
  server.withdrawStatus = 204;
  server.withdrawn = [];
  clipboardState.reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/published-schedules')) {
        return Response.json({ data: server.feeds }, { status: server.listStatus });
      }
      const withdraw = /\/v1\/schedule-jobs\/([^/]+)\/feed$/.exec(url);
      if (withdraw && init?.method === 'DELETE') {
        if (server.withdrawStatus === 204) server.withdrawn.push(withdraw[1]!);
        return new Response(null, { status: server.withdrawStatus });
      }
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

let heldRun: ScheduleRun | null = null;

/** The Schedule stack, holding `run` as the form leaves it after Make the schedule. */
function Seeded({ run }: { run: ScheduleRun | null }) {
  const { run: held, setRun } = useScheduleRun();
  heldRun = held;
  useEffect(() => {
    if (run !== null) setRun(run);
  }, [run, setRun]);
  return <PublishedScreen />;
}

async function renderPublished(signedIn = true, run: ScheduleRun | null = null) {
  heldRun = null;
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
    fakeSupabase(signedIn),
  );
  await act(async () => {});
}

describe('the Published list', () => {
  it('lists each live feed under its name, with its version and link', async () => {
    server.feeds = [feed('job-2', 'Exam week', 3), feed('job-1', null)];
    await renderPublished();

    expect(await screen.findByRole('heading', { name: 'Exam week' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Kairos schedule' })).toBeTruthy();
    expect(screen.getByText(/^Version 3 · published /)).toBeTruthy();
    expect(screen.getByText(`${API_URL}/v1/feeds/tok-job-2.ics`)).toBeTruthy();
    expect(screen.getByText(`${API_URL}/v1/feeds/tok-job-1.ics`)).toBeTruthy();
    // No job is being made here, so nothing says making it again starts a new feed.
    expect(screen.queryByText(/making it again starts a new feed/)).toBeNull();
  });

  it('copies one feed’s link, and says so on that feed only', async () => {
    server.feeds = [feed('job-2', 'Exam week'), feed('job-1', 'Rota')];
    await renderPublished();

    const [first] = await screen.findAllByRole('button', { name: 'Copy link' });
    fireEvent.click(first!);

    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Copy link' })).toHaveLength(1);
    expect(clipboardState.copied).toEqual([`${API_URL}/v1/feeds/tok-job-2.ics`]);
  });

  it('takes a withdrawn feed off the list, and says when nothing is left', async () => {
    server.feeds = [feed('job-2', 'Exam week')];
    await renderPublished();

    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw the feed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));

    expect(
      await screen.findByText(
        'Nothing is published. Make a schedule, then publish it from its result.',
      ),
    ).toBeTruthy();
    expect(server.withdrawn).toEqual(['job-2']);
    expect(screen.queryByRole('heading', { name: 'Exam week' })).toBeNull();
  });

  it('tells the form when the feed withdrawn is the job just made', async () => {
    server.feeds = [feed('job-1', 'Exam week')];
    await renderPublished(true, {
      jobId: 'job-1',
      request: {} as ScheduleRun['request'],
      names: { sessions: {}, rooms: {}, people: {} } as unknown as ScheduleRun['names'],
      published: true,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw the feed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));

    await waitFor(() => expect(heldRun?.published).toBe(false));
  });

  it('keeps the feed and the sheet open, with what went wrong, when a withdrawal is refused', async () => {
    server.feeds = [feed('job-2', 'Exam week')];
    server.withdrawStatus = 502;
    await renderPublished();

    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw the feed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));

    expect(
      await screen.findByText('Couldn’t withdraw the feed. The link still works; try again.'),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Exam week' })).toBeTruthy();
  });

  it('says when the list can’t be read, and when no one is signed in', async () => {
    server.listStatus = 502;
    await renderPublished();
    expect(
      await screen.findByText(
        'Couldn’t read what’s published. Check your connection and open it again.',
      ),
    ).toBeTruthy();

    cleanup();
    await renderPublished(false);
    expect(await screen.findByText('Sign in to see what’s published.')).toBeTruthy();
  });
});
