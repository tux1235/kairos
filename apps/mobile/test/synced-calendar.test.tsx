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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/react-native';
import type { PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReactNode } from 'react';
import { HomeTimeZoneProvider } from '../src/home-time-zone';
import { NoticeProvider, useNotices } from '../src/notices';
import type { NoticeStore } from '../src/notices';
import { AuthProvider } from '../src/auth/session';
import { CalendarStoreProvider, deletableCalendars, useCalendarStore } from '../src/calendar-store';
import type { CalendarStore } from '../src/calendar-store';
import { EVENTS_KEY } from '../src/event-storage';
import { schema } from '../src/sync/schema';
import { setPowerSyncDatabase } from '../src/sync/system';

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'dev@kairos.test' };
const ZONE = 'Europe/Zagreb';
const TOKEN = 'the-session-token';
/** Any well-formed instance URL. Nothing here opens a socket — `connect` is a spy. */
const ENDPOINT = 'https://65f0.powersync.journeyapps.com';

let database: PowerSyncDatabase;
let directory: string;
let store: CalendarStore;
let client: SupabaseClient;
/** Signs the fake client's session out, the way `onAuthStateChange` reports a real one. */
let signOut: () => void;
let notices: NoticeStore;
/** What the fake project answers an upsert with. Null until a test wants a refusal. */
let upsertError: { code: string; message: string } | null;
let connect: ReturnType<typeof vi.fn>;
let disconnect: ReturnType<typeof vi.fn>;
let cleared: ReturnType<typeof vi.fn>;

/**
 * Just enough Supabase for `AuthProvider` to report a signed-in session.
 *
 * Only the two calls the provider actually makes are here — the state subscription and the two
 * row upserts — because a fuller double would be asserting things `auth-session.test.tsx` already
 * covers. What this file needs from it is a session, so the calendar takes the synced branch.
 */
