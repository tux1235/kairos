/**
 * @vitest-environment jsdom
 *
 * The calendar a signed-in phone gets: SQLite through PowerSync, and the one-time handover of
 * whatever was typed before the account existed (#69).
 *
 * **The handover is the part worth testing hardest.** It is the only place in the app where data
 * moves between two stores, and the failure it must never have is the silent one — events typed
 * before signing in quietly gone, because the store that holds them is no longer the store being
 * read. Every assertion below is about that, or about the synced store genuinely being the one
 * answering rather than AsyncStorage still doing the work.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReactNode } from 'react';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { NoticeProvider } from '../src/notices';
import { AuthProvider } from '../src/auth/session';
import { CalendarStoreProvider, useCalendarStore } from '../src/calendar-store';
import type { CalendarStore } from '../src/calendar-store';
import { EVENTS_KEY } from '../src/event-storage';
import { schema } from '../src/sync/schema';
import { setPowerSyncDatabase } from '../src/sync/system';

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'dev@kairos.test' };
const ZONE = 'Europe/Zagreb';

let database: PowerSyncDatabase;
let directory: string;
let store: CalendarStore;

/**
 * Just enough Supabase for `AuthProvider` to report a signed-in session.
 *
 * Only the two calls the provider actually makes are here — the state subscription and the two
 * row upserts — because a fuller double would be asserting things `auth-session.test.tsx` already
 * covers. What this file needs from it is a session, so the calendar takes the synced branch.
 */
