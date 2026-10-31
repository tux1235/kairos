// @vitest-environment jsdom
/**
 * The availability link (#468, D-2): a respondent with no account opens it, marks when they're
 * busy, names themselves and sends — and opening it again in the same browser edits that answer.
 * The API is #457's proposed contract, stubbed here as `fetch`.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeSlots, encodeSlots } from '@kairos/ui';
import { router } from 'expo-router';
import AvailabilityRoute from '../app/availability/[token]';

vi.mock('expo-router/head', () => ({ default: () => null }));

/**
 * Signing in on the link page (#525), as `src/availability-sign-in.ts` would: off unless a test
 * turns it on, which is the page's state in a build with no Supabase project.
 */
const auth = vi.hoisted(() => ({
  available: false,
  session: null as { accessToken: string; email: string | null } | null,
  finished: { kind: 'none' } as
    { kind: 'none' | 'signed-in' } | { kind: 'refused'; message: string },
  codeRefusal: null as string | null,
  verifyRefusal: null as string | null,
  emailed: [] as string[],
  forgotten: 0,
}));
vi.mock('../src/availability-sign-in', () => ({
  canSignIn: () => auth.available,
  finishSignIn: async () => auth.finished,
  linkSession: async () => auth.session,
  emailSignInHere: async (email: string) => {
    auth.emailed.push(email);
    return auth.codeRefusal;
  },
  verifyCodeHere: async () => {
    if (auth.verifyRefusal === null)
      auth.session = { accessToken: 'bearer-1', email: 'priya@school.example' };
    return auth.verifyRefusal;
  },
  signInWithGoogleHere: async () => null,
  forgetSession: async () => {
    auth.forgotten += 1;
    auth.session = null;
  },
}));

/** The page draws in the viewer's own locale and zone; pin both so the cells have names to find. */
function pinViewer(timeZone = 'Europe/Zagreb') {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...real.call(this), locale: 'en-GB', timeZone };
  });
}

const API_URL = 'http://api.test';
const LINK = {
  job_name: 'Exam week',
  horizon: { start: '2030-10-06T22:00:00Z', end: '2030-10-08T22:00:00Z', tz: 'Europe/Zagreb' },
  window: { start: '09:00', end: '10:00' },
  slot_minutes: 30,
};
const SLOTS = 96;

interface Server {
  linkStatus: number;
  sendStatus: number;
  saved: { respondent_label: string; slots: string; avoid?: string | null } | null;
  requests: { method: string; path: string; body?: unknown; bearer?: string | null }[];
  /** #458's consent for the signed-in caller, and the status its routes answer with. */
  sharedAt: string | null;
  freeBusyStatus: number;
}
let server: Server;

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const path = new URL(input).pathname;
      const method = init.method ?? 'GET';
      server.requests.push({
        method,
        path,
        body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
        bearer: new Headers(init.headers).get('Authorization'),
      });
      if (path === '/v1/availability/t1/free-busy') {
        if (server.freeBusyStatus !== 200)
          return new Response(null, { status: server.freeBusyStatus });
        if (method === 'PUT') server.sharedAt = '2026-10-09T12:00:00Z';
        if (method === 'DELETE') {
          server.sharedAt = null;
          return new Response(null, { status: 204 });
        }
        return Response.json({ data: { shared_at: server.sharedAt } });
      }
      if (path === '/v1/availability/t1' && method === 'GET') {
        return server.linkStatus === 200
          ? Response.json({ data: LINK })
          : new Response(null, { status: server.linkStatus });
      }
      if (path === '/v1/availability/t1/responses' && method === 'POST') {
        if (server.sendStatus !== 201) return new Response(null, { status: server.sendStatus });
        return Response.json({ data: { respondent_token: 'r1' } }, { status: 201 });
      }
      if (path === '/v1/availability/t1/responses/r1') {
        if (method === 'PUT')
          return new Response(null, {
            status: server.sendStatus === 201 ? 200 : server.sendStatus,
          });
        return server.saved
          ? Response.json({ data: server.saved })
          : new Response(null, { status: 404 });
      }
      return new Response(null, { status: 500 });
    }),
  );
}