function signedInClient(): SupabaseClient {
  let session: unknown = { access_token: TOKEN, user: USER };
  let announce: ((event: string, session: unknown) => void) | undefined;
  signOut = () => {
    session = null;
    announce?.('SIGNED_OUT', null);
  };
  return {
    auth: {
      onAuthStateChange(listener: (event: string, session: unknown) => void) {
        announce = listener;
        listener('INITIAL_SESSION', session);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      // What the connector authenticates with. It is the session itself rather than a second
      // token, which is the property `fetchCredentials` exists to keep true.
      async getSession() {
        return { data: { session }, error: null };
      },
      // The foreground-tied refresh (#73). It has nothing to do this file cares about, but the
      // provider calls it on mount and a missing method is a thrown error, not a no-op.
      startAutoRefresh() {},
      stopAutoRefresh() {},
    },
    from() {
      return {
        async upsert() {
          return { error: upsertError };
        },
      };
    },
  } as unknown as SupabaseClient;
}

function Probe() {
  store = useCalendarStore();
  notices = useNotices();
  return null;
}

/** An event the editor could have produced, for the tests that need something in the queue. */
function draft() {
  return {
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
    ownColour: null,
    tags: [],
    rrule: null,
    calendarId: null,
    invitees: [],
  };
}

/**
 * The shell's own nesting: auth above the calendar, exactly as `app/(app)/_layout.tsx` has it.
 *
 * The client is the one built in `beforeEach` rather than a fresh one per render. On a device
 * `supabaseClient()` is a singleton, and handing the provider a new object every render would
 * re-subscribe the session and re-open the sync connection on each one — a harness artefact that
 * would look like a reconnect loop.
 */
function Tree({ children }: { children: ReactNode }) {
  return (
    <HomeTimeZoneProvider initial={ZONE}>
      <NoticeProvider>
        <AuthProvider client={client}>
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
async function mount(): Promise<() => void> {
  const { unmount } = render(
    <Tree>
      <Probe />
    </Tree>,
  );
  await settle();
  return unmount;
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
  upsertError = null;
  client = signedInClient();

  // The three that would talk to a PowerSync instance, replaced in place. Everything else on the
  // database is the real thing, so the SQL in this file is still executed by a real SQLite — what
  // is stubbed is the socket, not the store.
  connect = vi.fn(async () => {});
  disconnect = vi.fn(async () => {});
  cleared = vi.fn(async () => {});
  database.connect = connect as unknown as PowerSyncDatabase['connect'];
  database.disconnect = disconnect as unknown as PowerSyncDatabase['disconnect'];
  database.disconnectAndClear = cleared as unknown as PowerSyncDatabase['disconnectAndClear'];

  vi.stubEnv('EXPO_PUBLIC_POWERSYNC_URL', ENDPOINT);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  setPowerSyncDatabase(undefined);
  await database.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('the calendar a signed-in device reads', () => {
  /**
   * #244: `refresh` is started from two places that cannot await it — the change subscription and
   * the first read after the reminder handover — so until this was fixed a rejection from any of
   * its reads escaped as an unhandled rejection. It failed nothing: every test still passed, and
   * the suite exited 1 with `Vitest caught 1 unhandled error`, which is the worst shape a failure
   * can take because the pass count looks green.
   *
   * The real trigger is teardown — `afterEach` closes the database while a subscription callback
   * is still reading — which is timing, and timing is not a test. A read that refuses is the same
   * thing arrived at on purpose.
   */
  it('swallows a read its database refused, rather than letting it escape (#244)', async () => {
    await seedCalendar();
    await mount();

    const escaped: unknown[] = [];
    const record = (reason: unknown): void => {
      escaped.push(reason);
    };
    process.on('unhandledRejection', record);
    try {
      const closed = (): never => {
        throw new Error('Called operation on closed remote');
      };
      database.getAll = vi.fn(closed) as unknown as PowerSyncDatabase['getAll'];
      database.getOptional = vi.fn(closed) as unknown as PowerSyncDatabase['getOptional'];

      // Anything on a watched table: the subscription fires, and every read in the pass it starts
      // is answered by a database that will not answer.
      await database.execute('UPDATE calendar SET name = ? WHERE id = ?', ['Renamed', USER.id]);
      await settle();
    } finally {
      process.off('unhandledRejection', record);
    }

    expect(escaped).toEqual([]);
  });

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

  it('takes an occurrence cancelled on another phone the moment it replicates (#116)', async () => {
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, rrule) VALUES (?,?,?,?,?,?,?)',
      [
        'e1',
        USER.id,
        'Lecture',
        '2026-09-11T09:00:00Z',
        '2026-09-11T10:00:00Z',
        ZONE,
        'FREQ=WEEKLY',
      ],
    );
    await mount();

    await act(async () => {
      await database.execute(
        'INSERT INTO event_exception (id, event_id, recurrence_id, cancelled) VALUES (?,?,?,1)',
        ['x1', 'e1', '2026-09-18T09:00:00Z'],
      );
    });
    await settle();

    expect(store.events[0]?.exdates).toEqual([Date.UTC(2026, 8, 18, 9)]);
  });

  it('puts an all-day event from another zone on its own date, in the account’s zone (ADR-008)', async () => {
    await seedCalendar();
    // Friday 11 September, all day, in Auckland: 12:00 UTC on the 10th to 12:00 UTC on the 11th.
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, all_day) VALUES (?,?,?,?,?,?,1)',
      [
        'e1',
        USER.id,
        'Birthday',
        '2026-09-10T12:00:00Z',
        '2026-09-11T12:00:00Z',
        'Pacific/Auckland',
      ],
    );

    await mount();

    // Midnight to midnight on the 11th in the account's zone, Zagreb (+2).
    expect(store.events[0]).toMatchObject({
      startMs: Date.UTC(2026, 8, 10, 22),
      endMs: Date.UTC(2026, 8, 11, 22),
    });
  });

  it('writes a week changed on its own as an override row, and keeps it on the board (ADR-008)', async () => {
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, rrule) VALUES (?,?,?,?,?,?,?)',
      [
        'e1',
        USER.id,
        'Lecture',
        '2026-09-11T09:00:00Z',
        '2026-09-11T10:00:00Z',
        ZONE,
        'FREQ=WEEKLY',
      ],
    );
    await mount();
    const series = store.find('e1')!;
    const week = Date.UTC(2026, 8, 18, 9);

    await act(async () => {
      store.save(
        { ...series, id: 'e1', calendarId: series.calendarId ?? null, invitees: [] },
        undefined,
        [{ at: week, patch: { title: 'Guest lecture' } }],
      );
    });
    await settle();

    expect(store.find('e1')?.overrides).toEqual([{ at: week, patch: { title: 'Guest lecture' } }]);
    const rows = await database.getAll<{ override_payload: string; cancelled: number }>(
      'SELECT override_payload, cancelled FROM event_exception',
    );
    expect(rows).toEqual([{ override_payload: '{"title":"Guest lecture"}', cancelled: 0 }]);
  });

  describe('who an event invites (FR-8, #308)', () => {
    async function seedInvited(): Promise<void> {
      await seedCalendar();
      await database.execute(
        'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
        ['e1', USER.id, 'Review', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
      );
      await database.execute(
        "INSERT INTO participant (id, event_id, email, role, rsvp_status) VALUES ('p1','e1','ana@example.com','required','accepted')",
      );
    }

    async function invited() {
      return (
        await database.getAll<{ email: string }>('SELECT email FROM participant ORDER BY email')
      ).map((it) => it.email);
    }

    it('writes who was added when the edit changed the list', async () => {
      await seedInvited();
      await mount();
      const opened = store.find('e1')!;

      await act(async () => {
        store.save({
          ...opened,
          id: 'e1',
          calendarId: opened.calendarId ?? null,
          invitees: [
            ...(opened.invitees ?? []),
            { email: 'ben@example.com', rsvp: 'needs_action' },
          ],
        });
      });
      await settle();

      expect(await invited()).toEqual(['ana@example.com', 'ben@example.com']);
    });

    it('leaves the rows alone when the edit did not touch the list, so a reply that arrived meanwhile is kept', async () => {
      await seedInvited();
      await mount();
      const opened = store.find('e1')!;
      // Replicated in while the sheet was open: the invitee answered at Google.
      await database.execute("UPDATE participant SET rsvp_status = 'declined' WHERE id = 'p1'");
      await settle();

      await act(async () => {
        store.save({
          ...opened,
          id: 'e1',
          title: 'Design review',
          calendarId: opened.calendarId ?? null,
          invitees: opened.invitees ?? [],
        });
      });
      await settle();

      expect(store.find('e1')?.invitees).toEqual([{ email: 'ana@example.com', rsvp: 'declined' }]);
      expect(await invited()).toEqual(['ana@example.com']);
    });
  });

  describe('replying to an invitation (#583, #486)', () => {
    /** Ana's meeting, which this account is invited to. */
    async function seedInvitation(mine = "'needs_action', NULL, NULL, NULL"): Promise<void> {
      await seedCalendar();
      await database.execute(
        'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
        ['e1', USER.id, 'Review', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
      );
      await database.execute(
        "INSERT INTO participant (id, event_id, email, role, rsvp_status) VALUES ('p0','e1','ana@example.com','organiser','accepted')",
      );
      await database.execute(
        `INSERT INTO participant (id, event_id, email, role, rsvp_status, proposed_start_utc, proposed_end_utc, reply_error)
           VALUES ('p1','e1','dev@kairos.test','required',${mine})`,
      );
    }

    async function mineRow() {
      return database.get<{
        rsvp_status: string;
        proposed_start_utc: string | null;
        proposed_end_utc: string | null;
        reply_error: string | null;
      }>(
        "SELECT rsvp_status, proposed_start_utc, proposed_end_utc, reply_error FROM participant WHERE id = 'p1'",
      );
    }

    it('reads why the last reply did not go, and the time it proposed', async () => {
      await seedInvitation(
        "'tentative', '2026-09-11T13:00:00Z', '2026-09-11T14:00:00Z', 'Google has no way to propose a new time, so your reply was sent without it.'",
      );
      await mount();

      expect(store.find('e1')?.invitees).toEqual([
        {
          email: 'dev@kairos.test',
          rsvp: 'tentative',
          proposed: {
            startMs: Date.UTC(2026, 8, 11, 13, 0),
            endMs: Date.UTC(2026, 8, 11, 14, 0),
          },
          error: 'Google has no way to propose a new time, so your reply was sent without it.',
        },
      ]);
    });

    it('writes the answer to this account’s own row, and clears the last error', async () => {
      await seedInvitation("'needs_action', NULL, NULL, 'Outlook refused the reply.'");
      await mount();

      await act(async () => store.reply('e1', 'DEV@kairos.test', 'declined'));
      await settle();

      expect(await mineRow()).toEqual({
        rsvp_status: 'declined',
        proposed_start_utc: null,
        proposed_end_utc: null,
        reply_error: null,
      });
      // The organiser's row is nobody's to answer.
      expect(
        (
          await database.get<{ rsvp_status: string }>(
            "SELECT rsvp_status FROM participant WHERE id = 'p0'",
          )
        ).rsvp_status,
      ).toBe('accepted');
      expect(store.find('e1')?.invitees).toEqual([{ email: 'dev@kairos.test', rsvp: 'declined' }]);
    });

    it('writes a proposed time with the answer, and a later answer without one clears it', async () => {
      await seedInvitation();
      await mount();
      const proposal = {
        startMs: Date.UTC(2026, 8, 11, 13, 0),
        endMs: Date.UTC(2026, 8, 11, 14, 0),
      };

      await act(async () => store.reply('e1', 'dev@kairos.test', 'tentative', proposal));
      await settle();
      expect(await mineRow()).toMatchObject({
        rsvp_status: 'tentative',
        proposed_start_utc: '2026-09-11T13:00:00.000Z',
        proposed_end_utc: '2026-09-11T14:00:00.000Z',
      });
      expect(store.find('e1')?.invitees?.[0]?.proposed).toEqual(proposal);

      await act(async () => store.reply('e1', 'dev@kairos.test', 'accepted'));
      await settle();
      expect(await mineRow()).toMatchObject({
        rsvp_status: 'accepted',
        proposed_start_utc: null,
        proposed_end_utc: null,
      });
    });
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
        ownColour: null,
        tags: [],
        rrule: null,
        calendarId: null,
        invitees: [],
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
        ownColour: null,
        tags: [],
        rrule: null,
        calendarId: null,
        invitees: [],
      });
    });
    await settle();

    const [row] = await database.getAll<{ id: string }>('SELECT id FROM event');
    expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

