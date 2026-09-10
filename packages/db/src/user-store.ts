import { createClient } from '@supabase/supabase-js';

/**
 * Mirrors `app_user` (`0001_init.sql`) — the signed-in caller's own profile row.
 *
 * `working_hours` is deliberately not here: it's a per-weekday time-of-day column in the DB and
 * a single civil-hour range in `packages/ui`'s `WorkingHours` (FR-15) — different shapes, not
 * different encodings of one — so `openapi.yaml`'s `User` leaves it out until the two are
 * reconciled (Dev A's review, #57), and this type follows the contract.
 */
export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  home_tz: string;
  tier: 'free' | 'personal' | 'lifetime' | 'organisation' | 'institution';
}

/**
 * `not_found` covers both "no such row" and "a row that isn't yours" for the same reason it does
 * in `EventStoreErrorKind` — RLS makes the two indistinguishable. For `app_user` specifically it
 * also covers a third case that is not an error elsewhere in this codebase: a caller who has
 * signed in but never had their `app_user` row created. `0002_rls_policies.sql`'s own comment
 * says that row is inserted by the client on first sign-in, not by a database trigger, so a
 * brand-new account can reach here before it exists. `GET /v1/me` answers `404` for it rather
 * than creating a row: the server has no sensible `home_tz` to fill in (the column defaults to
 * `'UTC'`, a confidently wrong answer), only the client knows the device's zone at sign-up.
 */
export type UserStoreErrorKind = 'not_found';

export type UserResult<T> = { ok: true; value: T } | { ok: false; error: UserStoreErrorKind };

export interface UserStore {
  getCurrentUser(): Promise<UserResult<UserProfile>>;
}

const USER_COLUMNS = 'id, email, display_name, home_tz, tier';

/**
 * A Supabase-backed user store, scoped to one signed-in user's access token — same shape as
 * `createSupabaseEventStore`. `app_user_select_own` (`0002_rls_policies.sql`) is the only
 * authorisation check; this file does not re-derive `auth.uid()` itself, it lets Postgres do it.
 */
export function createSupabaseUserStore(
  url: string,
  anonKey: string,
  accessToken: string,
): UserStore {
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async getCurrentUser() {
      const { data, error } = await client.from('app_user').select(USER_COLUMNS).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return { ok: false, error: 'not_found' };
      return { ok: true, value: data as UserProfile };
    },
  };
}