async function open() {
  // The router stub reads params from the query; the path is the link's own.
  router.replace('/availability/t1?token=t1');
  render(<AvailabilityRoute />);
  await act(async () => {});
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server = {
    linkStatus: 200,
    sendStatus: 201,
    saved: null,
    requests: [],
    sharedAt: null,
    freeBusyStatus: 200,
  };
  Object.assign(auth, {
    available: false,
    session: null,
    finished: { kind: 'none' },
    codeRefusal: null,
    verifyRefusal: null,
    emailed: [],
    forgotten: 0,
  });
  stubApi();
  pinViewer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.EXPO_PUBLIC_API_URL;
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const lastBody = () =>
  server.requests.at(-1)!.body as {
    respondent_label: string;
    slots: string;
    avoid?: string | null;
  };

describe('the availability link', () => {
  it("shows the job, its days and the window as a grid of the viewer's times", async () => {
    await open();
    expect(screen.getByRole('heading', { name: 'Exam week' })).toBeTruthy();
    expect(
      screen.getByText("Tap the times you're busy. Everything else counts as free."),
    ).toBeTruthy();
    expect(button(/^Monday 7 October, 09:00 to 09:30, free$/)).toBeTruthy();
    expect(button(/^Tuesday 8 October, 09:30 to 10:00, free$/)).toBeTruthy();
    // Same zone as the job: nothing to explain.
    expect(screen.queryByText(/Times are in your zone/)).toBeNull();
  });

  it('is the page’s main content, outside the shell that gives the app’s pages theirs (#738)', async () => {
    await open();
    const main = screen.getByRole('main');
    expect(main.contains(screen.getByRole('heading', { name: 'Exam week' }))).toBe(true);
  });

  it('sends the name and the busy bitmap, then says what was sent', async () => {
    await open();
    fireEvent.click(button(/^Monday 7 October, 09:00 to 09:30/));
    fireEvent.click(button(/^Monday 7 October, 09:30 to 10:00/));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya' } });
    fireEvent.click(button('Send'));
    await act(async () => {});
    expect(server.requests.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/availability/t1/responses',
    });
    expect(lastBody().respondent_label).toBe('Priya');
    // 09:00 on the first day is slot 18 from the horizon's midnight.
    expect(decodeSlots(lastBody().slots, SLOTS)).toEqual(new Set([18, 19]));
    expect(screen.getByText('Sent. Thanks, Priya.')).toBeTruthy();
    expect(screen.getByText('Busy for 1 h on 1 day.')).toBeTruthy();
    // Nothing marked rather not: nothing to send for it.
    expect(lastBody().avoid).toBeUndefined();
  });

  it('marks times rather not from the switch, and sends them beside the busy ones (#383)', async () => {
    await open();
    const marking = screen.getByRole('tablist', { name: 'Mark' });
    expect(marking.textContent).toBe('BusyRather not');
    fireEvent.click(button(/^Monday 7 October, 09:00 to 09:30/));
    fireEvent.click(screen.getByRole('tab', { name: 'Rather not' }));
    fireEvent.click(button(/^Monday 7 October, 09:30 to 10:00/));
    expect(button(/^Monday 7 October, 09:30 to 10:00, rather not$/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya' } });
    fireEvent.click(button('Send'));
    await act(async () => {});
    expect(decodeSlots(lastBody().slots, SLOTS)).toEqual(new Set([18]));
    expect(decodeSlots(lastBody().avoid!, SLOTS)).toEqual(new Set([19]));
    expect(screen.getByText('Busy for 30 min on 1 day. Rather not for 30 min.')).toBeTruthy();
  });

  it('asks for a name before sending, and keeps the marks', async () => {
    await open();
    fireEvent.click(button(/^Monday 7 October, 09:00 to 09:30/));
    fireEvent.click(button('Send'));
    await act(async () => {});
    expect(screen.getByText('Add your name so they know who this is.')).toBeTruthy();
    expect(server.requests.some((r) => r.method === 'POST')).toBe(false);
    expect(button(/^Monday 7 October, 09:00 to 09:30, busy$/)).toBeTruthy();
  });

  it('keeps the marks when sending fails, and says so', async () => {
    server.sendStatus = 503;
    await open();
    fireEvent.click(button(/^Monday 7 October, 09:00 to 09:30/));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya' } });
    fireEvent.click(button('Send'));
    await act(async () => {});
    expect(
      screen.getByText("That didn't send. Your times are still here; try again."),
    ).toBeTruthy();
    expect(button(/^Monday 7 October, 09:00 to 09:30, busy$/)).toBeTruthy();
  });

  it("says when the viewer's zone isn't the job's", async () => {
    pinViewer('Europe/London');
    await open();
    expect(
      screen.getByText('Times are in your zone, Europe/London. The job is in Europe/Zagreb.'),
    ).toBeTruthy();
    expect(button(/^Monday 7 October, 08:00 to 08:30, free$/)).toBeTruthy();
  });

  it('says a closed link has closed', async () => {
    server.linkStatus = 410;
    await open();
    expect(
      screen.getByText('This link has closed. Ask whoever sent it for a new one.'),
    ).toBeTruthy();
  });

  it('opens the saved answer’s rather-not times again (#383)', async () => {
    localStorage.setItem('kairos.availability.v1.t1', 'r1');
    server.saved = {
      respondent_label: 'Priya',
      slots: encodeSlots(new Set(), SLOTS),
      avoid: encodeSlots(new Set([66]), SLOTS),
    };
    await open();
    expect(button(/^Tuesday 8 October, 09:00 to 09:30, rather not$/)).toBeTruthy();
  });

  it('opens the saved answer again in the same browser, and changes it', async () => {
    localStorage.setItem('kairos.availability.v1.t1', 'r1');
    server.saved = { respondent_label: 'Priya', slots: encodeSlots(new Set([66]), SLOTS) };
    await open();
    expect(button(/^Tuesday 8 October, 09:00 to 09:30, busy$/)).toBeTruthy();
    fireEvent.click(button(/^Tuesday 8 October, 09:00 to 09:30/));
    fireEvent.click(button('Save changes'));
    await act(async () => {});
    expect(server.requests.at(-1)).toMatchObject({
      method: 'PUT',
      path: '/v1/availability/t1/responses/r1',
    });
    expect(decodeSlots(lastBody().slots, SLOTS)).toEqual(new Set());
    expect(screen.getByText('Free at every time shown.')).toBeTruthy();
    fireEvent.click(button('Change my answer'));
    expect(button('Save changes')).toBeTruthy();
  });
});

describe('sharing a calendar instead (#525)', () => {
  const SIGNED_IN = { accessToken: 'bearer-1', email: 'priya@school.example' };

  it('offers nothing where this page cannot sign anyone in', async () => {
    await open();
    expect(screen.queryByText('Use Kairos?')).toBeNull();
  });

  it('offers a quiet second path above the grid, and the grid still works', async () => {
    auth.available = true;
    await open();
    expect(screen.getByText('Use Kairos?')).toBeTruthy();
    expect(button('Share your calendar')).toBeTruthy();
    expect(button(/^Monday 7 October, 09:00 to 09:30, free$/)).toBeTruthy();
  });

  it('says what is shared, then signs in with a mailed code and shares on one confirm', async () => {
    auth.available = true;
    await open();
    fireEvent.click(button('Share your calendar'));
    expect(
      screen.getByText(
        'Whoever sent the link sees when you’re busy over these dates, from all your calendars except subscribed ones. Never what, where, notes or calendar names.',
      ),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'priya@school.example' },
    });
    fireEvent.click(button('Email me a code'));
    await act(async () => {});
    expect(auth.emailed).toEqual(['priya@school.example']);

    fireEvent.change(screen.getByLabelText('Sign-in code'), { target: { value: '12345678' } });
    fireEvent.click(button('Continue with this code'));
    await act(async () => {});
    expect(screen.getByText(/^Signed in as priya@school.example\./)).toBeTruthy();

    fireEvent.click(button('Share busy times'));
    await act(async () => {});
    expect(server.requests.at(-1)).toMatchObject({
      method: 'PUT',
      path: '/v1/availability/t1/free-busy',
      bearer: 'Bearer bearer-1',
    });
    expect(screen.getByText('You’re sharing your calendar with this.')).toBeTruthy();
  });

  it('says when no Kairos account uses the address', async () => {
    auth.available = true;
    auth.codeRefusal = 'Signups not allowed for otp';
    await open();
    fireEvent.click(button('Share your calendar'));
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'x@y.z' } });
    fireEvent.click(button('Email me a code'));
    await act(async () => {});
    expect(
      screen.getByText('No Kairos account uses that address. Mark the grid instead.'),
    ).toBeTruthy();
  });

  it('hands the share this page’s answer, so the funnel can join them (#812, #716)', async () => {
    localStorage.setItem('kairos.availability.v1.t1', 'r1');
    auth.available = true;
    auth.finished = { kind: 'signed-in' };
    auth.session = SIGNED_IN;
    await open();
    fireEvent.click(button('Share busy times'));
    await act(async () => {});
    expect(server.requests.at(-1)).toMatchObject({
      method: 'PUT',
      path: '/v1/availability/t1/free-busy',
      body: { respondent_token: 'r1' },
      bearer: 'Bearer bearer-1',
    });
  });

  it('shares with no body when this page has no answer (#812)', async () => {
    auth.available = true;
    auth.finished = { kind: 'signed-in' };
    auth.session = SIGNED_IN;
    await open();
    fireEvent.click(button('Share busy times'));
    await act(async () => {});
    expect(server.requests.at(-1)).toMatchObject({ method: 'PUT', body: undefined });
  });

  it('opens on the confirm when it comes back signed in from Google', async () => {
    auth.available = true;
    auth.finished = { kind: 'signed-in' };
    auth.session = SIGNED_IN;
    await open();
    expect(button('Share busy times')).toBeTruthy();
  });

  it('says on return that it is shared, and stops sharing', async () => {
    auth.available = true;
    auth.session = SIGNED_IN;
    server.sharedAt = '2026-10-09T12:00:00Z';
    await open();
    expect(screen.getByText('You’re sharing your calendar with this.')).toBeTruthy();

    fireEvent.click(button('Stop sharing'));
    await act(async () => {});
    expect(server.requests.at(-1)).toMatchObject({ method: 'DELETE', bearer: 'Bearer bearer-1' });
    expect(screen.getByText('Use Kairos?')).toBeTruthy();
  });

  it('asks to sign in again when the sign-in is refused', async () => {
    auth.available = true;
    auth.session = SIGNED_IN;
    server.freeBusyStatus = 401;
    await open();
    expect(auth.forgotten).toBe(1);
    expect(screen.getByText('Your sign-in has expired. Sign in again to share.')).toBeTruthy();
  });

  it('says the link has closed when sharing finds it closed', async () => {
    auth.available = true;
    auth.session = SIGNED_IN;
    server.freeBusyStatus = 410;
    await open();
    expect(
      screen.getByText('This link has closed. Ask whoever sent it for a new one.'),
    ).toBeTruthy();
  });

  it('says when sharing can’t reach Kairos, and keeps the sheet open', async () => {
    auth.available = true;
    auth.session = SIGNED_IN;
    await open();
    server.freeBusyStatus = 502;
    fireEvent.click(button('Share your calendar'));
    fireEvent.click(button('Share busy times'));
    await act(async () => {});
    expect(screen.getByText("Kairos can't be reached right now. Try again.")).toBeTruthy();
    expect(button('Share busy times')).toBeTruthy();
  });
});