function signedInClient(): SupabaseClient {
  const session = { access_token: 'token', user: USER };
  return {
    auth: {
      onAuthStateChange(listener: (event: string, session: unknown) => void) {
        listener('INITIAL_SESSION', session);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      // The foreground-tied refresh (#73). It has nothing to do this file cares about, but the
      // provider calls it on mount and a missing method is a thrown error, not a no-op.
      startAutoRefresh() {},
      stopAutoRefresh() {},
    },
    from() {
      return {
        async upsert() {
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;
}

function Probe() {
  store = useCalendarStore();
  return null;
}

/** The shell's own nesting: auth above the calendar, exactly as `app/_layout.tsx` has it. */
function Tree({ children }: { children: ReactNode }) {
  return (
    <HomeTimeZoneProvider initial={ZONE}>
      <NoticeProvider>
        <AuthProvider client={signedInClient()}>
          <CalendarStoreProvider>{children}</CalendarStoreProvider>
        </AuthProvider>
      </NoticeProvider>
    </HomeTimeZoneProvider>
  );
}

/**
 * Let every outstanding write, read and subscription callback finish.
 *
 * A fixed delay is the wrong tool: these are real SQLite transactions through a worker, and one
 * that takes a millisecond longer on a busy machine would make this suite flake rather than fail.
 * Turning the loop a fixed number of times is not a timeout — it is "let the microtask queue and
 * the worker drain", and a genuine hang still fails the test by asserting on an empty database.
 */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 12; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

/** Mount, and let the read, the subscription and the handover all settle. */
async function mount(): Promise<void> {
  render(
    <Tree>
      <Probe />
    </Tree>,
  );
  await settle();
}

/** A replicated calendar for the account, as PowerSync would have delivered it. */
async function seedCalendar(): Promise<void> {
  await database.execute(
    'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
    [USER.id, USER.id, 'Personal', '#3B82F6'],
  );
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'kairos-synced-'));
  database = new PowerSyncDatabase({
    schema,
    database: { dbFilename: 'kairos.sqlite', dbLocation: directory },
  });
  await database.init();
  setPowerSyncDatabase(database);
});

afterEach(async () => {
  setPowerSyncDatabase(undefined);
  await database.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('the calendar a signed-in device reads', () => {
  it('is SQLite, not AsyncStorage', async () => {
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
      ['e1', USER.id, 'Replicated', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
    );

    await mount();

    expect(store.ready).toBe(true);
    expect(store.events.map((event) => event.title)).toEqual(['Replicated']);
  });

  it('writes a new event into the database rather than into the blob', async () => {
    await seedCalendar();
    await mount();

    await act(async () => {
      store.save({
        id: null,
        title: 'Lunch',
        startMs: Date.UTC(2026, 8, 11, 12, 0),
        endMs: Date.UTC(2026, 8, 11, 13, 0),
        allDay: false,
        colour: '#3B82F6',
        location: '',
        notes: '',
        alerts: [],
        alarm: false,
      });
    });
    await settle();

    const rows = await database.getAll<{ title: string }>('SELECT title FROM event');
    expect(rows.map((row) => row.title)).toEqual(['Lunch']);
    expect(localStorage.getItem(EVENTS_KEY)).toBeNull();
  });

  it('mints a uuid for a new event, because the column will not take `local-1`', async () => {
    await seedCalendar();
    await mount();

    await act(async () => {
      store.save({
        id: null,
        title: 'Lunch',
        startMs: Date.UTC(2026, 8, 11, 12, 0),
        endMs: Date.UTC(2026, 8, 11, 13, 0),
        allDay: false,
        colour: '#3B82F6',
        location: '',
        notes: '',
        alerts: [],
        alarm: false,
      });
    });
    await settle();

    const [row] = await database.getAll<{ id: string }>('SELECT id FROM event');
    expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe('the events somebody typed before they had an account', () => {
  /** A local calendar, as `event-storage.ts` left it on a signed-out device. */
  function seedLocal(): void {
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([
        {
          id: 'local-1',
          title: 'Typed before signing in',
          startMs: Date.UTC(2026, 8, 11, 9, 0),
          endMs: Date.UTC(2026, 8, 11, 10, 0),
          allDay: false,
          colour: '#3B82F6',
          location: '',
          notes: '',
          alerts: [-10],
          alarm: false,
        },
      ]),
    );
  }

  it('follow the person into their account', async () => {
    await seedCalendar();
    seedLocal();

    await mount();

    const rows = await database.getAll<{ title: string }>('SELECT title FROM event');
    expect(rows.map((row) => row.title)).toEqual(['Typed before signing in']);
    expect(store.events.map((event) => event.title)).toEqual(['Typed before signing in']);
  });

  it('arrive under a uuid, because `local-1` is not one and the server would refuse it', async () => {
    await seedCalendar();
    seedLocal();

    await mount();

    const [row] = await database.getAll<{ id: string }>('SELECT id FROM event');
    expect(row?.id).not.toBe('local-1');
    expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('bring their reminders with them', async () => {
    await seedCalendar();
    seedLocal();

    await mount();

    expect(store.events[0]?.alerts).toEqual([-10]);
  });

  it('leave the local store empty, so the next launch does not copy them again', async () => {
    await seedCalendar();
    seedLocal();

    await mount();

    expect(localStorage.getItem(EVENTS_KEY)).toBe('[]');
    const rows = await database.getAll('SELECT id FROM event');
    expect(rows).toHaveLength(1);
  });

  it('never include the fixture calendar, which nobody typed', async () => {
    // The demo calendar is what `useLocalCalendarEvents` shows on a device that has never been
    // written to — 46 events, none of them anybody's. Handing the hook's list over rather than
    // what is actually in storage would fill a real account with demo data on its first sign-in,
    // and `readEvents` answering null is the only thing that tells the two states apart.
    await seedCalendar();
    expect(localStorage.getItem(EVENTS_KEY)).toBeNull();

    await mount();

    const rows = await database.getAll('SELECT id FROM event');
    expect(rows).toEqual([]);
    expect(localStorage.getItem(EVENTS_KEY)).toBeNull();
  });

  it('are left alone when the account already has its own calendar of them', async () => {
    // Nothing to move: the local store was never written on this device, so the seeded fixtures
    // are what `useLocalCalendarEvents` holds — and those are not the person's events.
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
      ['e1', USER.id, 'Already synced', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
    );

    await mount();

    expect(store.events.map((event) => event.title)).toEqual(['Already synced']);
  });
});
