import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryEventStore, type SeedCalendar } from '@kairos/db';
import {
  isReadOnlyForApps,
  isSingleOccurrenceException,
  mapGoogleEventToInput,
  mapStoredEventToGoogleWrite,
  pullCalendar,
  pushCalendar,
  type PullSummary,
  type PushSummary,
} from '../src/google-sync.js';
import type { GoogleEvent } from '../src/google-client.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const CAL_TZ = 'Europe/Zagreb';

const syncCalendar = {
  id: 'cal-1',
  account_connection_id: 'conn-1',
  provider_calendar_id: 'primary',
  name: 'Work',
  colour: '#10B981',
  writable: true,
  sync_token: null as string | null,
  pushed_at: null as string | null,
};

const seedCalendars: SeedCalendar[] = [
  {
    id: 'cal-1',
    owner_id: 'user-1',
    source: 'google',
    name: 'Work',
    colour: '#10B981',
    visible: true,
    writable: true,
    overlay: false,
  },
];

const timedGoogleEvent: GoogleEvent = {
  id: 'g-1',
  iCalUID: 'g-1@google.com',
  etag: '"etag-1"',
  status: 'confirmed',
  summary: 'Standup',
  location: 'Room 1',
  description: 'Daily sync',
  start: { dateTime: '2026-09-18T09:00:00+02:00', timeZone: CAL_TZ },
  end: { dateTime: '2026-09-18T09:15:00+02:00', timeZone: CAL_TZ },
};

const allDayGoogleEvent: GoogleEvent = {
  id: 'g-2',
  iCalUID: 'g-2@google.com',
  etag: '"etag-2"',
  status: 'confirmed',
  summary: 'Public holiday',
  start: { date: '2026-11-01' },
  end: { date: '2026-11-02' },
};

describe('mapGoogleEventToInput', () => {
  it('maps a timed event, transparency opaque as busy', () => {
    const input = mapGoogleEventToInput(timedGoogleEvent, 'cal-1', CAL_TZ);
    expect(input).toMatchObject({
      calendar_id: 'cal-1',
      title: 'Standup',
      location: 'Room 1',
      notes: 'Daily sync',
      all_day: false,
      busy_status: 'busy',
      uid: 'g-1@google.com',
      rrule: null,
    });
    expect(input.start_utc).toBe('2026-09-18T07:00:00.000Z');
  });

  it('maps transparency: transparent to free', () => {
    const input = mapGoogleEventToInput(
      { ...timedGoogleEvent, transparency: 'transparent' },
      'cal-1',
      CAL_TZ,
    );
    expect(input.busy_status).toBe('free');
  });

  it('reads a bare date as local midnight in the calendar zone (ADR-008)', () => {
    const input = mapGoogleEventToInput(allDayGoogleEvent, 'cal-1', CAL_TZ);
    expect(input.all_day).toBe(true);
    expect(input.tz).toBe(CAL_TZ);
    // 1 Nov 2026 in Europe/Zagreb is CET (+1): local midnight is 31 Oct 23:00Z.
    expect(input.start_utc).toBe('2026-10-31T23:00:00.000Z');
    expect(input.end_utc).toBe('2026-11-01T23:00:00.000Z');
  });

  it('takes the first RRULE line and ignores EXRULE/RDATE', () => {
    const input = mapGoogleEventToInput(
      {
        ...timedGoogleEvent,
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE:20261005T090000Z'],
      },
      'cal-1',
      CAL_TZ,
    );
    expect(input.rrule).toBe('FREQ=WEEKLY;BYDAY=MO');
  });

  it('defaults a missing summary to an empty title', () => {
    const input = mapGoogleEventToInput(
      { ...timedGoogleEvent, summary: undefined },
      'cal-1',
      CAL_TZ,
    );
    expect(input.title).toBe('');
  });
});

describe('mapStoredEventToGoogleWrite', () => {
  it('maps a timed event back with its own tz', () => {
    const write = mapStoredEventToGoogleWrite({
      id: 'ev-1',
      calendar_id: 'cal-1',
      title: 'Standup',
      start_utc: '2026-09-18T07:00:00.000Z',
      end_utc: '2026-09-18T07:15:00.000Z',
      tz: CAL_TZ,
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
    });
    expect(write.start).toEqual({ dateTime: '2026-09-18T07:00:00.000Z', timeZone: CAL_TZ });
    expect(write.transparency).toBe('opaque');
  });

  it('writes an all-day event as a bare date in its own tz', () => {
    const write = mapStoredEventToGoogleWrite({
      id: 'ev-2',
      calendar_id: 'cal-1',
      title: 'Holiday',
      start_utc: '2026-10-31T23:00:00.000Z',
      end_utc: '2026-11-01T23:00:00.000Z',
      tz: CAL_TZ,
      all_day: true,
      rrule: null,
      location: null,
      notes: null,
      url: null,
      busy_status: 'free',
      alerts: [],
      alarm: false,
      colour: null,
      tags: [],
    });
    expect(write.start).toEqual({ date: '2026-11-01' });
    expect(write.end).toEqual({ date: '2026-11-02' });
    expect(write.transparency).toBe('transparent');
  });
});

