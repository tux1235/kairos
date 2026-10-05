// @vitest-environment jsdom
/**
 * The zone the board is read in (P1, FR-4).
 *
 * Until this landed the home zone was a constant in `src/fixtures/calendar.ts`, so every phone
 * on earth drew Europe/Zagreb. What is guarded here is that the zone now *flows* — the board
 * derives today, the anchor and every grid from whatever zone it is handed, rather than from a
 * literal — and that a shell told nothing falls back to the phone's own zone, which is what
 * P1's exit criterion means by "their own time zone".
 *
 * The assertion is deliberately a *week boundary* rather than the header's zone caption: a
 * caption only proves a string was threaded through, whereas two zones either side of the
 * dateline put the board on two different weeks, which is the behaviour the plumbing exists for.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import CalendarScreen from '../app/(app)/index';
import { HomeTimeZoneProvider, useHomeTimeZone } from '../src/home-time-zone';
import { deviceTimeZone } from '../src/device-time-zone';
import { AuthProvider } from '../src/auth/session';
import { renderScreenReady, shownDayKeys } from './screen';

/**
 * 23:30 UTC on Sunday 13 September 2026 — late enough that the two zones below are on different
 * calendar days, and positioned so that those two days fall in different Monday-start weeks.
 */
const NOW = Date.parse('2026-09-13T23:30:00.000Z');
/** +12: already Monday 14 September, so the week is 14–20. */
const AUCKLAND = 'Pacific/Auckland';
/** −4: still Sunday 13 September, so the week is the one before, 7–13. */
const NEW_YORK = 'America/New_York';

/** Wide enough for the week view's seven columns; under 600dp it draws three. */
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the home time zone', () => {
  it('puts the board on the week that is current *there*', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, AUCKLAND);
    expect(shownDayKeys()[0]).toBe('2026-09-14');
  });

  it('draws a different week for the same instant in a zone behind it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, NEW_YORK);
    expect(shownDayKeys()[0]).toBe('2026-09-07');
  });

  it('names the zone it is reading in when it is not the phone’s own', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, AUCKLAND);
    // On the poster's line under the weekday, after the month and the week (#507).
    expect(screen.getByText((text) => text.endsWith(' · ' + AUCKLAND))).toBeTruthy();
  });

  it('falls back to the phone’s own zone when nothing supplies one', () => {
    // The harness pins a zone so the suites above it do not move with the machine; the shell
    // passes nothing, and this is the value it gets instead.
    expect(deviceTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});

/**
 * The account's own zone, once there is an account (FR-1, SSD §5 `user.home_tz`).
 *
 * **Two different questions, and the Settings screen has shown them as two rows since P1.** The
 * account's zone is the one the reader chose; the device's is where the reader happens to be
 * standing. For somebody at home they are the same string and none of this is visible; for
 * somebody abroad the calendar has to keep reading in the zone their week is actually organised
 * in, or every appointment moves by the offset between them.
 *
 * The profile is fetched by `AuthProvider` and read from here, rather than fetched twice.
 */
describe('the signed-in account’s zone', () => {
  const USER = { id: '4a6d3a6e-2a3f-4a7e-9a6c-1f2d3e4b5a60', email: 'dev@kairos.app' };
  const API_URL = 'https://api.kairos.test';
  /** The account's zone, and deliberately not one any machine running this suite is in. */
  const ACCOUNT_ZONE = 'Pacific/Auckland';

  let zone: string;

  function Probe() {
    zone = useHomeTimeZone();
    return null;
  }

  /** Just enough Supabase to report a session; `auth-session.test.tsx` covers the rest. */
  function signedIn(): SupabaseClient {
    return {
      auth: {
        onAuthStateChange(listener: (event: string, session: unknown) => void) {
          listener('INITIAL_SESSION', { access_token: 'token', user: USER });
          return { data: { subscription: { unsubscribe() {} } } };
        },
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

  /** `GET /v1/me`, answering with whatever `home_tz` a test wants to see come back. */
  function stubProfile(home_tz: string) {
    process.env.EXPO_PUBLIC_API_URL = API_URL;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ data: { ...USER, display_name: null, home_tz, tier: 'free' } }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          ),
      ),
    );
  }

  /** The shell's own nesting: auth outermost, the zone provider directly inside it. */
  async function mount() {
    render(
      <AuthProvider client={signedIn()}>
        <HomeTimeZoneProvider>
          <Probe />
        </HomeTimeZoneProvider>
      </AuthProvider>,
    );
    // The session lands, the account rows go up, and the profile read answers — all in microtasks.
    await act(async () => {});
    await act(async () => {});
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EXPO_PUBLIC_API_URL;
  });

  it('is what the board reads in, not the phone’s', async () => {
    stubProfile(ACCOUNT_ZONE);

    await mount();

    expect(zone).toBe(ACCOUNT_ZONE);
    expect(zone).not.toBe(deviceTimeZone());
  });

  it('leaves the phone’s zone alone when there is no profile to read one from', async () => {
    // No API configured is the ordinary state of a local-only build, and of this harness. It is
    // not a failure, so nothing changes and nothing is said.
    await mount();

    expect(zone).toBe(deviceTimeZone());
  });

  it('falls back rather than taking the calendar down on a zone Intl cannot read', async () => {
    // `home_tz` is a `text` column and the row is the account's own to update. Every grid the
    // board builds hands the zone to `Intl`, which throws on an unknown one — so a single bad
    // string would not misdraw the calendar, it would stop it rendering at all.
    stubProfile('Mars/Olympus_Mons');

    await mount();

    expect(zone).toBe(deviceTimeZone());
  });
});
