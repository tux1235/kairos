/**
 * The phone's IANA zone.
 *
 * `Intl` is the only source of it that needs no native module, and it is what the Settings
 * screen has always shown in its Device time zone row.
 *
 * **A module of its own, and it must import nothing from the app** (#99). `session.tsx` needs it
 * for the first-sign-in `app_user` row and `home-time-zone.tsx` needs it as the fallback, while
 * `home-time-zone.tsx` also reads `useAuth` from `session.tsx` — so living in either of them made
 * the two a require cycle, which Metro tolerates and warns can hand a caller an uninitialised value.
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
