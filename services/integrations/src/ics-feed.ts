/**
 * #160's groundwork — subscribing to a remote ICS feed (a read-only mirrored calendar refreshed
 * on a schedule). This file is the fetch-and-diff *logic* only: a conditional refresh against a
 * previous `ETag`/`Last-Modified`, and matching a fresh parse against what was there before,
 * keyed by `uid` — masters only, the same scope #157 and #159 already chose (`RECURRENCE-ID`
 * waits on #205's `event_exception` layer).
 *
 * Deliberately unwired: subscribing needs somewhere to persist a feed's URL and refresh state
 * (`calendar` has no columns for either) and a subscribe endpoint in `openapi.yaml` — both
 * `packages/db/migrations` and `packages/contracts`, which CLAUDE.md §2 reserves to a
 * three-developer sign-off, never touched unprompted. This half doesn't need one, so it's built
 * and tested now; the persistence and the endpoint are the next issue's, once that sign-off
 * lands.
 */
import type { EventInput } from '@kairos/db';
import { icsToEvents, type ImportResult } from './ics-import.js';

export interface IcsFeedFetchResult {
  status: 'ok' | 'not_modified' | 'error';
  body?: string;
  etag?: string;
  lastModified?: string;
  message?: string;
}

/** `webcal://` names the same plain-HTTPS transport under a different scheme — there is no
 * separate `webcal:` client to speak to. */
function toFetchableUrl(url: string): string {
  return url.replace(/^webcal:\/\//i, 'https://');
}

/**
 * Fetches a remote ICS feed with conditional headers, so an unchanged feed costs a `304` rather
 * than a full re-download (#160's second acceptance criterion). Never throws: a network failure
 * or a non-2xx/304 status becomes `{ status: 'error' }` so the caller can keep the last good
 * events rather than losing them (#160's third criterion) instead of the whole refresh failing.
 */
export async function fetchIcsFeed(
  url: string,
  previous: { etag?: string | null; lastModified?: string | null } = {},
): Promise<IcsFeedFetchResult> {
  const headers: Record<string, string> = {};
  if (previous.etag) headers['if-none-match'] = previous.etag;
  if (previous.lastModified) headers['if-modified-since'] = previous.lastModified;

  try {
    const response = await fetch(toFetchableUrl(url), { headers });
    if (response.status === 304) return { status: 'not_modified' };
    if (!response.ok) {
      return { status: 'error', message: `${response.status} ${response.statusText}` };
    }
    const body = await response.text();
    return {
      status: 'ok',
      body,
      etag: response.headers.get('etag') ?? undefined,
      lastModified: response.headers.get('last-modified') ?? undefined,
    };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

export interface FeedDiff {
  toCreate: EventInput[];
  toUpdate: { uid: string; input: EventInput }[];
  /** `uid`s present on the previous good refresh and no longer in this one. */
  toDelete: string[];
  /** The same per-`VEVENT` skip list `icsToEvents` returns — one bad entry never fails the whole
   * feed (#160's third criterion, same discipline as file import). */
  skipped: ImportResult['skipped'];
}

/**
 * Diffs a freshly fetched feed body against the `uid`s seen on the last good refresh. An event
 * with no `uid` can never be matched across refreshes and is always treated as new — RFC 5545
 * requires `UID` on a `VEVENT`, so a compliant publisher doesn't hit this.
 */
export function diffIcsFeed(
  previousUids: ReadonlySet<string>,
  ics: string,
  calendarId: string,
  defaultTz: string,
): FeedDiff {
  const { events, skipped } = icsToEvents(ics, calendarId, defaultTz);
  const toCreate: EventInput[] = [];
  const toUpdate: { uid: string; input: EventInput }[] = [];
  const seenUids = new Set<string>();

  for (const event of events) {
    if (event.uid === null || event.uid === undefined) {
      toCreate.push(event);
      continue;
    }
    seenUids.add(event.uid);
    if (previousUids.has(event.uid)) {
      toUpdate.push({ uid: event.uid, input: event });
    } else {
      toCreate.push(event);
    }
  }

  const toDelete = [...previousUids].filter((uid) => !seenUids.has(uid));
  return { toCreate, toUpdate, toDelete, skipped };
}
