/**
 * The zone the calendar is read in (P1, FR-4).
 *
 * Every grid the board builds takes a time zone, and until this landed they all took the same
 * literal — `homeTimeZone` in `src/fixtures/calendar.ts`, hardcoded to the seed user's
 * Europe/Zagreb. That was honest while the board drew fixture data and dishonest the moment
 * anybody else ran it: P1's exit criterion is a calendar labelled *in the reader's own zone*,
 * and a constant cannot be one.
 *
 * It is a context rather than a function each screen calls for the reason `calendar-store.tsx`
 * is one: the board, the search screen, the Settings screen and the reminder scheduler must all
 * read the *same* zone. Four independent resolutions are four chances to disagree, and a board
 * drawing Monday while the alerts are laid down for Sunday is the class of bug this codebase
 * stores UTC instants to avoid.
 *
 * **It gates nothing.** The three storage providers draw nothing until their read lands, because
 * a frame drawn on the wrong Monday moves under the reader. The device's zone is synchronous —
 * there is no read to wait for and so no gate to justify.
 *
 * **The signed-in account's zone wins, and the phone's is the answer until it arrives.**
 * `GET /v1/me` carries `user.home_tz` (SSD §5) and `AuthProvider` already fetches it, so this
 * provider reads the profile rather than fetching anything itself — one session, one request, the
 * reason both are contexts. The account's zone is the one the reader chose; the phone's is where
 * the reader happens to be standing, and for somebody abroad those are different questions. The
 * Settings screen has shown them as two rows since P1 and they can now genuinely differ.
 *
 * **Nothing is gated on the profile.** It arrives a moment after the session does, and a calendar
 * that drew nothing until then would be held up by a feature the reader may never use — the same
 * argument `_layout.tsx` makes for `AuthProvider` itself. So the board is drawn in the phone's
 * zone and redrawn if the account's turns out to differ, which for almost everybody it does not.
 */
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './auth/session';

/**
 * The phone's IANA zone.
 *
 * `Intl` is the only source of it that needs no native module, and it is what the Settings
 * screen has always shown in its Device time zone row.
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Whether a zone can actually be read in.
 *
 * `home_tz` is a `text` column. This client writes a real IANA id into it at first sign-in, but
 * the row is the account's own and RLS lets the account update it, so the string coming back is
 * not one this app has necessarily produced. **Every grid the board builds passes the zone to
 * `Intl`, which throws on an unknown one** — so one bad value would not misdraw the calendar, it
 * would take the calendar down. Falling back to the phone is the same answer as being signed out.
 */
function usable(zone: string | null | undefined): zone is string {
  if (typeof zone !== 'string' || zone === '') return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const HomeTimeZoneContext = createContext<string | null>(null);

export interface HomeTimeZoneProviderProps {
  children: ReactNode;
  /**
   * The zone, outright. Only tests pass it, to pin one so a suite does not move with the machine
   * it runs on — and because it is a pin rather than a starting point it also stands in for the
   * account, which is what lets a tree be mounted without an `AuthProvider` over it.
   */
  initial?: string;
}

export function HomeTimeZoneProvider({ children, initial }: HomeTimeZoneProviderProps) {
  // Split rather than branched inside one component, so a pinned tree never calls `useAuth` and
  // so the hook below is never conditional.
  if (initial !== undefined) {
    return <HomeTimeZoneContext.Provider value={initial}>{children}</HomeTimeZoneContext.Provider>;
  }
  return <ResolvedHomeTimeZone>{children}</ResolvedHomeTimeZone>;
}

/** The shell's own resolution: the account's zone if there is one, else this phone's. */
function ResolvedHomeTimeZone({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const account = profile?.home_tz;
  return (
    <HomeTimeZoneContext.Provider value={usable(account) ? account : deviceTimeZone()}>
      {children}
    </HomeTimeZoneContext.Provider>
  );
}

/** The zone the calendar is read in. Throws outside the provider: there is no sensible default. */
export function useHomeTimeZone(): string {
  const zone = useContext(HomeTimeZoneContext);
  if (zone === null) throw new Error('useHomeTimeZone outside HomeTimeZoneProvider');
  return zone;
}
