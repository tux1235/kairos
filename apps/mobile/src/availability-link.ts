/**
 * The availability link's calls to `services/api` (#468, D-2), for a respondent with no account.
 *
 * **Written to the contract proposed on #457, which isn't built yet.** Every path and field here
 * is that proposal; when #457 lands, this file is the one place the page meets the API, and the
 * one place to change if the agreed shape differs:
 *
 * - `GET /v1/availability/{token}` → `{ data: { job_name, horizon, window, slot_minutes } }`;
 *   404 or 410 when the link doesn't exist or has closed.
 * - `POST /v1/availability/{token}/responses` with `{ respondent_label, slots }` →
 *   `201 { data: { respondent_token } }`.
 * - `GET` / `PUT /v1/availability/{token}/responses/{respondent_token}` — reading and changing it.
 *
 * `slots` is `encodeSlots`' base64 bitmap from `horizon.start`, 1 = busy.
 *
 * **No bearer, deliberately.** `apiFetch` exists so every signed-in call carries the session; a
 * respondent has none, and the link's token in the path is the whole of their authority.
 *
 * The respondent token is kept in this browser's storage, keyed by the link, so opening the
 * same link again edits the answer instead of sending a second one. Storage can be refused (a
 * private window, blocked site data); then each visit answers afresh, which is never wrong.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AvailabilityLink } from '@kairos/ui';

function apiUrl(): string | undefined {
  return process.env.EXPO_PUBLIC_API_URL;
}

function url(path: string): string {
  return new URL(path, apiUrl()).toString();
}

interface LinkBody {
  job_name: string;
  horizon: { start: string; end: string; tz: string };
  window: { start: string; end: string };
  slot_minutes: number;
}

export type LinkResult =
  | { ok: true; link: AvailabilityLink }
  /** No such link, or it has expired. Only a new link helps. */
  | { ok: false; reason: 'closed' }
  /** The server couldn't be reached or answered badly. Trying again may help. */
  | { ok: false; reason: 'unavailable' };

export async function fetchLink(token: string): Promise<LinkResult> {
  if (apiUrl() === undefined) return { ok: false, reason: 'unavailable' };
  try {
    const response = await fetch(url(`/v1/availability/${encodeURIComponent(token)}`));
    if (response.status === 404 || response.status === 410) return { ok: false, reason: 'closed' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const { data } = (await response.json()) as { data: LinkBody };
    return {
      ok: true,
      link: {
        jobName: data.job_name,
        horizon: data.horizon,
        window: data.window,
        slotMinutes: data.slot_minutes,
      },
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export interface SavedResponse {
  label: string;
  /** The base64 bitmap. */
  slots: string;
  /** The rather-not bitmap (#383), on the same grid. Absent: nothing avoided. */
  avoid?: string;
}

function responsePath(token: string, respondentToken: string): string {
  return `/v1/availability/${encodeURIComponent(token)}/responses/${encodeURIComponent(respondentToken)}`;
}

/** The answer this browser sent before, if it still exists. */
export async function fetchSavedResponse(token: string): Promise<SavedResponse | null> {
  const respondentToken = await readRespondentToken(token);
  if (respondentToken === null) return null;
  try {
    const response = await fetch(url(responsePath(token, respondentToken)));
    if (!response.ok) return null;
    const { data } = (await response.json()) as {
      data: { respondent_label: string; slots: string; avoid?: string | null };
    };
    return {
      label: data.respondent_label,
      slots: data.slots,
      ...(data.avoid == null ? {} : { avoid: data.avoid }),
    };
  } catch {
    return null;
  }
}

export type SendResult = { ok: true } | { ok: false; reason: 'closed' | 'unavailable' };

/** Sends the answer, or changes the one this browser sent before. */
export async function sendResponse(token: string, answer: SavedResponse): Promise<SendResult> {
  if (apiUrl() === undefined) return { ok: false, reason: 'unavailable' };
  const body = JSON.stringify({
    respondent_label: answer.label,
    slots: answer.slots,
    ...(answer.avoid === undefined ? {} : { avoid: answer.avoid }),
  });
  const init = { headers: { 'Content-Type': 'application/json' }, body };
  try {
    const respondentToken = await readRespondentToken(token);
    if (respondentToken !== null) {
      const changed = await fetch(url(responsePath(token, respondentToken)), {
        ...init,
        method: 'PUT',
      });
      if (changed.ok) return { ok: true };
      if (changed.status === 410) return { ok: false, reason: 'closed' };
      // A 404 is an answer that has expired or gone: send it afresh below.
      if (changed.status !== 404) return { ok: false, reason: 'unavailable' };
    }
    const created = await fetch(url(`/v1/availability/${encodeURIComponent(token)}/responses`), {
      ...init,
      method: 'POST',
    });
    if (created.status === 404 || created.status === 410) return { ok: false, reason: 'closed' };
    if (!created.ok) return { ok: false, reason: 'unavailable' };
    const { data } = (await created.json()) as { data: { respondent_token: string } };
    await writeRespondentToken(token, data.respondent_token);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

const key = (token: string) => `kairos.availability.v1.${token}`;

async function readRespondentToken(token: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key(token));
  } catch {
    return null;
  }
}

async function writeRespondentToken(token: string, respondentToken: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key(token), respondentToken);
  } catch {
    // Refused storage: the answer is sent, it just can't be changed from this browser later.
  }
}

/**
 * A signed-in Kairos user's other way to answer (#525, #458): their calendars' busy time over
 * the job's dates, shared with its owner. These calls carry the user's bearer; the link's token
 * still names the job.
 */
export type SharingResult =
  | { ok: true; sharing: boolean }
  /** The link has closed (410), or there is no such link. */
  | { ok: false; reason: 'closed' }
  /** The session was refused (401): sign in again. */
  | { ok: false; reason: 'signed-out' }
  | { ok: false; reason: 'unavailable' };

async function freeBusy(
  token: string,
  bearer: string,
  method: 'GET' | 'PUT' | 'DELETE',
): Promise<SharingResult> {
  if (apiUrl() === undefined) return { ok: false, reason: 'unavailable' };
  try {
    // #716: a share after answering the grid here hands back that answer, for §9.4's funnel.
    const respondentToken = method === 'PUT' ? await readRespondentToken(token) : null;
    const response = await fetch(url(`/v1/availability/${encodeURIComponent(token)}/free-busy`), {
      method,
      headers: {
        Authorization: `Bearer ${bearer}`,
        ...(respondentToken === null ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(respondentToken === null
        ? {}
        : { body: JSON.stringify({ respondent_token: respondentToken }) }),
    });
    if (response.status === 401) return { ok: false, reason: 'signed-out' };
    if (response.status === 404 || response.status === 410) return { ok: false, reason: 'closed' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    if (method === 'DELETE') return { ok: true, sharing: false };
    const { data } = (await response.json()) as { data: { shared_at: string | null } };
    return { ok: true, sharing: data.shared_at !== null };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Whether this user shares their calendar with the job behind the link. */
export function readSharing(token: string, bearer: string): Promise<SharingResult> {
  return freeBusy(token, bearer, 'GET');
}

export function shareCalendar(token: string, bearer: string): Promise<SharingResult> {
  return freeBusy(token, bearer, 'PUT');
}

/** Stops sharing; a user who wasn't sharing gets the same answer. */
export function stopSharing(token: string, bearer: string): Promise<SharingResult> {
  return freeBusy(token, bearer, 'DELETE');
}
