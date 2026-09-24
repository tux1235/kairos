/**
 * The account's external calendar connections (#165, FR-2) — `/v1/connections*` in
 * `openapi.yaml`, built by #157.
 *
 * **What a connection can say is only what the contract carries:** its provider, a status, and
 * since `0008` the address it is signed in as (#211). When it last synced, and whether the
 * provider won a conflict (#210), are not on the wire, so nothing here pretends to know them. A
 * connection's own calendars do replicate (`calendar.account_connection_id`), which is the other
 * half of how Settings names it.
 */
import { apiFetch } from './auth/api';

/**
 * Mirrors `AccountConnection` in `openapi.yaml` by hand, for the reason `UserProfile` does in
 * `auth/api.ts`: the generated contract types are still unbuilt.
 */
export interface AccountConnection {
  id: string;
  provider: 'google' | 'microsoft' | 'caldav';
  status: 'active' | 'reauth_required' | 'revoked' | 'error';
  /**
   * The provider account's own address (`0008`, #211) — for Google, its primary calendar's id.
   * Optional as well as nullable: a row written before `0008` carries `null`, and a server
   * older than #211 does not send the field at all.
   */
  account_email?: string | null;
  created_at: string;
}

export type ConnectionsResult =
  | { ok: true; connections: AccountConnection[] }
  /** No API in this build. Nothing was asked and nothing is wrong. */
  | { ok: false; reason: 'unconfigured' }
  | { ok: false; reason: 'unavailable' };

export type StartResult =
  | { ok: true; url: string }
  /** The server refused the `redirect_to` we asked it to send the browser back to (#212). */
  | { ok: false; reason: 'rejected' }
  /** The server has no client registered with this provider. No retry supplies one (#158). */
  | { ok: false; reason: 'not-configured' }
  | { ok: false; reason: 'unconfigured' | 'unavailable' };

/** The providers connected through their own sign-in page. iCloud has none (`connectCalDav`). */
export type OAuthProvider = 'google' | 'microsoft';

function configured(): boolean {
  return process.env.EXPO_PUBLIC_API_URL !== undefined;
}

