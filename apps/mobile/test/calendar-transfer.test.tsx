// @vitest-environment jsdom
/**
 * Settings → Calendar's import and export (#72, FR-10), wired to the server and the files.
 *
 * What is pinned down: nothing goes to the server until a calendar is chosen, a transfer that
 * loses changes to single occurrences waits for the press that accepts it, an export ends in the
 * share sheet with the server's own file, and an import's result — reasons included — is stated.
 * What the sheet says in each step is `packages/ui`'s `transfer-sheet.test.tsx`.
 *
 * **The calendar store is stood in for**, because only a signed-in phone has calendars and the
 * real one behind that is PowerSync's (`synced-calendar.test.tsx`). The rest — the session, the
 * server, the picker, the files and the share sheet — is the app's own code over the harness's
 * stubs.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import CalendarSettings from '../app/(app)/settings/calendar';
import type { Calendar, CalendarStore, DataSource, StoredEvent } from '../src/calendar-store';
import type * as CalendarStoreModule from '../src/calendar-store';
import { renderScreen } from './screen';
import { resetNavigation, router } from './expo-router';
import { documentPickerState } from './expo-document-picker';
import { fileSystemState } from './expo-file-system';
import { sharingState } from './expo-sharing';

const fakeStore = vi.hoisted(() => ({
  source: 'synced' as DataSource,
  calendars: [] as Calendar[],
  events: [] as StoredEvent[],
  /** #655: the calendars the screen made, and what it asked for. */
  created: [] as { name: string; colour: string; overlay?: boolean }[],
}));

vi.mock('../src/calendar-store', async (importOriginal) => {
  const original = await importOriginal<typeof CalendarStoreModule>();
  return {
    ...original,
    useCalendarStore: (): CalendarStore =>
      ({
        ...original.useCalendarStore(),
        source: fakeStore.source,
        calendars: fakeStore.calendars,
        events: fakeStore.events,
        createCalendar: (name: string, colour: string, overlay?: boolean) => {
          fakeStore.created.push({ name, colour, overlay });
          return 'c-new';
        },
      }) as CalendarStore,
  };
});

const API_URL = 'http://api.test';
const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };
const PERSONAL: Calendar = {
  id: 'c1',
  name: 'Personal',
  colour: '#1A4FD6',
  visible: true,
  writable: true,
};
const WORK: Calendar = {
  id: 'c2',
  name: 'Work',
  colour: '#2E7D32',
  visible: true,
  writable: true,
};
const ICS = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';

function fakeSupabase(): SupabaseClient {
  const session = { access_token: 'token-1', refresh_token: 'r', expires_at: 1, user: USER };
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

/** `services/api`'s two FR-10 routes, and what they were asked. */
const server = {
  status: 200,
  /** The ids of the events the import wrote, new or updated (the server keeps an updated one's). */
  imported: [] as string[],
  skipped: [] as { uid: string | null; reason: string }[],
  requests: [] as { method: string; path: string; body?: string }[],
  /** #160: what `POST /v1/calendars/subscriptions` answers. */
  subscribeStatus: 201,
  subscribeTitle: null as string | null,
  /** #655: how many imports answer 404 first, as for a calendar still on the sync queue. */
  unknownFor: 0,
};

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      const method = init.method ?? 'GET';
      if (url.pathname === '/v1/calendars/subscriptions') {
        server.requests.push({ method, path: url.pathname, body: init.body as string });
        if (server.subscribeStatus !== 201) {
          return Response.json(
            { title: server.subscribeTitle, status: server.subscribeStatus },
            { status: server.subscribeStatus },
          );
        }
        return Response.json({ data: { ...WORK, id: 'c9', name: 'UK holidays' } }, { status: 201 });
      }
      if (url.pathname.startsWith('/v1/calendars/')) {
        server.requests.push({ method, path: url.pathname, body: init.body as string });
        if (server.status !== 200) return new Response(null, { status: server.status });
        if (url.pathname.endsWith('/import') && server.unknownFor > 0) {
          server.unknownFor -= 1;
          return new Response(null, { status: 404 });
        }
        if (url.pathname.endsWith('/ics')) return new Response(ICS, { status: 200 });
        return Response.json({
          data: {
            imported: server.imported.map((id) => ({ id })),
            skipped: server.skipped,
          },
        });
      }
      // #250: the accounts sit above the board now, so a signed-in screen asks for them here too.
      // This suite is about import and export; it has no connected accounts and says so.
      if (url.pathname === '/v1/connections') return Response.json({ data: [] });
      // `/v1/me`, which AuthProvider reads on sign-in.
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
}

