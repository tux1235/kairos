// @vitest-environment jsdom
/**
 * The radar's alerts as notifications (D-5, #548): a new problem is told once, a gone one is
 * taken back, the list of what was told outlives the app, and the background task does the same
 * over the calendar as stored.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTITLEMENTS_KEY } from '../src/entitlements';
import { feedLiveActivity } from '../src/live-activity-feed';
import { notifications } from '../src/notifications';
import { RADAR_TASK, registerRadarTask, settled } from '../src/radar-background';
import {
  MAX_NOTICES,
  RADAR_SEEN_KEY,
  noticeRadar,
  noticeStoredCalendar,
  planRadarNotices,
  readSeenAlerts,
} from '../src/radar-notices';
import { scanBoardAlerts } from '../src/radar';
import type { Calendar, StoredEvent } from '../src/calendar-store';
import { EVENTS_KEY } from '../src/event-storage';
import { backgroundTaskState } from './expo-background-task';
import { notificationState } from './expo-notifications';
import { taskState } from './expo-task-manager';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Thursday 8 October 2026, 00:00 in Zagreb. */
const THU = Date.UTC(2026, 9, 7, 22);
const NOW = THU + 8 * HOUR;

function event(id: string, title: string, startMs: number, hours = 1): StoredEvent {
  return {
    id,
    title,
    startMs,
    endMs: startMs + hours * HOUR,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
  };
}

/**
 * A weekly sync, and a one-off over it two weeks out: the issue's manual check, kept before the
 * 25 October changeover so 10:30 in Zagreb is one UTC instant throughout.
 */
const SYNC = { ...event('sync', 'Weekly sync', THU + 10 * HOUR), rrule: 'FREQ=WEEKLY' };
const DENTIST = event('dentist', 'Dentist', THU + 14 * DAY + 10.5 * HOUR);

const scanOf = (events: StoredEvent[]) =>
  scanBoardAlerts({
    events,
    writable: () => true,
    ownAddresses: [],
    invitation: () => null,
    travelMinutes: 0,
    timeZone: ZAGREB,
    nowMs: NOW,
  });

const READING = { timeZone: ZAGREB, locale: 'en-GB' };

// The task moves the Live Activity on as an iPhone's would (#719).
vi.mock('../src/live-activity-feed', () => ({
  liveActivitySupported: true,
  feedLiveActivity: vi.fn(async () => {}),
}));

beforeEach(() => {
  notificationState.permission = { granted: true, canAskAgain: false };
  vi.mocked(feedLiveActivity).mockClear();
});

describe('planRadarNotices', () => {
  it('tells nothing on a device’s first scan, and keeps what it found', () => {
    const scan = scanOf([SYNC, DENTIST]);
    expect(planRadarNotices(null, scan, READING)).toEqual({
      present: [],
      withdraw: [],
      seen: scan.items.map((item) => item.id),
    });
  });

  it('tells a new problem once, in the radar’s words', () => {
    const scan = scanOf([SYNC, DENTIST]);
    const plan = planRadarNotices([], scan, READING);
    expect(plan.present).toEqual([
      {
        id: scan.items[0]!.id,
        title: 'Weekly sync overlaps Dentist',
        body: 'Thu 22 Oct · 10:30',
      },
    ]);
    expect(planRadarNotices(plan.seen, scan, READING).present).toEqual([]);
  });

  it('takes back a problem that has gone', () => {
    const before = scanOf([SYNC, DENTIST]);
    const plan = planRadarNotices(
      before.items.map((item) => item.id),
      scanOf([SYNC]),
      READING,
    );
    expect(plan.withdraw).toEqual(before.items.map((item) => item.id));
    expect(plan.seen).toEqual([]);
  });

  it('tells at most the soonest few at once', () => {
    const daily = { ...SYNC, title: 'Daily sync', rrule: 'FREQ=DAILY' };
    const clashes = Array.from({ length: 5 }, (_, day) =>
      event(`one-off-${day}`, `One-off ${day}`, THU + (day + 1) * DAY + 10.5 * HOUR),
    );
    const plan = planRadarNotices([], scanOf([daily, ...clashes]), READING);
    expect(plan.present).toHaveLength(MAX_NOTICES);
    expect(plan.present.map((notice) => notice.title)).toEqual([
      'Daily sync overlaps One-off 0',
      'Daily sync overlaps One-off 1',
      'Daily sync overlaps One-off 2',
    ]);
    expect(plan.seen).toHaveLength(5);
  });
});

describe('noticeRadar', () => {
  it('shows a new problem at once under its id, and keeps the list on the device', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    const scan = scanOf([SYNC, DENTIST]);
    await noticeRadar(scan, READING, notifications, true);

    const id = scan.items[0]!.id;
    expect(notificationState.presented).toEqual([
      expect.objectContaining({
        identifier: `radar:${id}`,
        content: expect.objectContaining({
          title: 'Weekly sync overlaps Dentist',
          data: { radar: true },
        }),
        trigger: null,
      }),
    ]);
    expect(await readSeenAlerts()).toEqual([id]);

    await noticeRadar(scan, READING, notifications, true);
    expect(notificationState.presented).toHaveLength(1);
  });

  it('withdraws the notification once the problem has gone', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    const scan = scanOf([SYNC, DENTIST]);
    await noticeRadar(scan, READING, notifications, true);
    await noticeRadar(scanOf([SYNC]), READING, notifications, true);

    expect(notificationState.dismissed).toEqual([`radar:${scan.items[0]!.id}`]);
    expect(notificationState.presented).toEqual([]);
  });

  it('shows nothing without permission, and still keeps the list', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    const scan = scanOf([SYNC, DENTIST]);
    await noticeRadar(scan, READING, notifications, false);
    expect(notificationState.presented).toEqual([]);
    expect(await readSeenAlerts()).toEqual([scan.items[0]!.id]);
  });

  it('leaves the reminders’ cancel alone: a shown notification isn’t a scheduled one', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    await noticeRadar(scanOf([SYNC, DENTIST]), READING, notifications, true);
    await notifications.replaceScheduled([]);
    expect(notificationState.presented).toHaveLength(1);
  });
});

