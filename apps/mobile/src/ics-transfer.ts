/**
 * A calendar in and out as an `.ics` file (#72, FR-10's client half) — `GET /v1/calendars/:id/ics`
 * and `POST /v1/calendars/:id/import`, built by #61 and #70.
 *
 * **Both halves go through the server,** so both need an account's calendar: the codecs live in
 * `services/integrations`, and an imported event reaches this phone the way any other does, by
 * replicating back.
 *
 * **What neither half carries yet is a change to one occurrence** — one cancelled, or one moved.
 * Export writes series masters only (#205); import ignores `EXDATE` and turns a `RECURRENCE-ID`
 * into an event of its own (#223). Each is counted here so the screen can say so before it
 * happens, which is #72's own rule for a loss (the owner's call, 2026-09-19).
 */
import { apiFetch } from './auth/api';
import type { StoredEvent } from './calendar-store';

type Failure = { ok: false; reason: 'unconfigured' | 'unavailable' };

export type ExportResult = { ok: true; ics: string } | Failure;

/** A `VEVENT` the server could not place, with its reason (`SkippedVevent` in `ics-import.ts`). */
export interface SkippedEvent {
  uid: string | null;
  reason: string;
}

export type ImportResult = { ok: true; imported: number; skipped: SkippedEvent[] } | Failure;

/** Occurrences changed one at a time that a transfer will not carry as they are. */
export interface OccurrenceLosses {
  cancelled: number;
  moved: number;
}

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
      data: { imported: unknown[]; skipped: SkippedEvent[] };
    };
    return { ok: true, imported: body.data.imported.length, skipped: body.data.skipped };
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
export async function subscribeFeed(token: string, url: string): Promise<SubscribeResult> {
  if (!configured()) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/calendars/subscriptions', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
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

/** What exporting `calendarId` leaves out: its series' cancelled and moved occurrences. */
export function exportLosses(events: readonly StoredEvent[], calendarId: string): OccurrenceLosses {
  let cancelled = 0;
  let moved = 0;
  for (const event of events) {
    if (event.calendarId !== calendarId) continue;
    cancelled += event.exdates?.length ?? 0;
    moved += event.overrides?.length ?? 0;
  }
  return { cancelled, moved };
}

/**
 * What importing `ics` will get wrong: each cancelled date (every value of every `EXDATE`) comes
 * back, and each moved occurrence (a `RECURRENCE-ID`) shows twice. Lines are unfolded first
 * (RFC 5545 §3.1), since a long `EXDATE` is exactly the kind of line that folds.
 */
export function importLosses(ics: string): OccurrenceLosses {
  let cancelled = 0;
  let moved = 0;
  for (const line of ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const name = /^([A-Za-z-]+)[;:]/.exec(line)?.[1]?.toUpperCase();
    if (name === 'EXDATE') {
      const value = line.slice(line.indexOf(':') + 1);
      cancelled += value.split(',').filter((it) => it.trim() !== '').length;
    } else if (name === 'RECURRENCE-ID') {
      moved += 1;
    }
  }
  return { cancelled, moved };
}