describe('isSingleOccurrenceException', () => {
  it('is true only when recurringEventId is set', () => {
    expect(isSingleOccurrenceException(timedGoogleEvent)).toBe(false);
    expect(isSingleOccurrenceException({ ...timedGoogleEvent, recurringEventId: 'g-0' })).toBe(
      true,
    );
  });
});

describe('isReadOnlyForApps', () => {
  it('is true for fromGmail and birthday, false for a normal or default event', () => {
    expect(isReadOnlyForApps(timedGoogleEvent)).toBe(false);
    expect(isReadOnlyForApps({ ...timedGoogleEvent, eventType: 'default' })).toBe(false);
    expect(isReadOnlyForApps({ ...timedGoogleEvent, eventType: 'fromGmail' })).toBe(true);
    expect(isReadOnlyForApps({ ...timedGoogleEvent, eventType: 'birthday' })).toBe(true);
  });
});

describe('pullCalendar', () => {
  it('creates local rows for new masters and persists the sync token', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-1' }),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onSyncToken = vi.fn().mockResolvedValue(undefined);

    const summary = await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, onSyncToken);
    expect(summary).toEqual<PullSummary>({
      created: 1,
      updated: 0,
      deleted: 0,
      skippedInstances: 0,
      exceptions: 0,
      providerWon: 0,
      readOnlyProviderEventIds: new Set(),
      pulledIds: expect.any(Set),
    });
    expect(onSyncToken).toHaveBeenCalledWith('sync-1');

    const events = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      title: 'Standup',
      uid: 'g-1@google.com',
      provider_event_id: 'g-1',
      etag: '"etag-1"',
    });
  });

  it('skips a single-occurrence exception rather than mapping it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          items: [{ ...timedGoogleEvent, id: 'g-instance', recurringEventId: 'g-1' }],
          nextSyncToken: 'sync-1',
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const summary = await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    expect(summary).toEqual<PullSummary>({
      created: 0,
      updated: 0,
      deleted: 0,
      skippedInstances: 1,
      exceptions: 0,
      providerWon: 0,
      readOnlyProviderEventIds: new Set(),
      pulledIds: expect.any(Set),
    });
  });

  it('updates the linked local row on a second sync of the same event', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-1' }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [{ ...timedGoogleEvent, summary: 'Standup (renamed)', etag: '"etag-2"' }],
          nextSyncToken: 'sync-2',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    // Mirrors app.ts seeding pushed_at right after the first pull (#215): nothing local has
    // changed since, so the second pull's update is an ordinary remote change, not a conflict.
    const pushedAt = new Date().toISOString();
    const second = await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 'sync-1', pushed_at: pushedAt },
      CAL_TZ,
      eventStore,
      vi.fn(),
    );
    expect(second).toEqual<PullSummary>({
      created: 0,
      updated: 1,
      deleted: 0,
      skippedInstances: 0,
      exceptions: 0,
      providerWon: 0,
      readOnlyProviderEventIds: new Set(),
      pulledIds: expect.any(Set),
    });

    const events = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.title).toBe('Standup (renamed)');
    expect(events[0]!.etag).toBe('"etag-2"');
  });

  it('records a provider win when the pull is about to overwrite a row edited locally since pushed_at (#253)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-1' }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [{ ...timedGoogleEvent, summary: 'Standup (from Google)', etag: '"etag-2"' }],
          nextSyncToken: 'sync-2',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    // A controlled clock, not the real one (#220's lesson): `needsPush` compares millisecond
    // timestamps, and a real clock can legitimately stamp `pushedAt` and the local edit in the
    // same millisecond, making the test flaky rather than wrong.
    let clock = Date.parse('2026-09-18T06:00:00.000Z');
    const now = () => new Date(clock);
    const eventStore = createInMemoryEventStore(seedCalendars, [], now);

    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    clock += 1000;
    const pushedAt = new Date(clock).toISOString();
    const [linked] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    // The local edit lands after pushed_at — exactly what a rename in Kairos between two syncs
    // looks like — and is never pushed before the next pull runs.
    clock += 1000;
    await eventStore.updateEvent(linked!.id, { title: 'Standup (from Kairos)' });

    const onProviderWon = vi.fn().mockResolvedValue(undefined);
    const second = await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 'sync-1', pushed_at: pushedAt },
      CAL_TZ,
      eventStore,
      vi.fn(),
      onProviderWon,
    );

    expect(second).toEqual<PullSummary>({
      created: 0,
      updated: 1,
      deleted: 0,
      skippedInstances: 0,
      exceptions: 0,
      providerWon: 1,
      readOnlyProviderEventIds: new Set(),
      pulledIds: expect.any(Set),
    });
    expect(onProviderWon).toHaveBeenCalledWith(linked!.id);
    expect(onProviderWon).toHaveBeenCalledTimes(1);

    // The provider's version is what ends up on the row — the agreed rule (SSD §6.6) — and this
    // is the case the 412 path in pushCalendar never sees, because pull already overwrote it.
    const [after] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(after!.title).toBe('Standup (from Google)');
  });

  it('adopts a local row sharing a uid (an earlier ICS import) instead of duplicating it', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-1' }),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-imported',
        calendar_id: 'cal-1',
        title: 'Standup (from ICS)',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    // The in-memory store's seed path doesn't carry uid — patch it on directly to simulate an
    // earlier ICS import that already set it (ADR-009 decision 2).
    await eventStore.updateEvent('local-imported', { uid: 'g-1@google.com' });

    const summary = await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    expect(summary).toEqual<PullSummary>({
      created: 0,
      updated: 1,
      deleted: 0,
      skippedInstances: 0,
      exceptions: 0,
      providerWon: 0,
      readOnlyProviderEventIds: new Set(),
      pulledIds: expect.any(Set),
    });

    const events = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.id).toBe('local-imported');
    expect(events[0]!.provider_event_id).toBe('g-1');
    expect(events[0]!.title).toBe('Standup');
  });

  it('deletes the local row when a linked event comes back cancelled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-1' }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [{ ...timedGoogleEvent, status: 'cancelled' as const }],
          nextSyncToken: 'sync-2',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    const second = await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 'sync-1' },
      CAL_TZ,
      eventStore,
      vi.fn(),
    );
    expect(second).toEqual<PullSummary>({
      created: 0,
      updated: 0,
      deleted: 1,
      skippedInstances: 0,
      exceptions: 0,
      providerWon: 0,
      readOnlyProviderEventIds: new Set(),
      pulledIds: expect.any(Set),
    });
    const events = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(events).toHaveLength(0);
  });

  it('falls back to a full sync when the stored sync token has expired (410)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 410 }))
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-fresh' }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onSyncToken = vi.fn().mockResolvedValue(undefined);

    const summary = await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 'stale' },
      CAL_TZ,
      eventStore,
      onSyncToken,
    );
    expect(summary.created).toBe(1);
    expect(onSyncToken).toHaveBeenCalledWith('sync-fresh');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('collects a Gmail-derived or birthday master as read-only rather than skipping it (#215)', async () => {
    const gmailEvent: GoogleEvent = {
      ...timedGoogleEvent,
      id: 'g-gmail',
      iCalUID: 'g-gmail@google.com',
      eventType: 'fromGmail',
    };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { items: [gmailEvent, timedGoogleEvent], nextSyncToken: 'sync-1' }),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    const summary = await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    expect(summary.created).toBe(2);
    expect(summary.readOnlyProviderEventIds).toEqual(new Set(['g-gmail']));
  });

  // #798: each `calendar` write is a PowerSync operation on every device the owner has.
  it('writes no sync token when an incremental sync brings nothing new (#798)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(200, { items: [], nextSyncToken: 'sync-2' })),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onSyncToken = vi.fn().mockResolvedValue(undefined);

    const summary = await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 'sync-1' },
      CAL_TZ,
      eventStore,
      onSyncToken,
    );
    expect(summary).toMatchObject({ created: 0, updated: 0, deleted: 0, exceptions: 0 });
    expect(summary.pulledIds.size).toBe(0);
    expect(onSyncToken).not.toHaveBeenCalled();
  });

  it('does not rewrite a sync token Google handed back unchanged (#798)', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 'sync-1' }),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onSyncToken = vi.fn().mockResolvedValue(undefined);

    await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 'sync-1' },
      CAL_TZ,
      eventStore,
      onSyncToken,
    );
    expect(onSyncToken).not.toHaveBeenCalled();
  });
});