describe('noticeStoredCalendar', () => {
  it('leaves out a hidden calendar’s events and an overlay’s', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    const calendars: Calendar[] = [
      { id: 'mine', name: 'Mine', colour: '#3B82F6', visible: true, writable: true },
      {
        id: 'feed',
        name: 'Feed',
        colour: '#15803D',
        visible: true,
        writable: false,
        overlay: true,
      },
      { id: 'off', name: 'Off', colour: '#15803D', visible: false, writable: true },
    ];
    await noticeStoredCalendar(
      {
        events: [
          { ...SYNC, calendarId: 'mine' },
          { ...DENTIST, calendarId: 'feed' },
          { ...DENTIST, id: 'hidden', calendarId: 'off' },
        ],
        calendars,
      },
      0,
      ZAGREB,
      NOW,
      notifications,
      true,
    );
    expect(notificationState.presented).toEqual([]);
  });
});

describe('the background task', () => {
  it('asks the OS to run the scan every quarter of an hour at best', async () => {
    await registerRadarTask();
    expect(backgroundTaskState.registered).toEqual([
      { name: RADAR_TASK, options: { minimumInterval: 15 } },
    ]);
  });

  it('asks nothing where background work is restricted', async () => {
    backgroundTaskState.status = 1;
    await registerRadarTask();
    expect(backgroundTaskState.registered).toEqual([]);
  });

  it('takes nothing back from a calendar it couldn’t read', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '["clash:a:b"]');
    await taskState.tasks[RADAR_TASK]!();
    expect(notificationState.dismissed).toEqual([]);
    expect(await readSeenAlerts()).toEqual(['clash:a:b']);
  });

  it('scans the calendar on the device and tells what is new, with the app closed', async () => {
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    localStorage.setItem(EVENTS_KEY, JSON.stringify([SYNC, DENTIST]));
    const realNow = Date.now;
    Date.now = () => NOW;
    try {
      await taskState.tasks[RADAR_TASK]!();
    } finally {
      Date.now = realNow;
    }
    expect(notificationState.presented.map((it) => it.content.title)).toEqual([
      'Weekly sync overlaps Dentist',
    ]);
  });

  it('moves the Live Activity onto the next event, and never starts one (#719)', async () => {
    localStorage.setItem(EVENTS_KEY, JSON.stringify([SYNC, DENTIST]));
    const realNow = Date.now;
    Date.now = () => THU + 9.5 * HOUR;
    try {
      await taskState.tasks[RADAR_TASK]!();
    } finally {
      Date.now = realNow;
    }
    const [next, canStart] = vi.mocked(feedLiveActivity).mock.calls.at(-1)!;
    expect(next?.title).toBe('Weekly sync');
    expect(canStart).toBe(false);
  });

  it('moves it on a plan without the radar, and tells nothing there', async () => {
    const paywall = process.env.EXPO_PUBLIC_PAYWALL;
    process.env.EXPO_PUBLIC_PAYWALL = 'on';
    localStorage.setItem(
      ENTITLEMENTS_KEY,
      JSON.stringify({
        tier: 'free',
        source: null,
        group_id: null,
        renews_at: null,
        ends_at: null,
        limits: { connected_accounts: 2, active_jobs: 1, participants_per_job: 10 },
        features: {
          true_free_time: false,
          conflict_radar: false,
          custom_widgets: false,
          groups: false,
          published_feeds: false,
          admin_console: false,
          priority_queue: false,
        },
      }),
    );
    localStorage.setItem(RADAR_SEEN_KEY, '[]');
    localStorage.setItem(EVENTS_KEY, JSON.stringify([SYNC, DENTIST]));
    const realNow = Date.now;
    Date.now = () => THU + 9.5 * HOUR;
    try {
      await taskState.tasks[RADAR_TASK]!();
    } finally {
      Date.now = realNow;
      process.env.EXPO_PUBLIC_PAYWALL = paywall;
    }
    expect(vi.mocked(feedLiveActivity).mock.calls.at(-1)?.[0]?.title).toBe('Weekly sync');
    expect(notificationState.presented).toEqual([]);
  });

  it('scans only once a sync has finished since it connected, not when the socket opens', async () => {
    // Found on the emulator: a run that scanned at "connected, not downloading" read the
    // calendar as it was before the sync, and missed a clash added on another phone.
    type Status = Parameters<Parameters<Parameters<typeof settled>[0]['waitForStatus']>[0]>[0];
    let waiting: { predicate: (status: Status) => boolean; resolve: () => void } | null = null;
    const db = {
      waitForStatus: (predicate: (status: Status) => boolean) =>
        new Promise<void>((resolve) => {
          waiting = { predicate, resolve };
        }),
    } as unknown as Parameters<typeof settled>[0];
    const emit = (status: Partial<Status>) => {
      if (waiting?.predicate(status as Status)) waiting.resolve();
    };
    let done = false;
    const run = settled(db, NOW).then(() => {
      done = true;
    });

    emit({
      connected: true,
      dataFlowStatus: { downloading: false, uploading: false },
      lastSyncedAt: new Date(NOW - HOUR),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);

    emit({
      connected: true,
      dataFlowStatus: { downloading: false, uploading: false },
      lastSyncedAt: new Date(NOW + 2_000),
    });
    await run;
    expect(done).toBe(true);
  });
});
