/**
 * A calendar in and out as an `.ics` file (#72, FR-10's client half) — `GET /v1/calendars/:id/ics`
 * and `POST /v1/calendars/:id/import`, built by #61 and #70.
 *
 * **Both halves go through the server,** so both need an account's calendar: the codecs live in
 * `services/integrations`, and an imported event reaches this phone the way any other does, by
 * replicating back. Both carry a series' cancelled and moved occurrences (#205, #223, #159).
 */
import { apiFetch } from './auth/api';

type Failure = { ok: false; reason: 'unconfigured' | 'unavailable' };

export type ExportResult = { ok: true; ics: string } | Failure;

/** A `VEVENT` the server could not place, with its reason (`SkippedVevent` in `ics-import.ts`). */
export interface SkippedEvent {
  uid: string | null;
  reason: string;
}

/** `imported` is the id of every event the import wrote — new, or updated in place by its UID. */
export type ImportResult = { ok: true; imported: string[]; skipped: SkippedEvent[] } | Failure;

function configured(): boolean {
  return process.env.EXPO_PUBLIC_API_URL !== undefined;
}

export async function exportCalendar(token: string, calendarId: string): Promise<ExportResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch(`/v1/calendars/${encodeURIComponent(calendarId)}/ics`, token);
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    return { ok: true, ics: await response.text() };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export async function importCalendar(
  token: string,
  calendarId: string,
  ics: string,
): Promise<ImportResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch(
      `/v1/calendars/${encodeURIComponent(calendarId)}/import`,
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ics }),
      },
    );
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const body = (await response.json()) as {
      data: { imported: { id: string }[]; skipped: SkippedEvent[] };
    };
    return {
      ok: true,
      imported: body.data.imported.map((event) => event.id),
      skipped: body.data.skipped,
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export type SubscribeResult =
  | { ok: true; name: string }
  /** The server would not take the address at all: not http(s)/webcal, or malformed. */
  | { ok: false; reason: 'invalid' }
  /** The address answered, or failed to, with something that is not a calendar. */
  | { ok: false; reason: 'not-a-feed' }
  | Failure;

/**
 * Subscribes to a remote ICS feed (#160) — `POST /v1/calendars/subscriptions`. The server fetches
 * it once before it creates anything, so an address that is not a calendar now creates nothing;
 * the new calendar and its events then reach this phone by replicating, like any other.
 */
export async function subscribeFeed(
  token: string,
  url: string,
  overlay: boolean,
): Promise<SubscribeResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/calendars/subscriptions', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, overlay }),
    });
    if (response.status === 400) return { ok: false, reason: 'invalid' };
    if (!response.ok) {
      // `Feed unavailable` is the server's own title for a fetch that did not come back with a
      // calendar; any other failure is the server itself, which a retry is right about.
      const problem = (await response.json().catch(() => ({}))) as { title?: unknown };
      return {
        ok: false,
        reason: problem.title === 'Feed unavailable' ? 'not-a-feed' : 'unavailable',
      };
    }
    const body = (await response.json()) as { data: { name: string } };
    return { ok: true, name: body.data.name };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