describe('pushCalendar', () => {
  it('does nothing for a read-only mirrored calendar', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const summary = await pushCalendar(
      'access-1',
      { ...syncCalendar, writable: false },
      eventStore,
      vi.fn(),
    );
    expect(summary).toEqual<PushSummary>({
      pushed: 0,
      providerWon: 0,
      skippedReadOnly: 0,
      failed: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('inserts a brand-new local event and adopts the id/uid/etag Google assigns', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, timedGoogleEvent)));
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-new',
        calendar_id: 'cal-1',
        title: 'New locally',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    const onPushed = vi.fn().mockResolvedValue(undefined);

    const summary = await pushCalendar('access-1', syncCalendar, eventStore, onPushed);
    expect(summary).toEqual<PushSummary>({
      pushed: 1,
      providerWon: 0,
      skippedReadOnly: 0,
      failed: 0,
    });
    expect(onPushed).toHaveBeenCalled();

    const [event] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(event).toMatchObject({
      provider_event_id: 'g-1',
      uid: 'g-1@google.com',
      etag: '"etag-1"',
    });
  });

  it('patches an already-linked event with If-Match, storing the new etag', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { ...timedGoogleEvent, etag: '"etag-new"' }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-linked',
        calendar_id: 'cal-1',
        title: 'Already synced',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    await eventStore.updateEvent('local-linked', { provider_event_id: 'g-1', etag: '"etag-old"' });

    const summary = await pushCalendar('access-1', syncCalendar, eventStore, vi.fn());
    expect(summary).toEqual<PushSummary>({
      pushed: 1,
      providerWon: 0,
      skippedReadOnly: 0,
      failed: 0,
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['if-match']).toBe('"etag-old"');

    const [event] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(event!.etag).toBe('"etag-new"');
  });

  it('on a 412, pulls the provider copy fresh and overwrites the local row (provider wins)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 412 }))
      .mockResolvedValueOnce(jsonResponse(200, { ...timedGoogleEvent, summary: 'Provider won' }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-linked',
        calendar_id: 'cal-1',
        title: 'Stale local title',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    await eventStore.updateEvent('local-linked', { provider_event_id: 'g-1', etag: '"etag-old"' });

    // #210/ADR-012: the caller's chance to persist the win somewhere the client can read.
    const onProviderWon = vi.fn().mockResolvedValue(undefined);
    const summary = await pushCalendar(
      'access-1',
      syncCalendar,
      eventStore,
      vi.fn(),
      undefined,
      undefined,
      onProviderWon,
    );
    expect(summary).toEqual<PushSummary>({
      pushed: 0,
      providerWon: 1,
      skippedReadOnly: 0,
      failed: 0,
    });
    expect(onProviderWon).toHaveBeenCalledWith('local-linked');

    const [event] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    expect(event!.title).toBe('Provider won');
  });

  it('providerWon does not throw when onProviderWon is omitted', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 412 }))
      .mockResolvedValueOnce(jsonResponse(200, timedGoogleEvent));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-linked',
        calendar_id: 'cal-1',
        title: 'Stale local title',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    await eventStore.updateEvent('local-linked', { provider_event_id: 'g-1', etag: '"etag-old"' });

    await expect(
      pushCalendar('access-1', syncCalendar, eventStore, vi.fn()),
    ).resolves.toMatchObject({ providerWon: 1 });
  });

  it('leaves an event untouched when it has not changed since the last push sweep', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    // Every write this store sees is stamped '2020-01-01' (simulating 0007's trigger) — well
    // before the calendar's own pushed_at, so nothing here should look locally-changed.
    const eventStore = createInMemoryEventStore(
      seedCalendars,
      [
        {
          id: 'local-unchanged',
          calendar_id: 'cal-1',
          title: 'Unchanged',
          start_utc: '2026-09-18T07:00:00.000Z',
          end_utc: '2026-09-18T07:15:00.000Z',
          tz: CAL_TZ,
          all_day: false,
          rrule: null,
          location: null,
          busy_status: 'busy',
        },
      ],
      () => new Date('2020-01-01T00:00:00.000Z'),
    );
    await eventStore.updateEvent('local-unchanged', { provider_event_id: 'g-1', etag: '"etag-1"' });

    const summary = await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: '2026-01-01T00:00:00.000Z' },
      eventStore,
      vi.fn(),
    );
    expect(summary).toEqual<PushSummary>({
      pushed: 0,
      providerWon: 0,
      skippedReadOnly: 0,
      failed: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('skips a read-only-for-apps event without attempting to patch it (#215)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-from-gmail',
        calendar_id: 'cal-1',
        title: 'Flight to Vienna',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    await eventStore.updateEvent('local-from-gmail', {
      provider_event_id: 'g-gmail',
      etag: '"etag-1"',
    });

    const summary = await pushCalendar(
      'access-1',
      syncCalendar,
      eventStore,
      vi.fn(),
      new Set(['g-gmail']),
    );
    expect(summary).toEqual<PushSummary>({
      pushed: 0,
      providerWon: 0,
      skippedReadOnly: 1,
      failed: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs and counts a refused event rather than throwing, and still pushes the rest (#215)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Bad Request' }), { status: 400 }),
      )
      .mockResolvedValueOnce(jsonResponse(200, timedGoogleEvent));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const eventStore = createInMemoryEventStore(seedCalendars, [
      {
        id: 'local-refused',
        calendar_id: 'cal-1',
        title: 'Refused',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
      {
        id: 'local-fine',
        calendar_id: 'cal-1',
        title: 'New locally',
        start_utc: '2026-09-18T07:00:00.000Z',
        end_utc: '2026-09-18T07:15:00.000Z',
        tz: CAL_TZ,
        all_day: false,
        rrule: null,
        location: null,
        busy_status: 'busy',
      },
    ]);
    await eventStore.updateEvent('local-refused', { provider_event_id: 'g-refused', etag: '"e"' });

    const onPushed = vi.fn().mockResolvedValue(undefined);
    const summary = await pushCalendar('access-1', syncCalendar, eventStore, onPushed);
    expect(summary).toEqual<PushSummary>({
      pushed: 1,
      providerWon: 0,
      skippedReadOnly: 0,
      failed: 1,
    });
    expect(onPushed).toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('local-refused'));
    vi.restoreAllMocks();
  });

  it('leaves pushed_at alone when nothing changed and nothing was pulled (#798)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const onPushed = vi.fn().mockResolvedValue(undefined);

    await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: new Date(Date.now() - 60_000).toISOString() },
      eventStore,
      onPushed,
    );
    expect(onPushed).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// #205: a Google single-occurrence exception (an instance carrying `recurringEventId`) maps onto
// the local series' `event_exception` row, keyed by `originalStartTime` (RECURRENCE-ID).
describe('single-occurrence exceptions (#205)', () => {
  const weeklyMaster: GoogleEvent = {
    ...timedGoogleEvent,
    id: 'g-series',
    iCalUID: 'g-series@google.com',
    recurrence: ['RRULE:FREQ=WEEKLY'],
  };
  const secondWeek = { dateTime: '2026-09-25T09:00:00+02:00', timeZone: CAL_TZ };
  const movedInstance: GoogleEvent = {
    ...timedGoogleEvent,
    id: 'g-series_20260925T070000Z',
    etag: '"etag-instance"',
    recurringEventId: 'g-series',
    originalStartTime: secondWeek,
    summary: 'Standup (moved)',
    start: { dateTime: '2026-09-25T11:00:00+02:00', timeZone: CAL_TZ },
    end: { dateTime: '2026-09-25T11:15:00+02:00', timeZone: CAL_TZ },
  };
  const cancelledInstance: GoogleEvent = {
    id: 'g-series_20261002T070000Z',
    iCalUID: 'g-series@google.com',
    etag: '"etag-cancelled"',
    status: 'cancelled',
    recurringEventId: 'g-series',
    originalStartTime: { dateTime: '2026-10-02T09:00:00+02:00', timeZone: CAL_TZ },
    start: { dateTime: '2026-10-02T09:00:00+02:00', timeZone: CAL_TZ },
    end: { dateTime: '2026-10-02T09:15:00+02:00', timeZone: CAL_TZ },
  };

  async function seriesIds(eventStore: ReturnType<typeof createInMemoryEventStore>) {
    const events = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    return events.map((event) => event.id);
  }

  async function linkedSeries(eventStore: ReturnType<typeof createInMemoryEventStore>) {
    const master = await eventStore.createEvent({
      ...mapGoogleEventToInput(weeklyMaster, 'cal-1', CAL_TZ),
      provider_event_id: 'g-series',
      etag: '"etag-series"',
      colour: null,
      tags: [],
    });
    if (!master.ok) throw new Error('seed failed');
    return master.value.id;
  }

  const aMinuteAgo = () => new Date(Date.now() - 60_000).toISOString();

  it('pulls a moved and a cancelled occurrence onto the series as exceptions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          items: [weeklyMaster, movedInstance, cancelledInstance],
          nextSyncToken: 'sync-1',
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const summary = await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    expect(summary).toMatchObject({ created: 1, skippedInstances: 0, exceptions: 2 });

    const exceptions = await eventStore.listExceptions(await seriesIds(eventStore));
    const moved = exceptions.find((row) => !row.cancelled);
    expect(moved).toMatchObject({
      recurrence_id: '2026-09-25T07:00:00.000Z',
      provider_event_id: 'g-series_20260925T070000Z',
      etag: '"etag-instance"',
      override_payload: {
        title: 'Standup (moved)',
        start_utc: '2026-09-25T09:00:00.000Z',
        end_utc: '2026-09-25T09:15:00.000Z',
      },
    });
    // Only the fields that differ from the series (ADR-008 decision 3) — location is inherited.
    expect(moved!.override_payload).not.toHaveProperty('location');
    expect(exceptions.find((row) => row.cancelled)).toMatchObject({
      recurrence_id: '2026-10-02T07:00:00.000Z',
      override_payload: null,
    });
  });

  it('stores nothing for an instance that differs from its series in nothing Kairos keeps', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          items: [
            weeklyMaster,
            {
              ...movedInstance,
              summary: weeklyMaster.summary,
              start: secondWeek,
              end: { dateTime: '2026-09-25T09:15:00+02:00', timeZone: CAL_TZ },
            },
          ],
          nextSyncToken: 'sync-1',
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    expect(await eventStore.listExceptions(await seriesIds(eventStore))).toEqual([]);
  });

  it('pushes a local override: finds the instance by originalStart, then patches it with If-Match', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { items: [{ ...movedInstance, etag: '"e1"' }] }))
      .mockResolvedValueOnce(jsonResponse(200, { ...movedInstance, etag: '"e2"' }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const masterId = await linkedSeries(eventStore);
    await eventStore.upsertException({
      event_id: masterId,
      recurrence_id: '2026-09-25T07:00:00.000Z',
      cancelled: false,
      override_payload: { title: 'Moved in Kairos', start_utc: '2026-09-25T09:00:00.000Z' },
    });

    const summary = await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: aMinuteAgo() },
      eventStore,
      vi.fn(),
      undefined,
      undefined,
      undefined,
      new Set([masterId]),
    );
    expect(summary.pushed).toBe(1);

    const [instancesUrl] = fetchMock.mock.calls[0] as [string];
    expect(instancesUrl).toContain('/events/g-series/instances');
    expect(new URL(instancesUrl).searchParams.get('originalStart')).toBe(
      '2026-09-25T07:00:00.000Z',
    );
    const [patchUrl, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(patchUrl).toContain('/events/g-series_20260925T070000Z');
    expect((init.headers as Record<string, string>)['if-match']).toBe('"e1"');
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({
      summary: 'Moved in Kairos',
      start: { dateTime: '2026-09-25T09:00:00.000Z', timeZone: CAL_TZ },
      // The series' own 15 minutes, carried over to the moved start.
      end: { dateTime: '2026-09-25T09:15:00.000Z', timeZone: CAL_TZ },
    });
    expect(body).not.toHaveProperty('recurrence');

    const [stored] = await eventStore.listExceptions([masterId]);
    expect(stored).toMatchObject({ provider_event_id: 'g-series_20260925T070000Z', etag: '"e2"' });
  });

  it('pushes a local cancellation as status cancelled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, cancelledInstance));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const masterId = await linkedSeries(eventStore);
    await eventStore.upsertException({
      event_id: masterId,
      recurrence_id: '2026-10-02T07:00:00.000Z',
      cancelled: true,
      override_payload: null,
      provider_event_id: 'g-series_20261002T070000Z',
      etag: '"etag-old"',
    });

    await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: aMinuteAgo() },
      eventStore,
      vi.fn(),
      undefined,
      undefined,
      undefined,
      new Set([masterId]),
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/events/g-series_20261002T070000Z');
    expect(JSON.parse(init.body as string)).toEqual({ status: 'cancelled' });
  });

  it('on a 412 for an occurrence, the provider wins and the win is recorded against the series', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 412 }))
      .mockResolvedValueOnce(jsonResponse(200, { ...movedInstance, summary: 'Google won' }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const masterId = await linkedSeries(eventStore);
    await eventStore.upsertException({
      event_id: masterId,
      recurrence_id: '2026-09-25T07:00:00.000Z',
      cancelled: false,
      override_payload: { title: 'Kairos lost' },
      provider_event_id: 'g-series_20260925T070000Z',
      etag: '"stale"',
    });
    const onProviderWon = vi.fn().mockResolvedValue(undefined);

    const summary = await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: aMinuteAgo() },
      eventStore,
      vi.fn(),
      undefined,
      undefined,
      onProviderWon,
      new Set([masterId]),
    );
    expect(summary.providerWon).toBe(1);
    expect(onProviderWon).toHaveBeenCalledWith(masterId);
    const [stored] = await eventStore.listExceptions([masterId]);
    expect(stored!.override_payload).toMatchObject({ title: 'Google won' });
  });
});

