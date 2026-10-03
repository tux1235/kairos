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
  saved: { respondent_label: string; slots: string } | null;
  requests: { method: string; path: string; body?: unknown }[];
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
      });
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
  server = { linkStatus: 200, sendStatus: 201, saved: null, requests: [] };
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
const lastBody = () => server.requests.at(-1)!.body as { respondent_label: string; slots: string };

describe('the availability link', () => {
  it("shows the job, its days and the window as a grid of the viewer's times", async () => {
    await open();
    expect(screen.getByText('Exam week')).toBeTruthy();
    expect(
      screen.getByText("Tap the times you're busy. Everything else counts as free."),
    ).toBeTruthy();
    expect(button(/^Monday 7 October, 09:00 to 09:30, free$/)).toBeTruthy();
    expect(button(/^Tuesday 8 October, 09:30 to 10:00, free$/)).toBeTruthy();
    // Same zone as the job: nothing to explain.
    expect(screen.queryByText(/Times are in your zone/)).toBeNull();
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