/**
 * #252: an event moved between calendars kept drawing in the old one's colour until a relaunch.
 *
 * The board draws `ownColour ?? its calendar's`, which is how `readSyncedEvents` resolves it. The
 * editor hands `save` the colour it *opened* on, so a moved event's optimistic row carried the
 * colour of the calendar it had just left — and the board drew that until the subscription's
 * re-read replaced it. Usually milliseconds; on a device once in four attempts, never.
 *
 * **Every assertion here is made before `settle()`**, which is the interleaving the issue asks
 * for: it is the optimistic row under test, not what the re-read repairs it to.
 */
describe('an event moved to another calendar (#252)', () => {
  const VIOLET = '#8B5CF6';
  const GOLD = '#B7791F';
  const OTHER = 'ffffffff-0000-4000-8000-000000000001';

  /** Two calendars in two colours, and one event following the first's. */
  async function seedTwo(): Promise<void> {
    await database.execute(
      'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
      [USER.id, USER.id, 'Book club', VIOLET],
    );
    await database.execute(
      'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
      [OTHER, USER.id, 'Personal', GOLD],
    );
    await database.execute(
      `INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, colour)
       VALUES (?,?,?,?,?,?,NULL)`,
      [
        '22222222-2222-4222-8222-222222222222',
        USER.id,
        'Book club evening',
        '2026-09-11T17:00:00Z',
        '2026-09-11T19:00:00Z',
        ZONE,
      ],
    );
  }

  /** The editor's draft for that event, as `draftFromEvent` builds it: the colour it opened on. */
  function move(to: string | null, ownColour: string | null = null) {
    return {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Book club evening',
      startMs: Date.UTC(2026, 8, 11, 17, 0),
      endMs: Date.UTC(2026, 8, 11, 19, 0),
      allDay: false,
      // What the board drew it in when the sheet opened — the calendar it is about to leave.
      colour: VIOLET,
      location: '',
      notes: '',
      alerts: [],
      alarm: false,
      ownColour,
      tags: [],
      rrule: null,
      calendarId: to,
      invitees: [],
    };
  }

  it('draws in its new calendar’s colour at once, not after a re-read', async () => {
    await seedTwo();
    await mount();
    expect(store.events[0]?.colour).toBe(VIOLET);

    await act(async () => {
      store.save(move(OTHER));
    });

    // Before `settle()`: this is the optimistic row, which is the one that was wrong.
    expect(store.events[0]?.colour).toBe(GOLD);
  });

  it('is still that colour once the re-read has landed, so the two agree', async () => {
    await seedTwo();
    await mount();

    await act(async () => {
      store.save(move(OTHER));
    });
    await settle();

    expect(store.events[0]?.colour).toBe(GOLD);
    // And the write is what makes it so: the column stays NULL, meaning "follow the calendar".
    const [row] = await database.getAll<{ calendar_id: string; colour: string | null }>(
      'SELECT calendar_id, colour FROM event',
    );
    expect(row?.calendar_id).toBe(OTHER);
    expect(row?.colour).toBeNull();
  });

  it('leaves an event that chose its own colour in that colour', async () => {
    await seedTwo();
    await mount();

    await act(async () => {
      store.save(move(OTHER, '#DC2626'));
    });

    // An own colour replaces its calendar's, which is what `colour` means everywhere on the
    // board. Moving the event must not take it away.
    expect(store.events[0]?.colour).toBe('#DC2626');
  });

  // The sibling path: the calendar keeps its events and changes its own colour instead.
  it('redraws a calendar’s events when the calendar itself changes colour, at once', async () => {
    await seedTwo();
    await mount();
    expect(store.events[0]?.colour).toBe(VIOLET);

    await act(async () => {
      store.updateCalendar(USER.id, { colour: GOLD });
    });

    expect(store.events[0]?.colour).toBe(GOLD);
  });

  it('keeps the colour it opened on when the draft names no calendar at all', async () => {
    await seedTwo();
    await mount();

    await act(async () => {
      // An ordinary edit on an event whose calendar the editor never learned: `save` leaves the
      // `calendar_id` column alone (#179/#236), so the drawn colour must stay put too.
      store.save({ ...move(null), title: 'Renamed' });
    });

    expect(store.events[0]?.colour).toBe(VIOLET);
  });
});