// A row the pull just wrote is newer than `pushed_at`, so without this the same sync would patch
// it straight back to Google, which reports that patch as a change on the next pull, and so on.
describe('push skips what the same sync just pulled', () => {
  it('does not patch a row the pull wrote', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 's-1' })),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const pulled = await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    expect(pulled.pulledIds.size).toBe(1);

    const pushFetch = vi.fn();
    vi.stubGlobal('fetch', pushFetch);
    const onPushed = vi.fn().mockResolvedValue(undefined);
    const summary = await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: new Date(Date.now() - 60_000).toISOString() },
      eventStore,
      onPushed,
      pulled.readOnlyProviderEventIds,
      undefined,
      undefined,
      pulled.pulledIds,
    );
    expect(summary.pushed).toBe(0);
    expect(pushFetch).not.toHaveBeenCalled();
    // #798: pushed_at still moves past what was pulled, or the next sweep pushes it back.
    expect(onPushed).toHaveBeenCalled();
  });
});

// #161 (FR-8), decided 2026-09-24: invitations travel through provider sync. An invitee on an
// event in a writable Google calendar goes up as an attendee with `sendUpdates=all`, so Google
// sends the iTIP REQUEST (and later updates and cancellations, SEQUENCE and all); an attendee's
// reply comes back on the pull as `participant.rsvp_status`.
describe('invitations through provider sync (#161)', () => {
  const invited: GoogleEvent = {
    ...timedGoogleEvent,
    attendees: [
      { email: 'me@gmail.com', organizer: true, self: true, responseStatus: 'accepted' },
      { email: 'ana@example.com', responseStatus: 'needsAction' },
      { email: 'ivo@example.com', optional: true, responseStatus: 'tentative' },
    ],
  };

  async function eventId(eventStore: ReturnType<typeof createInMemoryEventStore>) {
    const [event] = await eventStore.listEvents({
      from: '2026-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
      calendarId: 'cal-1',
    });
    return event!.id;
  }

  it("pulls a Google event's attendees as participants, and a reply as the new rsvp_status", async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { items: [invited], nextSyncToken: 's-1' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            items: [
              {
                ...invited,
                etag: '"etag-2"',
                attendees: invited.attendees!.map((a) =>
                  a.email === 'ana@example.com' ? { ...a, responseStatus: 'declined' } : a,
                ),
              },
            ],
            nextSyncToken: 's-2',
          }),
        ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);

    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    const id = await eventId(eventStore);
    expect(
      (await eventStore.listParticipants([id])).map((p) => [p.email, p.role, p.rsvp_status]),
    ).toEqual([
      ['me@gmail.com', 'organiser', 'accepted'],
      ['ana@example.com', 'required', 'needs_action'],
      ['ivo@example.com', 'optional', 'tentative'],
    ]);

    await pullCalendar(
      'access-1',
      { ...syncCalendar, sync_token: 's-1', pushed_at: new Date().toISOString() },
      CAL_TZ,
      eventStore,
      vi.fn(),
    );
    const ana = (await eventStore.listParticipants([id])).find(
      (p) => p.email === 'ana@example.com',
    );
    expect(ana!.rsvp_status).toBe('declined');
  });

  it('pushes a newly invited address as an attendee with sendUpdates=all', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ...invited, etag: '"e2"' }));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    const created = await eventStore.createEvent({
      ...mapGoogleEventToInput(timedGoogleEvent, 'cal-1', CAL_TZ),
      provider_event_id: 'g-1',
      etag: '"e1"',
      colour: null,
      tags: [],
    });
    if (!created.ok) throw new Error('seed failed');
    const pushedAt = new Date().toISOString();
    // The event itself is unchanged since the last push; only an invitation was added after it.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await eventStore.setParticipants(created.value.id, [
      { email: 'ana@example.com', role: 'required', rsvp_status: 'needs_action' },
      { email: 'ivo@example.com', role: 'optional', rsvp_status: 'needs_action' },
    ]);

    const summary = await pushCalendar(
      'access-1',
      { ...syncCalendar, pushed_at: pushedAt },
      eventStore,
      vi.fn(),
    );
    expect(summary.pushed).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).searchParams.get('sendUpdates')).toBe('all');
    expect(JSON.parse(init.body as string).attendees).toEqual([
      { email: 'ana@example.com' },
      { email: 'ivo@example.com', optional: true },
    ]);
  });

  it('sends no attendees and no sendUpdates for an event nobody is invited to', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, timedGoogleEvent));
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await eventStore.createEvent({
      ...mapGoogleEventToInput(timedGoogleEvent, 'cal-1', CAL_TZ),
      provider_event_id: 'g-1',
      colour: null,
      tags: [],
    });

    await pushCalendar('access-1', syncCalendar, eventStore, vi.fn());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).searchParams.has('sendUpdates')).toBe(false);
    expect(JSON.parse(init.body as string)).not.toHaveProperty('attendees');
  });
});

