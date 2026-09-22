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
  | { ok: false; reason: 'unconfigured' | 'unavailable' };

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
 * The Google consent screen to open.
 *
 * `redirectTo` is where the callback sends the browser once it is done (#212) — the same deep
 * link the caller hands `openAuthSessionAsync`, so the in-app browser closes itself instead of
 * leaving the person looking at raw JSON. The server checks it against its own allow-list and
 * answers `400` for anything else; that is a build talking to a server that does not know this
 * app's scheme, not an outage, so it gets its own reason rather than "Google can't be reached".
 */
export async function startGoogleConnection(
  token: string,
  redirectTo: string,
): Promise<StartResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/connections/google/start', token, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ redirect_to: redirectTo }),
    });
    if (response.status === 400) return { ok: false, reason: 'rejected' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const body = (await response.json()) as { data: { url: string } };
    return { ok: true, url: body.data.url };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** `true` when the server marked it disconnected. */
export async function disconnectConnection(token: string, id: string): Promise<boolean> {
  return send(`/v1/connections/${encodeURIComponent(id)}`, token, 'DELETE');
}

/** `true` when a pull-then-push ran to the end. */
export async function syncConnection(token: string, id: string): Promise<boolean> {
  return send(`/v1/connections/${encodeURIComponent(id)}/sync`, token, 'POST');
}

async function send(path: string, token: string, method: string): Promise<boolean> {
  if (!configured()) return false;
  try {
    return (await apiFetch(path, token, { method })).ok;
  } catch {
    return false;
  }
}

/**
 * The connections Settings lists: every one but a disconnected one. `DELETE` only marks a row
 * `revoked` (#212), and an account the person just disconnected is not one they have.
 */
export function shownConnections(connections: AccountConnection[]): AccountConnection[] {
  return connections.filter((it) => it.status !== 'revoked');
}
