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
 * **Where the signed-in user's `home_tz` will come from.** `resolve` below is the whole seam.
 * `GET /v1/me` carries the account's zone (SSD §5, `user.home_tz`), and when that endpoint is
 * ratified and an auth session exists to call it with, this provider grows a fetch and a piece
 * of state and no consumer moves. Today there is neither — the endpoint is an unmerged proposal
 * against a frozen contract and `apps/mobile` holds no session — so the phone's own zone is the
 * answer, which is a better one than a foreign city either way.
 */
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

/**
 * The phone's IANA zone.
 *
 * `Intl` is the only source of it that needs no native module, and it is what the Settings
 * screen has always shown in its Device time zone row.
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

const HomeTimeZoneContext = createContext<string | null>(null);

export interface HomeTimeZoneProviderProps {
  children: ReactNode;
  /** Overrides the device's zone. Only tests pass it, to start from a known one. */
  initial?: string;
}

export function HomeTimeZoneProvider({ children, initial }: HomeTimeZoneProviderProps) {
  return (
    <HomeTimeZoneContext.Provider value={initial ?? deviceTimeZone()}>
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