// #284 / ADR-010 decision 4: colour as the nearest `colorId`, tags in a private extended property.
describe('colour and tags on Google (#284)', () => {
  const range = { from: '2026-01-01T00:00:00Z', to: '2027-01-01T00:00:00Z', calendarId: 'cal-1' };

  function stored(colour: string | null, tags: string[]) {
    return {
      id: 'ev-1',
      calendar_id: 'cal-1',
      title: 'Standup',
      start_utc: '2026-09-18T07:00:00.000Z',
      end_utc: '2026-09-18T07:15:00.000Z',
      tz: CAL_TZ,
      all_day: false,
      rrule: null,
      location: null,
      notes: null,
      url: null,
      busy_status: 'busy' as const,
      alerts: [],
      alarm: false,
      colour,
      tags,
    };
  }

  it('writes the colour as its colorId and the tags as a private property', () => {
    const write = mapStoredEventToGoogleWrite(stored('#DC2626', ['Work', 'Q3']));
    expect(write.colorId).toBe('11');
    expect(write.extendedProperties).toEqual({
      private: { kairosTags: JSON.stringify(['Work', 'Q3']) },
    });
  });

  it("writes no colour as Google's calendar colour, so a cleared colour clears there too", () => {
    expect(mapStoredEventToGoogleWrite(stored(null, [])).colorId).toBeNull();
  });

  it('reads a new event with its colour and tags', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          items: [
            {
              ...timedGoogleEvent,
              colorId: '5',
              extendedProperties: { private: { kairosTags: '["Work"]' } },
            },
          ],
          nextSyncToken: 's-1',
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    const [event] = await eventStore.listEvents(range);
    expect(event).toMatchObject({ colour: '#B7791F', tags: ['Work'] });
  });

  it("keeps the user's colour and tags when Google carries the same colour and no tags", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 's-1' }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          // Gold went up as Banana (5); an off-palette local colour would have too.
          items: [{ ...timedGoogleEvent, etag: '"etag-2"', summary: 'Renamed', colorId: '5' }],
          nextSyncToken: 's-2',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    const [first] = await eventStore.listEvents(range);
    await eventStore.updateEvent(first!.id, { colour: '#C08020', tags: ['Mine'] });

    await pullCalendar(
      'access-1',
      {
        ...syncCalendar,
        sync_token: 's-1',
        pushed_at: new Date(Date.now() + 60_000).toISOString(),
      },
      CAL_TZ,
      eventStore,
      vi.fn(),
    );
    const [event] = await eventStore.listEvents(range);
    expect(event).toMatchObject({ title: 'Renamed', colour: '#C08020', tags: ['Mine'] });
  });

  it('takes a colour and tags changed at Google', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { items: [timedGoogleEvent], nextSyncToken: 's-1' }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          items: [
            {
              ...timedGoogleEvent,
              etag: '"etag-2"',
              colorId: '11',
              extendedProperties: { private: { kairosTags: '[]' } },
            },
          ],
          nextSyncToken: 's-2',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    const [first] = await eventStore.listEvents(range);
    await eventStore.updateEvent(first!.id, { colour: '#B7791F', tags: ['Mine'] });

    await pullCalendar(
      'access-1',
      {
        ...syncCalendar,
        sync_token: 's-1',
        pushed_at: new Date(Date.now() + 60_000).toISOString(),
      },
      CAL_TZ,
      eventStore,
      vi.fn(),
    );
    const [event] = await eventStore.listEvents(range);
    expect(event).toMatchObject({ colour: '#DC2626', tags: [] });
  });

  it('ignores tags it cannot read rather than failing the pull', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          items: [
            { ...timedGoogleEvent, extendedProperties: { private: { kairosTags: 'not json' } } },
          ],
          nextSyncToken: 's-1',
        }),
      ),
    );
    const eventStore = createInMemoryEventStore(seedCalendars, []);
    await pullCalendar('access-1', syncCalendar, CAL_TZ, eventStore, vi.fn());
    const [event] = await eventStore.listEvents(range);
    expect(event).toMatchObject({ colour: null, tags: [] });
  });
});
