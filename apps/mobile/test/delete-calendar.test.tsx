// @vitest-environment jsdom
/**
 * Settings → Calendar's deleting (#239, FR-2), from each row's X since #385, wired to the store.
 *
 * What is pinned down: only a calendar somebody made is offered, what is not offered is said, and
 * the press that deletes names the count and reaches the store. What the sheet says in each state
 * is `packages/ui`'s `delete-calendar-sheet.test.tsx`; what deleting does to the device is
 * `synced-calendar.test.tsx`'s.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import CalendarSettings from '../app/(app)/settings/calendar';
import type { Calendar, CalendarStore, StoredEvent } from '../src/calendar-store';
import type * as CalendarStoreModule from '../src/calendar-store';
import { renderScreen } from './screen';

const USER = { id: '2b2f0c9e-6a0e-4c1f-9f2e-6e0a3d5b7c11', email: 'dev@kairos.app' };

const fakeStore = vi.hoisted(() => ({
  calendars: [] as Calendar[],
  events: [] as StoredEvent[],
  deleteCalendar: (() => {}) as (id: string) => void,
  updateCalendar: (() => {}) as CalendarStore['updateCalendar'],
}));

vi.mock('../src/calendar-store', async (importOriginal) => {
  const original = await importOriginal<typeof CalendarStoreModule>();
  return {
    ...original,
    useCalendarStore: (): CalendarStore =>
      ({
        ...original.useCalendarStore(),
        source: 'synced',
        calendars: fakeStore.calendars,
        events: fakeStore.events,
        deleteCalendar: fakeStore.deleteCalendar,
        updateCalendar: fakeStore.updateCalendar,
      }) as CalendarStore,
  };
});

/** The account's own, under the account's id — what `ensureDefaultCalendar` makes. */
const PERSONAL: Calendar = {
  id: USER.id,
  name: 'Personal',
  colour: '#1A4FD6',
  visible: true,
  writable: true,
};
const TEST: Calendar = { id: 'c2', name: 'Test', colour: '#C026D3', visible: true, writable: true };
const GOOGLE: Calendar = {
  id: 'c3',
  name: 'Holidays',
  colour: '#B7791F',
  visible: true,
  writable: false,
  connectionId: 'a1',
};

function event(id: string, calendarId: string): StoredEvent {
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
    rrule: null,
  };
}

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

beforeEach(() => {
  vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      if (new URL(input).pathname === '/v1/connections') return Response.json({ data: [] });
      return Response.json({ data: { ...USER, display_name: null, home_tz: 'UTC', tier: 'free' } });
    }),
  );
  fakeStore.deleteCalendar = vi.fn();
  fakeStore.updateCalendar = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('deleting a calendar from Settings (#239)', () => {
  it('offers only a calendar somebody made, and deletes it with its events on the named press', async () => {
    fakeStore.calendars = [PERSONAL, TEST, GOOGLE];
    fakeStore.events = [event('e1', TEST.id), event('e2', TEST.id), event('e3', PERSONAL.id)];
    await renderCalendar();

    // #385: an X on the calendar somebody made, and none on the others — which the note explains.
    expect(screen.queryByRole('button', { name: 'Delete Personal' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Holidays' })).toBeNull();
    expect(screen.getByText(/Personal is your account’s own calendar, so it stays\./)).toBeTruthy();
    expect(screen.getByText(/leave with it: disconnect it in Accounts\./)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Test' }));
    await act(async () => {});
    expect(fakeStore.deleteCalendar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Test and 2 events' }));
    await act(async () => {});

    expect(fakeStore.deleteCalendar).toHaveBeenCalledWith(TEST.id);
    expect(screen.queryByRole('button', { name: 'Delete Test and 2 events' })).toBeNull();
  });

  it('offers nothing when nothing can go, and says why instead of just leaving it out', async () => {
    fakeStore.calendars = [PERSONAL, GOOGLE];
    fakeStore.events = [];
    await renderCalendar();

    expect(screen.queryByRole('button', { name: /^Delete / })).toBeNull();
    expect(screen.getByText(/Personal is your account’s own calendar, so it stays\./)).toBeTruthy();
  });

  it('makes a calendar from the + on the Calendars head (#385)', async () => {
    fakeStore.calendars = [PERSONAL];
    fakeStore.events = [];
    await renderCalendar();

    const plus = screen.getByRole('button', { name: 'New calendar' });
    expect(plus.textContent).toBe('');
    fireEvent.click(plus);
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
  });
});

describe('editing a calendar from Settings (#385)', () => {
  it('renames a calendar somebody made, from its pencil, when the sheet closes', async () => {
    fakeStore.calendars = [PERSONAL, TEST, GOOGLE];
    fakeStore.events = [];
    await renderCalendar();

    fireEvent.click(screen.getByRole('button', { name: /^Edit Test, colour / }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Reading group' } });
    expect(fakeStore.updateCalendar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(fakeStore.updateCalendar).toHaveBeenCalledWith(TEST.id, { name: 'Reading group' });
  });

  it('offers only the colour of a calendar made elsewhere, or the account’s own', async () => {
    fakeStore.calendars = [PERSONAL, TEST, GOOGLE];
    fakeStore.events = [];
    await renderCalendar();

    for (const pencil of [/^Edit Holidays, colour/, /^Edit Personal, colour/]) {
      fireEvent.click(screen.getByRole('button', { name: pencil }));
      expect(screen.queryByLabelText('Name')).toBeNull();
      expect(screen.getByText('Only a calendar made in Kairos can be renamed.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    }
    expect(fakeStore.updateCalendar).not.toHaveBeenCalled();
  });
});