describe('the account’s calendars (FR-13)', () => {
  it('are listed for Settings to show', async () => {
    await seedCalendar();
    await mount();

    expect(store.calendars).toEqual([
      { id: USER.id, name: 'Personal', colour: '#3B82F6', visible: true, writable: true },
    ]);
  });

  // #248: the store already resolved this id to decide where a `save` with no calendar would go;
  // it just never said which, so the editor's row read `Default` and its picker highlighted
  // nothing while the event went to a real calendar all the same.
  it('name the one a new event would go to, so the editor can say it (#248)', async () => {
    await seedCalendar();
    await mount();

    expect(store.defaultCalendarId).toBe(USER.id);
  });

  it('pick the account’s own, even when another sorts before it by name (#295)', async () => {
    // `Personal` under the account's own id, plus one that sorts before it by name and after it
    // by id — Outlook's `Calendar`, which took every new event once it was connected.
    await seedCalendar();
    await database.execute(
      'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
      ['ffffffff-0000-4000-8000-000000000001', USER.id, 'Calendar', '#15803D'],
    );
    await mount();

    expect(store.defaultCalendarId).toBe(USER.id);
  });

  it('name what a save would use, which is the account’s own id before a row has arrived', async () => {
    // No calendar rows at all: `defaultCalendarId` has nothing to answer with, and the store
    // falls back to the account's own id, which is the one `ensureDefaultCalendar` derives. That
    // is what a `save` in this window actually writes, so it is what the editor is told.
    await mount();

    expect(store.defaultCalendarId).toBe(USER.id);
  });

  it('leaves the editor reading Default when that id is a calendar it may not write to', async () => {
    await database.execute(
      'INSERT INTO calendar (id, owner_id, name, colour, visible, writable) VALUES (?,?,?,?,1,0)',
      [USER.id, USER.id, 'Holidays in Croatia', '#B7791F'],
    );
    await mount();

    // The store still names the id a save would use — that is its job, and #236 left the
    // read-only case alone. What protects the reader is the other half: the editor is handed
    // only the writable calendars (#236), so this id is not among them and the row reads
    // `Default` rather than naming a calendar the provider would refuse the event from.
    expect(store.defaultCalendarId).toBe(USER.id);
    expect(store.calendars.filter((it) => it.writable)).toEqual([]);
  });

  it('redraw their events in a new colour, and queue it for the account', async () => {
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
      ['e1', USER.id, 'Standup', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
    );
    await mount();

    await act(async () => {
      store.updateCalendar(USER.id, { colour: '#10B981' });
    });
    await settle();

    expect(store.calendars[0]?.colour).toBe('#10B981');
    expect(store.events[0]?.colour).toBe('#10B981');
    const queued = await database.getAll<{ data: string }>('SELECT data FROM ps_crud');
    expect(queued.some((row) => row.data.includes('"type":"calendar"'))).toBe(true);
  });

  it('keep a hidden calendar’s events in the store, for the reminders', async () => {
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
      ['e1', USER.id, 'Dentist', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
    );
    await mount();

    await act(async () => {
      store.updateCalendar(USER.id, { visible: false });
    });
    await settle();

    expect(store.calendars[0]?.visible).toBe(false);
    expect(store.events.map((event) => event.title)).toEqual(['Dentist']);
  });

  it('switch to an overlay and back, and still are once re-read (#655)', async () => {
    await seedCalendar();
    await mount();

    await act(async () => {
      store.updateCalendar(USER.id, { overlay: true });
    });
    await settle();
    expect(store.calendars[0]?.overlay).toBe(true);

    await act(async () => {
      store.updateCalendar(USER.id, { overlay: false });
    });
    await settle();
    expect(store.calendars[0]?.overlay).toBeFalsy();
  });

  it('can be made as an overlay, and say the new one’s id (#655)', async () => {
    await seedCalendar();
    await mount();

    let id: string | null = null;
    await act(async () => {
      id = store.createCalendar('Timetable', '#0D9488', true);
    });
    await settle();

    expect(store.calendars.find((it) => it.id === id)).toMatchObject({
      name: 'Timetable',
      overlay: true,
    });
  });
});

