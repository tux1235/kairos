import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryEventStore, type ParticipantInput, type SeedCalendar } from '@kairos/db';
import { pushCalendar } from '../src/google-sync.js';
import { pushMicrosoftCalendar } from '../src/microsoft-sync.js';
import { pushCalDavCalendar } from '../src/caldav-sync.js';
import { CALDAV_NO_REPLY, GOOGLE_NO_PROPOSAL, pendingReplies } from '../src/reply.js';

// #486 (FR-8): an invitee's reply written in Kairos reaches the organiser through the provider.
// Each provider's push is run against its recorded answer: Google's events.patch (the attendee's
// copy, as returned), Graph's 202 for accept/tentativelyAccept/decline.
const ME = 'me@example.com';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const calendar = (provider_calendar_id: string) => ({
  id: 'cal-1',
  account_connection_id: 'conn-1',
  provider_calendar_id,
  name: 'Calendar',
  colour: '#3B82F6',
  writable: true,
  sync_token: null as string | null,
  pushed_at: null as string | null,
});

const invitees: ParticipantInput[] = [
  { email: 'boss@example.com', role: 'organiser', rsvp_status: 'accepted' },
  { email: ME, role: 'required', rsvp_status: 'needs_action' },
  { email: 'ana@example.com', role: 'optional', rsvp_status: 'tentative' },
];

/**
 * An invitation already synced (the event and its invitees older than the last push), then the
 * user's reply on the device: their own row's `rsvp_status`, and maybe a proposed time.
 */
async function invitation(
  source: SeedCalendar['source'],
  reply: Partial<ParticipantInput>,
  people: ParticipantInput[] = invitees,
) {
  const eventStore = createInMemoryEventStore(
    [
      {
        id: 'cal-1',
        owner_id: 'user-1',
        source,
        name: 'Calendar',
        colour: '#3B82F6',
        visible: true,
        writable: true,
        overlay: false,
      },
    ],
    [],
  );
  const created = await eventStore.createEvent({
    calendar_id: 'cal-1',
    title: 'Quarterly review',
    start_utc: '2026-10-20T08:00:00.000Z',
    end_utc: '2026-10-20T09:00:00.000Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    rrule: null,
    location: null,
    notes: null,
    url: null,
    busy_status: 'busy',
    alerts: [],
    alarm: false,
    colour: null,
    tags: [],
    provider_event_id: 'p-1',
    etag: '"e1"',
  });
  if (!created.ok) throw new Error('seed failed');
  await eventStore.setParticipants(created.value.id, people);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const pushedAt = new Date().toISOString();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await eventStore.setParticipants(
    created.value.id,
    people.map((p) => (p.email === ME ? { ...p, ...reply } : p)),
  );
  const self = async () =>
    (await eventStore.listParticipants([created.value.id])).find((p) => p.email === ME)!;
  return { eventStore, eventId: created.value.id, pushedAt, self };
}

describe('pendingReplies', () => {
  it('finds only the user’s own changed reply to someone else’s event', async () => {
    const { eventStore, eventId, pushedAt } = await invitation('google', {
      rsvp_status: 'declined',
    });
    const events = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
    });
    const participants = await eventStore.listParticipants([eventId]);
    expect(pendingReplies(events, participants, pushedAt, new Set(), ME)).toHaveLength(1);
    expect(
      pendingReplies(events, participants, pushedAt, new Set(), 'ME@EXAMPLE.COM'),
    ).toHaveLength(1);
    // Nobody to reply as, a reply older than the push, or one the same sync's pull wrote.
    expect(pendingReplies(events, participants, pushedAt, new Set(), null)).toEqual([]);
    expect(pendingReplies(events, participants, new Date().toISOString(), new Set(), ME)).toEqual(
      [],
    );
    expect(pendingReplies(events, participants, pushedAt, new Set([eventId]), ME)).toEqual([]);
  });

  it('sends nothing for the user’s own event, or before they have answered', async () => {
    const organised = await invitation('google', { rsvp_status: 'accepted' }, [
      { email: ME, role: 'organiser', rsvp_status: 'needs_action' },
      { email: 'ana@example.com', role: 'required', rsvp_status: 'needs_action' },
    ]);
    const events = await organised.eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
    });
    const people = await organised.eventStore.listParticipants([organised.eventId]);
    expect(pendingReplies(events, people, organised.pushedAt, new Set(), ME)).toEqual([]);

    const unanswered = await invitation('google', {
      rsvp_status: 'needs_action',
      proposed_start_utc: null,
    });
    const events2 = await unanswered.eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
    });
    const people2 = await unanswered.eventStore.listParticipants([unanswered.eventId]);
    expect(pendingReplies(events2, people2, unanswered.pushedAt, new Set(), ME)).toEqual([]);
  });
});