export async function listConnections(token: string): Promise<ConnectionsResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/connections', token);
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const body = (await response.json()) as { data: AccountConnection[] };
    return { ok: true, connections: body.data };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * The provider's consent screen to open — Google's, or Microsoft's for Outlook (#158).
 *
 * `redirectTo` is where the callback sends the browser once it is done (#212) — the same deep
 * link the caller hands `openAuthSessionAsync`, so the in-app browser closes itself instead of
 * leaving the person looking at raw JSON. The server checks it against its own allow-list and
 * answers `400` for anything else; that is a build talking to a server that does not know this
 * app's scheme, not an outage, so it gets its own reason rather than "Google can't be reached".
 */
export async function startConnection(
  token: string,
  provider: OAuthProvider,
  redirectTo: string,
): Promise<StartResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch(`/v1/connections/${provider}/start`, token, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ redirect_to: redirectTo }),
    });
    if (response.status === 400) return { ok: false, reason: 'rejected' };
    if (!response.ok) {
      const title = await problemTitle(response);
      return {
        ok: false,
        reason: title?.endsWith('is not configured') ? 'not-configured' : 'unavailable',
      };
    }
    const body = (await response.json()) as { data: { url: string } };
    return { ok: true, url: body.data.url };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Why an account action did not work, as far as the wire lets us tell (#251).
 *
 * These five exist because they have **different ways out**, not to enumerate failures: only
 * `unreachable` is the one "try again in a moment" is right about.
 */
export type FailureCause =
  /** Nothing answered — no API in this build, or the request never landed. A blip; retry. */
  | 'unreachable'
  /** The server has no such connection any more (404). Connecting again is the way back. */
  | 'gone'
  /**
   * The stored credentials are unusable — the provider rejected the grant, or they no longer
   * decrypt (`code: reauth_required`, #257). Only reconnecting the account helps.
   */
  | 'reauth'
  /** This server cannot talk to the provider at all. Nothing the person does here helps. */
  | 'not-configured'
  /** The server answered and refused. Not a blip, but not a cause we can name either. */
  | 'refused';

/**
 * What an account action did, and what the server said when it didn't (#251).
 *
 * This used to be a bare `boolean`. #234 had already put the real cause in the problem response's
 * `detail` — a missing `KAIROS_TOKEN_ENCRYPTION_KEY` names itself, a rejected grant says so — and
 * this module dropped every word of it, leaving `accounts.tsx` one fixed sentence for every
 * failure there is. On a device that sentence was "try again in a moment" for a failure no retry
 * could clear.
 */
export type ActionResult = { ok: true } | { ok: false; cause: FailureCause; detail: string | null };

/** A failure's `title`, or `null` when its body is not the problem shape. */
async function problemTitle(response: Response): Promise<string | null> {
  try {
    const { title } = (await response.json()) as { title?: unknown };
    return typeof title === 'string' ? title : null;
  } catch {
    return null;
  }
}

/**
 * Connects an iCloud account with its Apple ID and an app-specific password (#158). The server
 * checks the password against iCloud before it keeps anything, so a refused one is a `400`
 * `reauth_required` — the `'reauth'` cause — and creates nothing.
 */
export async function connectCalDav(
  token: string,
  username: string,
  password: string,
): Promise<ActionResult> {
  return send('/v1/connections/caldav', token, 'POST', { username, password });
}

/** `{ ok: true }` when the server marked it disconnected. */
export async function disconnectConnection(token: string, id: string): Promise<ActionResult> {
  return send(`/v1/connections/${encodeURIComponent(id)}`, token, 'DELETE');
}

/** `{ ok: true }` when a pull-then-push ran to the end. */
export async function syncConnection(token: string, id: string): Promise<ActionResult> {
  return send(`/v1/connections/${encodeURIComponent(id)}/sync`, token, 'POST');
}

async function send(
  path: string,
  token: string,
  method: string,
  body?: object,
): Promise<ActionResult> {
  if (!configured()) return { ok: false, cause: 'unreachable', detail: null };
  let response: Response;
  try {
    response = await apiFetch(
      path,
      token,
      body === undefined
        ? { method }
        : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    );
  } catch {
    return { ok: false, cause: 'unreachable', detail: null };
  }
  if (response.ok) return { ok: true };

  // A failure body is not guaranteed to be the problem shape: `204`/empty, or a proxy's own HTML
  // in front of a server that never answered. Neither is a reason to lose the failure itself.
  let problem: { title?: unknown; detail?: unknown; code?: unknown } = {};
  try {
    problem = (await response.json()) as typeof problem;
  } catch {
    problem = {};
  }
  const title = typeof problem.title === 'string' ? problem.title : null;
  const detail = typeof problem.detail === 'string' ? problem.detail : null;
  const code = typeof problem.code === 'string' ? problem.code : null;
  return { ok: false, cause: causeOf(response.status, title, code), detail };
}

/**
 * Matching on `title` rather than `detail` is deliberate: the titles below are `services/api`'s
 * own — `problem('Google is not configured', …)`, `problem('Kairos is not configured', …)` — where
 * `detail` is whatever threw, which is a library's words and a library's to change.
 *
 * **Nothing here tries to read the cause out of `detail`.** A wrong `KAIROS_TOKEN_ENCRYPTION_KEY`
 * surfaces as OpenSSL's "unable to authenticate data", and pinning Kairos's copy to that string
 * would couple this file to Node's crypto internals. Telling a credentials failure from a
 * transient one is the server's to say, and since #257 it does: `code: reauth_required`.
 */
function causeOf(status: number, title: string | null, code: string | null): FailureCause {
  if (status === 404) return 'gone';
  if (code === 'reauth_required') return 'reauth';
  if (title !== null && title.endsWith('is not configured')) return 'not-configured';
  return 'refused';
}

/**
 * The connections Settings lists: every one but a disconnected one. `DELETE` only marks a row
 * `revoked` (#212), and an account the person just disconnected is not one they have.
 */
export function shownConnections(connections: AccountConnection[]): AccountConnection[] {
  return connections.filter((it) => it.status !== 'revoked');
}