async function renderCalendar() {
  renderScreen(
    <CalendarSettings />,
    390,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    fakeSupabase(),
  );
  await act(async () => {});
}

async function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
}

function pickFile(name: string, text: string) {
  fileSystemState.files.set('file:///picked/' + name, text);
  documentPickerState.answer = {
    canceled: false,
    assets: [{ uri: 'file:///picked/' + name, name }],
  };
}

function series(id: string, calendarId: string, extra: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id,
    calendarId,
    title: id,
    startMs: 0,
    endMs: 3_600_000,
    allDay: false,
    colour: '#1A4FD6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: 'FREQ=WEEKLY',
    ...extra,
  } as StoredEvent;
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  fakeStore.source = 'synced';
  fakeStore.calendars = [PERSONAL, WORK];
  fakeStore.events = [];
  fakeStore.created = [];
  server.status = 200;
  server.unknownFor = 0;
  server.imported = [];
  server.skipped = [];
  server.requests = [];
  server.subscribeStatus = 201;
  server.subscribeTitle = null;
  documentPickerState.reset();
  fileSystemState.reset();
  sharingState.reset();
  stubApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

describe('where import and export are offered', () => {
  it('is under a signed-in account’s calendars', async () => {
    await renderCalendar();
    expect(screen.getByRole('button', { name: 'Import a file' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export a calendar' })).toBeTruthy();
  });

  it('draws a mark before a short word, and speaks the whole action (#385)', async () => {
    await renderCalendar();
    for (const [name, word] of [
      ['Import a file', 'Import'],
      ['Export a calendar', 'Export'],
      ['Subscribe to a calendar', 'Subscribe'],
    ]) {
      const button = screen.getByRole('button', { name });
      expect(button.textContent).toBe(word);
      expect(button.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it('imports only into a calendar Kairos may write to, and exports any (#295)', async () => {
    // A provider's read-only calendar and a feed are both `writable: false`: an import into the
    // first is refused at the provider's next push, and into the second is rewritten by the
    // feed's next refresh.
    const HOLIDAYS: Calendar = { ...WORK, id: 'c3', name: 'Holidays', writable: false };
    fakeStore.calendars = [PERSONAL, WORK, HOLIDAYS];
    pickFile('in.ics', ICS);
    await renderCalendar();

    await press('Import a file');
    expect(screen.getByRole('button', { name: 'Import into, Personal' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Import into, Holidays' })).toBeNull();
    await press('Cancel');

    await press('Export a calendar');
    expect(screen.getByRole('button', { name: 'Export, Holidays' })).toBeTruthy();
  });

  it('is not offered on a phone keeping an account’s calendars after signing out', async () => {
    fakeStore.source = 'held';
    await renderCalendar();
    expect(screen.queryByRole('button', { name: 'Import a file' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export a calendar' })).toBeNull();
  });
});

describe('subscribing to a feed (#160)', () => {
  async function subscribeTo(url: string) {
    await press('Subscribe to a calendar');
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: url } });
    await press('Subscribe');
  }

  it('sends the address once and says the calendar is coming', async () => {
    await renderCalendar();

    await subscribeTo('webcal://example.com/holidays.ics');

    expect(server.requests).toEqual([
      {
        method: 'POST',
        path: '/v1/calendars/subscriptions',
        body: JSON.stringify({ url: 'webcal://example.com/holidays.ics', overlay: true }),
      },
    ]);
    expect(screen.getByText(/Subscribed to UK holidays/)).toBeTruthy();
    expect(screen.queryByLabelText('Address')).toBeNull();
  });

  it('keeps the sheet open on an address that is not a calendar, and says so', async () => {
    server.subscribeStatus = 502;
    server.subscribeTitle = 'Feed unavailable';
    await renderCalendar();

    await subscribeTo('https://example.com/not-a-calendar');

    expect(screen.getByText(/Nothing at that address is a calendar/)).toBeTruthy();
    expect(screen.getByLabelText('Address')).toBeTruthy();
  });

  it('tells an address the server will not take apart from a server that is down', async () => {
    server.subscribeStatus = 400;
    await renderCalendar();
    await subscribeTo('ftp://example.com/x.ics');
    expect(screen.getByText(/starts webcal:\/\/ or https:\/\//)).toBeTruthy();

    server.subscribeStatus = 502;
    server.subscribeTitle = 'Database unavailable';
    await press('Subscribe');
    expect(screen.getByText(/can’t reach its server right now/)).toBeTruthy();
  });

  it('says a feed that stopped refreshing has, under its name', async () => {
    fakeStore.calendars = [PERSONAL, { ...WORK, name: 'UK holidays', feedFailed: true }];
    await renderCalendar();

    expect(screen.getByText('Didn’t refresh. Showing what it last had.')).toBeTruthy();
  });
});

describe('export', () => {
  it('asks which calendar, then shares the server’s file named after it', async () => {
    await renderCalendar();
    await press('Export a calendar');
    expect(server.requests).toEqual([]);

    await press('Export, Work');
    expect(server.requests).toEqual([{ method: 'GET', path: '/v1/calendars/c2/ics' }]);
    expect(sharingState.shared).toHaveLength(1);
    expect(sharingState.shared[0]?.url).toBe('file:///cache/Work.ics');
    expect(sharingState.shared[0]?.options).toMatchObject({ mimeType: 'text/calendar' });
    expect(fileSystemState.files.get('file:///cache/Work.ics')).toBe(ICS);
    expect(screen.queryByText(/Which calendar/)).toBeNull();
  });

  // #297: iOS will not present the share sheet over a modal still on its way out, and on build
  // 15 nothing appeared at all.
  it('asks for the share sheet only once the transfer sheet has gone', async () => {
    let sheetUp: boolean | null = null;
    sharingState.onShare = () => {
      sheetUp = screen.queryByText('Export calendar') !== null;
    };
    await renderCalendar();
    await press('Export a calendar');
    await press('Export, Work');

    expect(sheetUp).toBe(false);
    expect(sharingState.shared).toHaveLength(1);
  });

  it('says so when the share sheet does not open (#297, NFR-9)', async () => {
    sharingState.fails = true;
    await renderCalendar();
    await press('Export a calendar');
    await press('Export, Work');

    expect(screen.getByText(/share sheet didn’t open, so Work wasn’t exported/)).toBeTruthy();
  });

  it('exports the only calendar without asking which', async () => {
    fakeStore.calendars = [WORK];
    await renderCalendar();
    await press('Export a calendar');
    expect(server.requests).toEqual([{ method: 'GET', path: '/v1/calendars/c2/ics' }]);
    expect(sharingState.shared).toHaveLength(1);
  });

  // #205/#159: the file carries a cancelled and a moved occurrence now, so there is nothing to
  // warn about. The press on the calendar is the whole decision, as it is for any other.
  it('exports a calendar with changed occurrences on the one press, with no warning', async () => {
    fakeStore.events = [
      series('a', 'c2', { exdates: [1] }),
      series('b', 'c2', { overrides: [{ at: 2, patch: {} }] }),
    ];
    await renderCalendar();
    await press('Export a calendar');
    await press('Export, Work');

    expect(screen.queryByText(/cancelled occurrence/)).toBeNull();
    expect(server.requests).toEqual([{ method: 'GET', path: '/v1/calendars/c2/ics' }]);
    expect(sharingState.shared).toHaveLength(1);
  });

  it('states a failure, shares nothing, and tries again on the press', async () => {
    server.status = 502;
    await renderCalendar();
    await press('Export a calendar');
    await press('Export, Personal');

    expect(screen.getByText(/nothing was exported/)).toBeTruthy();
    expect(sharingState.shared).toEqual([]);
    server.status = 200;
    await press('Try again');
    expect(sharingState.shared).toHaveLength(1);
  });
});

describe('import', () => {
  it('does nothing when the picker is closed with no file', async () => {
    await renderCalendar();
    await press('Import a file');
    expect(documentPickerState.opened).toEqual([
      { type: 'text/calendar', copyToCacheDirectory: true },
    ]);
    expect(screen.queryByText(/Which calendar/)).toBeNull();
  });

  it('sends the picked file into the chosen calendar and reports what came in', async () => {
    pickFile('term.ics', ICS);
    server.imported = Array.from({ length: 41 }, (_, i) => `new-${i}`);
    server.skipped = [{ uid: 'x', reason: 'missing DTEND' }];
    await renderCalendar();
    await press('Import a file');
    expect(screen.getByText('term.ics')).toBeTruthy();

    await press('Import into, Work');
    expect(server.requests).toEqual([
      { method: 'POST', path: '/v1/calendars/c2/import', body: JSON.stringify({ ics: ICS }) },
    ]);
    expect(screen.getByText('41 events imported into Work.')).toBeTruthy();
    expect(screen.getByText('missing DTEND')).toBeTruthy();
    await press('Done');
    expect(screen.queryByText(/imported into Work/)).toBeNull();
  });

  it('makes a new overlay named after the file, and waits for the server to know it (#655)', async () => {
    pickFile('Timetable.ics', ICS);
    server.imported = ['new-1', 'new-2'];
    server.unknownFor = 1;
    await renderCalendar();
    await press('Import a file');

    await press('Import into, a new overlay calendar');
    // A colour neither of the two calendars has.
    expect(fakeStore.created).toHaveLength(1);
    expect(fakeStore.created[0]).toMatchObject({ name: 'Timetable', overlay: true });
    expect([PERSONAL.colour, WORK.colour]).not.toContain(fakeStore.created[0]?.colour);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });

    expect(server.requests.map((it) => it.path)).toEqual([
      '/v1/calendars/c-new/import',
      '/v1/calendars/c-new/import',
    ]);
    expect(screen.getByText('2 events imported into Timetable.')).toBeTruthy();
  });

  it('asks where a file goes even with one calendar, because a new overlay is a choice (#655)', async () => {
    pickFile('term.ics', ICS);
    fakeStore.calendars = [WORK];
    await renderCalendar();
    await press('Import a file');

    expect(server.requests).toEqual([]);
    expect(screen.getByRole('button', { name: 'Import into, Work' })).toBeTruthy();
  });

  it('says which events the calendar already had were updated rather than imported', async () => {
    pickFile('term.ics', ICS);
    fakeStore.events = [series('e1', 'c2'), series('e2', 'c2')];
    server.imported = ['e1', 'e2', 'e3'];
    await renderCalendar();
    await press('Import a file');
    await press('Import into, Work');

    expect(
      screen.getByText('1 event imported into Work. 2 were already there and were updated.'),
    ).toBeTruthy();
  });

  // #223: the server reads `EXDATE` and `RECURRENCE-ID` now, so the warning that said it could
  // not is gone, and a Google export goes in on the one press.
  it('imports a file with moved and cancelled occurrences on the one press (#223)', async () => {
    pickFile(
      'google.ics',
      'BEGIN:VEVENT\r\nEXDATE:20260901T090000Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nRECURRENCE-ID:20260908T090000Z\r\nEND:VEVENT\r\n',
    );
    await renderCalendar();
    await press('Import a file');
    await press('Import into, Personal');

    expect(screen.queryByText(/show twice/)).toBeNull();
    expect(server.requests).toHaveLength(1);
  });
});

describe('a file or a feed opened in Kairos from elsewhere (#633)', () => {
  afterEach(() => resetNavigation());

  it('starts an import of the opened file, as if it had been picked', async () => {
    fileSystemState.files.set('file:///Inbox/term%20dates.ics', ICS);
    router.replace(
      '/settings/calendar?import=' + encodeURIComponent('file:///Inbox/term%20dates.ics'),
    );
    await renderCalendar();

    expect(screen.getByText('term dates.ics')).toBeTruthy();
    await press('Import into, Work');
    expect(server.requests).toEqual([
      { method: 'POST', path: '/v1/calendars/c2/import', body: JSON.stringify({ ics: ICS }) },
    ]);
  });

  it('says so when the opened file can’t be read', async () => {
    router.replace('/settings/calendar?import=' + encodeURIComponent('content://gone/1'));
    await renderCalendar();

    expect(screen.getByText(/couldn’t read that file/)).toBeTruthy();
    expect(server.requests).toEqual([]);
  });

  it('opens Subscribe with the opened address filled in, and sends nothing until pressed', async () => {
    router.replace(
      '/settings/calendar?subscribe=' + encodeURIComponent('webcal://example.com/holidays.ics'),
    );
    await renderCalendar();

    expect((screen.getByLabelText('Address') as HTMLInputElement).value).toBe(
      'webcal://example.com/holidays.ics',
    );
    expect(server.requests).toEqual([]);
    await press('Subscribe');
    expect(server.requests).toEqual([
      {
        method: 'POST',
        path: '/v1/calendars/subscriptions',
        body: JSON.stringify({ url: 'webcal://example.com/holidays.ics', overlay: true }),
      },
    ]);
  });

  it('asks a phone with no account to sign in first', async () => {
    fakeStore.source = 'device';
    router.replace(
      '/settings/calendar?subscribe=' + encodeURIComponent('webcal://example.com/holidays.ics'),
    );
    await renderCalendar();

    expect(screen.getByText(/Sign in to add a calendar to Kairos/)).toBeTruthy();
    expect(screen.queryByLabelText('Address')).toBeNull();
  });
});