describe('Google: an invitee’s reply (#486)', () => {
  const patched = {
    id: 'p-1',
    etag: '"e2"',
    status: 'confirmed',
    summary: 'Quarterly review',
    start: { dateTime: '2026-10-20T10:00:00+02:00' },
    end: { dateTime: '2026-10-20T11:00:00+02:00' },
    attendees: [
      { email: 'boss@example.com', organizer: true, responseStatus: 'accepted' },
      { email: ME, self: true, responseStatus: 'declined' },
      { email: 'ana@example.com', optional: true, responseStatus: 'tentative' },
    ],
  };

  it('sends the user’s responseStatus on their copy, telling the organiser', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, patched));
    vi.stubGlobal('fetch', fetchMock);
    const { eventStore, pushedAt, self, eventId } = await invitation('google', {
      rsvp_status: 'declined',
    });

    const summary = await pushCalendar(
      'access-1',
      { ...calendar('primary'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      new Set(),
      ME,
    );
    expect(summary).toMatchObject({ pushed: 1, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/calendars/primary/events/p-1');
    expect(new URL(url).searchParams.get('sendUpdates')).toBe('all');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({
      attendees: [
        { email: 'boss@example.com', responseStatus: 'accepted' },
        { email: ME, responseStatus: 'declined' },
        { email: 'ana@example.com', optional: true, responseStatus: 'tentative' },
      ],
    });
    expect((await self()).reply_error ?? null).toBeNull();
    const [event] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
    });
    expect(event!.id).toBe(eventId);
    expect(event!.etag).toBe('"e2"');
  });

  it('says plainly that Google takes no proposed time, and sends the reply without it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, patched)));
    const { eventStore, pushedAt, self } = await invitation('google', {
      rsvp_status: 'tentative',
      proposed_start_utc: '2026-10-21T08:00:00.000Z',
      proposed_end_utc: '2026-10-21T09:00:00.000Z',
    });
    await pushCalendar(
      'access-1',
      { ...calendar('primary'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      new Set(),
      ME,
    );
    expect((await self()).reply_error).toBe(GOOGLE_NO_PROPOSAL);
  });

  it('records a refused reply on the user’s row instead of dropping it (NFR-9)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(403, {
          error: { code: 403, message: 'Forbidden', errors: [{ reason: 'forbidden' }] },
        }),
      ),
    );
    const { eventStore, pushedAt, self } = await invitation('google', { rsvp_status: 'accepted' });
    const summary = await pushCalendar(
      'access-1',
      { ...calendar('primary'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      new Set(),
      ME,
    );
    expect(summary.failed).toBe(1);
    expect((await self()).reply_error).toMatch(/403/);
  });
});

describe('Outlook: an invitee’s reply (#486)', () => {
  it('declines with a proposed new time, which Outlook sends as a counter-proposal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    const { eventStore, pushedAt, self } = await invitation('microsoft', {
      rsvp_status: 'declined',
      proposed_start_utc: '2026-10-21T08:00:00.000Z',
      proposed_end_utc: '2026-10-21T09:00:00.000Z',
    });
    const summary = await pushMicrosoftCalendar(
      'access-1',
      { ...calendar('outlook-cal'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      ME,
    );
    expect(summary).toMatchObject({ pushed: 1, failed: 0 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.microsoft.com/v1.0/me/events/p-1/decline');
    expect(JSON.parse(init.body as string)).toEqual({
      sendResponse: true,
      proposedNewTime: {
        start: { dateTime: '2026-10-21T08:00:00.000', timeZone: 'UTC' },
        end: { dateTime: '2026-10-21T09:00:00.000', timeZone: 'UTC' },
      },
    });
    expect((await self()).reply_error ?? null).toBeNull();
  });

  it('accepts without the proposed time, and says why', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    const { eventStore, pushedAt, self } = await invitation('microsoft', {
      rsvp_status: 'accepted',
      proposed_start_utc: '2026-10-21T08:00:00.000Z',
      proposed_end_utc: '2026-10-21T09:00:00.000Z',
    });
    await pushMicrosoftCalendar(
      'access-1',
      { ...calendar('outlook-cal'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      ME,
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url.endsWith('/me/events/p-1/accept')).toBe(true);
    expect(JSON.parse(init.body as string)).toEqual({ sendResponse: true });
    expect((await self()).reply_error).toMatch(/only with Maybe or Decline/);
  });

  it('records what Graph refused', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(400, {
          error: { code: 'ErrorInvalidRequest', message: 'Your request can’t be completed.' },
        }),
      ),
    );
    const { eventStore, pushedAt, self } = await invitation('microsoft', {
      rsvp_status: 'tentative',
    });
    const summary = await pushMicrosoftCalendar(
      'access-1',
      { ...calendar('outlook-cal'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      ME,
    );
    expect(summary.failed).toBe(1);
    expect((await self()).reply_error).toMatch(/Microsoft tentativelyAccept: 400/);
  });
});

describe('iCloud: an invitee’s reply (#486)', () => {
  it('says plainly that the reply was not sent', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { eventStore, pushedAt, self } = await invitation('caldav', { rsvp_status: 'accepted' });
    await pushCalDavCalendar(
      { username: ME, password: 'app-password' },
      { ...calendar('https://caldav.icloud.com/1/calendars/work/'), pushed_at: pushedAt },
      eventStore,
      vi.fn(),
      new Set(),
      undefined,
      undefined,
      ME,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await self()).reply_error).toBe(CALDAV_NO_REPLY);
  });
});
