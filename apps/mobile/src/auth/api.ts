/**
 * How this app calls `services/api` (#73, FR-1).
 *
 * **One function, so there is one place the token is attached.** Every route in `openapi.yaml`
 * answers 401 without a bearer — `storeFor`/`userStoreFor` in `services/api/src/app.ts` hand the
 * caller's token straight to Supabase and let RLS be the authorisation boundary — so a request
 * built by hand somewhere else is a request that fails, or worse, one that quietly reads the dev
 * store's fixtures. `GET /v1/me` is the only caller today; everything the app draws comes from
 * the device's own SQLite (ADR-002), not from here.
 *
 * The base URL is configuration for the same reason the Supabase one is: a staging API is an
 * environment change, not a code change. Unset means there is no API to call, which is the
 * signed-out local calendar's normal state and not an error.
 */
/**
 * Read on each call rather than captured at import. Metro inlines `process.env.EXPO_PUBLIC_*`
 * wherever it appears, so this is the same constant in a bundle — and a function the tests can
 * point at a stub server instead of a module-level binding fixed before they load.
 */
function apiUrl(): string | undefined {
  return process.env.EXPO_PUBLIC_API_URL;
}

/**
 * The caller's own `app_user` row as `GET /v1/me` returns it.
 *
 * Mirrors `UserProfile` in `packages/db/src/user-store.ts` rather than importing it: that package
 * is Dev B's stream and is not a dependency of `apps/mobile`. The generated
 * `packages/contracts` types that would replace this by-hand copy are still unbuilt (Dev B's
 * queue) — when they land, this interface is what they replace.
 */
export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  home_tz: string;
  tier: 'free' | 'personal' | 'lifetime' | 'organisation' | 'institution';
}

export type ProfileResult =
  | { ok: true; profile: UserProfile }
  /** No API configured, or nobody signed in. Nothing was asked and nothing is wrong. */
  | { ok: false; reason: 'unconfigured' }
  /** Signed in, but no `app_user` row yet — `/v1/me`'s documented 404 for a new account. */
  | { ok: false; reason: 'no-account' }
  | { ok: false; reason: 'unavailable' };

/** A request to `services/api` carrying the session. The one place `Authorization` is set. */
export function apiFetch(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  const base = apiUrl();
  if (base === undefined) throw new Error('EXPO_PUBLIC_API_URL is not set');
  return fetch(new URL(path, base).toString(), {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
}

export async function fetchProfile(token: string): Promise<ProfileResult> {
  if (apiUrl() === undefined) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/me', token);
    // Expected on a brand-new account: `0002_rls_policies.sql` leaves the row to the client on
    // first sign-in, and the server refuses to invent one because only the device knows the
    // zone to put in it. `session.tsx` creates it; this is what the race looks like from here.
    if (response.status === 404) return { ok: false, reason: 'no-account' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const body = (await response.json()) as { data: UserProfile };
    return { ok: true, profile: body.data };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
