import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type * as KairosIntegrations from '@kairos/integrations';

// #294: subscribing used to write every one of the feed's events before answering, which held
// the client's sheet for up to two minutes on a real feed. The calendar is answered as soon as it
// exists; its events follow. Here the fill never finishes, and the answer must come anyway.
const refreshIcsFeed = vi.fn();

vi.mock('@kairos/integrations', async (importOriginal) => {
  const actual = await importOriginal<typeof KairosIntegrations>();
  return { ...actual, refreshIcsFeed };
});

const { buildApp } = await import('../src/app.js');
const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });

const feed = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Bank holidays', 'END:VCALENDAR'].join(
  '\r\n',
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

afterAll(async () => {
  await app.close();
});

describe('POST /v1/calendars/subscriptions answers before the events are written (#294)', () => {
  it('answers 201 with the calendar while the fill is still running', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(feed, { status: 200 })));
    refreshIcsFeed.mockReturnValue(new Promise(() => {}));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'https://holidays.example/bank.ics' },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({ name: 'Bank holidays', source: 'ics' });
    // Filled from the body already fetched, not a second request to the feed.
    expect(refreshIcsFeed).toHaveBeenCalledOnce();
    expect(refreshIcsFeed.mock.calls[0]![3]).toMatchObject({ status: 'ok', body: feed });
  });

  it('still answers 201 when the fill fails, leaving the feed to the next sweep', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(feed, { status: 200 })));
    refreshIcsFeed.mockRejectedValue(new Error('database went away'));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/calendars/subscriptions',
      payload: { url: 'https://holidays.example/bank.ics', name: 'Fails later' },
    });

    expect(response.statusCode).toBe(201);
  });
});