describe('clearing the calendar, signed in', () => {
  it('deletes every event, and queues each deletion for the account', async () => {
    await seedCalendar();
    for (const id of ['e1', 'e2']) {
      await database.execute(
        'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, alerts) VALUES (?,?,?,?,?,?,?)',
        [id, USER.id, id, '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE, '[10]'],
      );
    }
    await mount();
    expect(store.events).toHaveLength(2);

    await act(async () => {
      store.clear();
    });
    await settle();

    expect(store.events).toEqual([]);
    expect(await database.getAll('SELECT id FROM event')).toEqual([]);
    // Deleted through PowerSync's queue rather than around it, so the account loses them too.
    const queued = await database.getAll<{ data: string }>('SELECT data FROM ps_crud');
    expect(queued.filter((row) => row.data.includes('"op":"DELETE"'))).toHaveLength(2);
  });
});

describe('deleting a calendar, signed in (#239)', () => {
  const TEST = 'ffffffff-0000-4000-8000-000000000002';

  /** The account's own Personal, and a calendar somebody made, holding one event each. */
  async function seedMade(): Promise<void> {
    await seedCalendar();
    await database.execute(
      "INSERT INTO calendar (id, owner_id, source, name, colour, visible) VALUES (?,?,'local',?,?,1)",
      [TEST, USER.id, 'Test', '#C026D3'],
    );
    for (const [id, calendar] of [
      ['e1', USER.id],
      ['e2', TEST],
    ]) {
      await database.execute(
        'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
        [id, calendar, id, '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
      );
    }
  }

  it('takes the calendar and its events off the board at once, and keeps them off', async () => {
    await seedMade();
    await mount();

    await act(async () => {
      store.deleteCalendar(TEST);
    });
    // Before `settle()`: the optimistic pass, so the sheet closes onto a board without them.
    expect(store.calendars.map((it) => it.id)).toEqual([USER.id]);
    expect(store.events.map((event) => event.id)).toEqual(['e1']);

    await settle();
    expect(store.calendars.map((it) => it.id)).toEqual([USER.id]);
    expect(store.events.map((event) => event.id)).toEqual(['e1']);
    const queued = await database.getAll<{ data: string }>('SELECT data FROM ps_crud');
    expect(queued.filter((row) => row.data.includes('"op":"DELETE"'))).toHaveLength(2);
  });

  it('will not delete the account’s own Personal, which sign-in would only make again', async () => {
    await seedMade();
    await mount();

    expect(deletableCalendars(store.calendars, USER.id).map((it) => it.id)).toEqual([TEST]);
    await act(async () => {
      store.deleteCalendar(USER.id);
    });
    await settle();

    expect(store.calendars.map((it) => it.id)).toContain(USER.id);
    expect(store.events.map((event) => event.id)).toContain('e1');
  });

  it('will not delete a mirrored calendar, which leaves with its account', async () => {
    await seedMade();
    await database.execute('UPDATE calendar SET account_connection_id = ? WHERE id = ?', [
      'a1',
      TEST,
    ]);
    await mount();

    expect(deletableCalendars(store.calendars, USER.id)).toEqual([]);
    await act(async () => {
      store.deleteCalendar(TEST);
    });
    await settle();

    expect(store.calendars.map((it) => it.id)).toContain(TEST);
  });

  it('saves a draft still naming the deleted calendar into the default one, not nowhere', async () => {
    // The editor was open on an event in Test when Test went — here, or on another device.
    // Writing it to a calendar that no longer exists is a row the account refuses on upload,
    // which is the draft lost; the default calendar is where a draft naming none goes anyway.
    await seedMade();
    await mount();
    await act(async () => {
      store.deleteCalendar(TEST);
    });
    await settle();

    await act(async () => {
      store.save({ ...draft(), calendarId: TEST });
    });
    // The optimistic row already says where it went, so it agrees with the re-read (#252).
    expect(store.events.find((event) => event.title === 'Lunch')?.calendarId).toBe(USER.id);
    await settle();

    const rows = await database.getAll<{ title: string; calendar_id: string }>(
      "SELECT title, calendar_id FROM event WHERE title = 'Lunch'",
    );
    expect(rows).toEqual([{ title: 'Lunch', calendar_id: USER.id }]);
  });
});

describe('the reminders this phone kept to itself before 0005 (ADR-008)', () => {
  it('move onto their events when the calendar opens, so a second device sees them', async () => {
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
      ['e1', USER.id, 'Dentist', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
    );
    await database.execute('INSERT INTO event_local (id, alerts, alarm) VALUES (?,?,1)', [
      'e1',
      '[10,60]',
    ]);

    await mount();

    expect(store.events[0]).toMatchObject({ alerts: [10, 60], alarm: true });
    expect(await database.get('SELECT alerts, alarm FROM event WHERE id = ?', ['e1'])).toEqual({
      alerts: '[10,60]',
      alarm: 1,
    });
    expect(await database.getAll('SELECT id FROM event_local')).toEqual([]);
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
          ownColour: '#E11D48',
          tags: ['Exam'],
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

  it('bring their own colour and tags with them, onto the row the account receives (ADR-010)', async () => {
    await seedCalendar();
    seedLocal();

    await mount();

    const [row] = await database.getAll<{ colour: string | null; tags: string }>(
      'SELECT colour, tags FROM event',
    );
    expect(row?.colour).toBe('#E11D48');
    expect(JSON.parse(row?.tags ?? '[]')).toEqual(['Exam']);
    expect(store.events[0]?.ownColour).toBe('#E11D48');
    expect(store.events[0]?.tags).toEqual(['Exam']);
  });

  it('leave the local store empty, so the next launch does not copy them again', async () => {
    await seedCalendar();
    seedLocal();

    await mount();

    expect(localStorage.getItem(EVENTS_KEY)).toBe('[]');
    const rows = await database.getAll('SELECT id FROM event');
    expect(rows).toHaveLength(1);
  });

  it('are nothing at all on a device that was never written to', async () => {
    await seedCalendar();
    expect(localStorage.getItem(EVENTS_KEY)).toBeNull();

    await mount();

    const rows = await database.getAll('SELECT id FROM event');
    expect(rows).toEqual([]);
    expect(localStorage.getItem(EVENTS_KEY)).toBeNull();
  });

  it('are left alone when the account already has its own calendar of them', async () => {
    // Nothing to move: the local store was never written on this device.
    await seedCalendar();
    await database.execute(
      'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
      ['e1', USER.id, 'Already synced', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
    );

    await mount();

    expect(store.events.map((event) => event.title)).toEqual(['Already synced']);
  });
});

describe('replicating, while somebody is signed in (NFR-2)', () => {
  /** The connector `connect` was handed — the object that decides what the device syncs as. */
  function connector(): PowerSyncBackendConnector {
    return connect.mock.calls[0]?.[0] as PowerSyncBackendConnector;
  }

  it('connects, because a local database that never replicates is not sync', async () => {
    await seedCalendar();

    await mount();

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('connects over a WebSocket, because the HTTP stream never answers on Android (#98)', async () => {
    // Over HTTP the device sent `POST /sync/stream` and `expo/fetch` never resolved it — no
    // headers, no error, `connecting` until cancelled. The same session over a WebSocket was
    // `connected` and had applied a checkpoint within half a second.
    await seedCalendar();

    await mount();

    expect(connect.mock.calls[0]?.[1]).toMatchObject({
      connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET,
    });
  });

  it('authenticates as the session rather than with a token of its own', async () => {
    // One identity, two enforcement points: `auth.user_id()` in the sync streams and `auth.uid()`
    // in the RLS policies read the same claim from this same token. A second token here would
    // quietly decouple what the device may read from what it may write.
    await seedCalendar();
    await mount();

    const credentials = (await connector().fetchCredentials()) as PowerSyncCredentials;

    expect(credentials.token).toBe(TOKEN);
    expect(credentials.endpoint).toBe(ENDPOINT);
  });

  it('stays local in a build with no PowerSync instance configured', async () => {
    // The same supported nowhere-to-sync-to state `supabaseClient()` answering null is. The
    // calendar still has to work; it simply has nothing to replicate with.
    vi.stubEnv('EXPO_PUBLIC_POWERSYNC_URL', undefined);
    await seedCalendar();

    await mount();

    expect(connect).not.toHaveBeenCalled();
    expect(store.ready).toBe(true);
  });

  it('closes the connection when the tree goes away, and keeps the rows', async () => {
    // Closing the app is not leaving the account. Clearing here would mean a force-quit emptied
    // the calendar of a device that is still signed in.
    await seedCalendar();
    const unmount = await mount();

    unmount();

    expect(disconnect).toHaveBeenCalled();
    expect(cleared).not.toHaveBeenCalled();
  });

  it('keeps the board exactly as it is when the person signs out (#106)', async () => {
    // The owner's call: Settings promises that signing out leaves this device's calendar as it
    // is, and that promise wins over clearing the rows for a phone that might be handed on. If
    // somebody else signs in, their account's replication replaces the board.
    await seedCalendar();
    await mount();
    await act(async () => {
      store.save(draft());
    });
    await settle();

    await act(async () => {
      signOut();
    });
    await settle();

    expect(cleared).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
    expect(store.ready).toBe(true);
    expect(store.events.map((event) => event.title)).toEqual(['Lunch']);
  });

  it('leaves a phone that has never signed in on its own local calendar (#106)', async () => {
    // Keeping an account's board is only for a device that has held one. With no account
    // calendar in SQLite, signed out is FR-1's anonymous local mode, exactly as before.
    signOut();
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([{ ...draft(), id: 'local-1', title: 'Typed on this phone' }]),
    );

    await mount();

    expect(connect).not.toHaveBeenCalled();
    expect(store.ready).toBe(true);
    // The local store's own event, which nothing in SQLite could have produced.
    expect(store.events.map((event) => event.title)).toEqual(['Typed on this phone']);
    expect(await database.getAll('SELECT id FROM event')).toEqual([]);
  });

  it('still reads that calendar on a later launch with nobody signed in (#106)', async () => {
    await seedCalendar();
    const unmount = await mount();
    await act(async () => {
      store.save(draft());
    });
    await settle();
    await act(async () => {
      signOut();
    });
    await settle();
    unmount();

    // The fake client's session is gone now, so this mount starts signed out.
    await mount();

    expect(connect).toHaveBeenCalledTimes(1);
    expect(store.ready).toBe(true);
    expect(store.events.map((event) => event.title)).toEqual(['Lunch']);
  });

  describe('the data source it reports to Settings', () => {
    /** A status change, the way PowerSync announces one to its listeners. */
    async function announce(connected: boolean): Promise<void> {
      type Listener = { statusChanged?: (status: { connected: boolean }) => void };
      const observer = database as unknown as {
        iterateListeners(each: (listener: Listener) => void): void;
      };
      await act(async () => {
        observer.iterateListeners((listener) => listener.statusChanged?.({ connected }));
      });
    }

    it('is waiting until the connection is up, then synced, then waiting again when it drops', async () => {
      await seedCalendar();
      await mount();
      expect(store.source).toBe('waiting');

      await announce(true);
      expect(store.source).toBe('synced');

      await announce(false);
      expect(store.source).toBe('waiting');
    });

    it('is the held calendar once the person signs out (#106)', async () => {
      await seedCalendar();
      await mount();
      await act(async () => {
        signOut();
      });
      await settle();

      expect(store.source).toBe('held');
    });

    describe('a connection the account refuses (#117)', () => {
      /** PowerSync's status after a failed attempt, carrying the error that ended it. */
      async function fail(message: string): Promise<void> {
        type Listener = {
          statusChanged?: (status: { connected: boolean; downloadError?: Error }) => void;
        };
        const observer = database as unknown as {
          iterateListeners(each: (listener: Listener) => void): void;
        };
        const downloadError = new Error(message);
        await act(async () => {
          observer.iterateListeners((listener) =>
            listener.statusChanged?.({ connected: false, downloadError }),
          );
        });
      }

      // The instance refusing the token's key: what #94 looked like before the JWKS was set.
      const REFUSED = 'PSYNC_S2101: Could not find an appropriate key in the keystore';

      it('is stated once a refusal survives the retry with fresh credentials', async () => {
        // PowerSync invalidates the credentials on a `PSYNC_S21` error and asks for them again, so
        // an expired token recovers on the next attempt. The second refusal is the one that will not.
        await seedCalendar();
        await mount();

        await fail(REFUSED);
        expect(notices.pending).not.toContain('connection');

        await fail(REFUSED);
        expect(notices.pending).toContain('connection');
      });

      it('says nothing about being offline, however long it lasts', async () => {
        await seedCalendar();
        await mount();

        for (let attempt = 0; attempt < 5; attempt += 1) {
          await fail('Network request failed');
        }

        expect(notices.pending).not.toContain('connection');
      });

      it('clears itself when a connection succeeds', async () => {
        await seedCalendar();
        await mount();
        await fail(REFUSED);
        await fail(REFUSED);

        await announce(true);

        expect(notices.pending).not.toContain('connection');
      });

      it('stays away once dismissed, until a connection has worked and been refused again', async () => {
        await seedCalendar();
        await mount();
        await fail(REFUSED);
        await fail(REFUSED);

        await act(async () => notices.clear('connection'));
        await fail(REFUSED);
        expect(notices.pending).not.toContain('connection');

        await announce(true);
        await fail(REFUSED);
        await fail(REFUSED);
        expect(notices.pending).toContain('connection');
      });
    });

    it('is this device on a phone that has never signed in', async () => {
      signOut();

      await mount();

      expect(store.source).toBe('device');
    });
  });

  describe('when a different account signs in on a phone that held one (#111)', () => {
    const PREVIOUS = '22222222-2222-4222-8222-222222222222';

    /** The previous account's calendar, as its replication left it. */
    async function seedPreviousAccount(): Promise<void> {
      await database.execute(
        'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
        [PREVIOUS, PREVIOUS, 'Personal', '#3B82F6'],
      );
    }

    it('clears the previous account before connecting, so the new one can replace the board', async () => {
      // On the device PowerSync downloaded the new account's rows and refused to apply them —
      // "Could not apply checkpoint due to local data" — because the device's write target was a
      // checkpoint in the previous account's sequence, which the new account's stream never reports.
      await seedPreviousAccount();

      await mount();

      expect(cleared).toHaveBeenCalledTimes(1);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(cleared.mock.invocationCallOrder[0]).toBeLessThan(
        connect.mock.invocationCallOrder[0]!,
      );
    });

    it('says so when that drops writes still queued from the previous account', async () => {
      // They would be refused by RLS under the new session anyway; ADR-002 asks that the loss is
      // stated, and the `sync` notice's sentence is exactly this.
      await seedPreviousAccount();
      await database.execute(
        'INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz) VALUES (?,?,?,?,?,?)',
        ['e1', PREVIOUS, 'Queued', '2026-09-11T09:00:00Z', '2026-09-11T10:00:00Z', ZONE],
      );

      await mount();

      expect(cleared).toHaveBeenCalledTimes(1);
      expect(notices.pending).toContain('sync');
    });

    it('clears nothing when the same account signs back in', async () => {
      await seedCalendar();

      await mount();

      expect(cleared).not.toHaveBeenCalled();
      expect(connect).toHaveBeenCalledTimes(1);
      expect(notices.pending).toEqual([]);
    });
  });

  it('states a write the server threw away rather than losing it in silence', async () => {
    // ADR-002: a silent loss is a bug, a shown-and-explained loss is a design decision. The
    // connector discards a row no retry can fix — here RLS refusing it, `42501` — so the queue
    // behind it can move; this is the half that makes the person hear about it. Driven through
    // the real `uploadData` rather than by calling the callback, because what is being tested is
    // that the two halves are actually joined up.
    await seedCalendar();
    await mount();
    await act(async () => {
      store.save(draft());
    });
    await settle();

    upsertError = { code: '42501', message: 'new row violates row-level security policy' };
    await act(async () => {
      await connector().uploadData(database);
    });

    expect(notices.pending).toContain('sync');
  });

  it('keeps quiet about a write that is merely waiting for the network', async () => {
    // A transient failure is retried by PowerSync itself and the event is not lost, so saying so
    // would train the reader to ignore the one sentence that means something.
    await seedCalendar();
    await mount();
    await act(async () => {
      store.save(draft());
    });
    await settle();

    upsertError = { code: '08006', message: 'connection failure' };
    await act(async () => {
      await expect(connector().uploadData(database)).rejects.toBeTruthy();
    });

    expect(notices.pending).toEqual([]);
  });
});
