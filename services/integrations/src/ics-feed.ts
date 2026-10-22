/**
 * #160 — a subscribed remote ICS feed: a read-only mirrored calendar (0011's `source = 'ics'`)
 * refreshed on a schedule. `fetchIcsFeed` is a conditional GET against the last `ETag`/
 * `Last-Modified`; `diffIcsFeed` matches a fresh parse against what was there before, keyed by
 * `UID`; `refreshIcsFeed` applies one refresh to the store, occurrences included (keyed by
 * `UID` + `RECURRENCE-ID`, #223's import rules). A refresh that fails — the fetch, or a body that
 * is not a calendar at all — changes no event and records why on the calendar (`feed_error`),
 * so the last good events stay (#160 criterion 3).
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type {
  EventInput,
  EventPatch,
  EventStore,
  FeedCalendar,
  StoredEvent,
  StoredException,
} from '@kairos/db';
import { icsToEvents, type ImportResult, type ImportedException } from './ics-import.js';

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

// Loopback, private, link-local (cloud metadata lives at 169.254.169.254), CGNAT, "this network".
const PRIVATE_V4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) return PRIVATE_V4.some((range) => range.test(address));
  const v6 = address.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6)?.[1];
  if (mapped !== undefined) return isPrivateAddress(mapped);
  return v6 === '::1' || v6 === '::' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6);
}

/**
 * #160: the server fetches a URL a user chose, so a feed must never reach the machine it runs on
 * or its network (SSRF). Every address the host resolves to must be public. A host that does not
 * resolve at all is let through: the fetch then fails on its own and reaches nothing. Checked on
 * every fetch and every redirect hop, not only at subscribe; a DNS answer that changes between
 * this lookup and the fetch's own (rebinding) is the one gap left, named in PROJECT.md.
 */
async function isPublicHost(url: string): Promise<boolean> {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) !== 0) return !isPrivateAddress(host);
  try {
    const addresses = await lookup(host, { all: true });
    return addresses.every(({ address }) => !isPrivateAddress(address));
  } catch {
    return true;
  }
}

const MAX_REDIRECTS = 5;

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
    let target = toFetchableUrl(url);
    let response: Response | undefined;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await isPublicHost(target))) {
        return { status: 'error', message: 'the feed must be served from a public address' };
      }
      response = await fetch(target, { headers, redirect: 'manual' });
      const location = response.headers.get('location');
      if (response.status < 300 || response.status >= 400 || response.status === 304 || !location) {
        break;
      }
      target = new URL(location, target).toString();
      response = undefined;
    }
    if (response === undefined) return { status: 'error', message: 'too many redirects' };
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
  /** The feed's cancelled and moved occurrences, keyed by their series' `UID` (#223). */
  exceptions: ImportedException[];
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
  const { events, exceptions, skipped } = icsToEvents(ics, calendarId, defaultTz);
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
  return { toCreate, toUpdate, toDelete, skipped, exceptions };
}

/** A feed update never moves an event between calendars (`EventPatch` has no `calendar_id`). */
function withoutCalendar({ calendar_id: _calendarId, ...patch }: EventInput): EventPatch {
  return patch;
}

/** #779: whether writing `patch` would change `stored` at all. Postgres spells an instant its own
 * way (`+00:00`), so instants compare as instants; arrays compare element by element. */
function changesNothing(stored: StoredEvent, patch: EventPatch): boolean {
  return Object.entries(patch).every(([key, value]) => {
    if (value === undefined) return true;
    const current = stored[key as keyof StoredEvent];
    if (key === 'start_utc' || key === 'end_utc') {
      return Date.parse(value as string) === Date.parse(current as string);
    }
    if (Array.isArray(value)) {
      return (
        Array.isArray(current) &&
        current.length === value.length &&
        value.every((item, i) => item === current[i])
      );
    }
    return value === (current ?? null);
  });
}

// The same stand-in for "every event" as google-sync.ts and app.ts's ICS export.
const ALL_EVENTS_RANGE = { from: '1900-01-01T00:00:00.000Z', to: '2200-01-01T00:00:00.000Z' };

export interface FeedRefreshSummary {
  status: IcsFeedFetchResult['status'];
  created: number;
  updated: number;
  deleted: number;
  /** Occurrence rows written or removed. */
  exceptions: number;
  skipped: ImportResult['skipped'];
  /** Why the refresh failed; the calendar's events were left as they were. */
  error?: string;
}

/**
 * One refresh of a subscribed feed. `fetched` lets a caller that has already fetched the feed
 * (the subscribe route, which must refuse a URL that doesn't answer) skip a second request.
 *
 * A `VEVENT` without a `UID` cannot be matched across refreshes, so every such row is replaced
 * on each successful one rather than duplicated. A series' occurrences are the feed's: one the
 * feed no longer carries is removed.
 *
 * #294: a caller that arrives while the same feed is already refreshing in this process gets that
 * refresh's result instead of starting a second one. Two at once each see none of the other's
 * writes and create every event twice. That happens to a new feed, filled after the subscribe
 * route answers, if a sweep finds it due first.
 */
export function refreshIcsFeed(
  feed: FeedCalendar,
  eventStore: EventStore,
  now: Date = new Date(),
  fetched?: IcsFeedFetchResult,
): Promise<FeedRefreshSummary> {
  const running = refreshing.get(feed.id);
  if (running !== undefined) return running;
  const refresh = refreshOnce(feed, eventStore, now, fetched).finally(() =>
    refreshing.delete(feed.id),
  );
  refreshing.set(feed.id, refresh);
  return refresh;
}

const refreshing = new Map<string, Promise<FeedRefreshSummary>>();

async function refreshOnce(
  feed: FeedCalendar,
  eventStore: EventStore,
  now: Date,
  fetched: IcsFeedFetchResult | undefined,
): Promise<FeedRefreshSummary> {
  const refreshedAt = now.toISOString();
  const result =
    fetched ??
    (await fetchIcsFeed(feed.feed_url, {
      etag: feed.feed_etag,
      lastModified: feed.feed_last_modified,
    }));
  const empty = { created: 0, updated: 0, deleted: 0, exceptions: 0, skipped: [] };

  if (result.status === 'not_modified') {
    await eventStore.recordFeedRefresh(feed.id, { error: null, refreshedAt });
    return { status: 'not_modified', ...empty };
  }
  const body = result.body ?? '';
  const error =
    result.status === 'error'
      ? (result.message ?? 'the feed could not be fetched')
      : /BEGIN:VCALENDAR/i.test(body)
        ? null
        : 'the response is not an iCalendar feed';
  if (error !== null) {
    await eventStore.recordFeedRefresh(feed.id, { error, refreshedAt });
    return { status: 'error', ...empty, error };
  }

  const local = await eventStore.listEvents({ ...ALL_EVENTS_RANGE, calendarId: feed.id });
  const byUid = new Map(
    local.filter((event) => event.uid != null).map((event) => [event.uid as string, event]),
  );
  const idByUid = new Map([...byUid].map(([uid, event]) => [uid, event.id]));
  const diff = diffIcsFeed(new Set(idByUid.keys()), body, feed.id, feed.home_tz);

  let created = 0;
  let updated = 0;
  let deleted = 0;
  for (const event of local.filter((row) => row.uid == null)) {
    await eventStore.deleteEvent(event.id);
    deleted++;
  }
  for (const uid of diff.toDelete) {
    await eventStore.deleteEvent(idByUid.get(uid) as string);
    idByUid.delete(uid);
    deleted++;
  }
  for (const { uid, input } of diff.toUpdate) {
    // #779: an event the feed didn't change is not rewritten (each write bumps `updated_at`).
    const patch = withoutCalendar(input);
    if (changesNothing(byUid.get(uid) as StoredEvent, patch)) continue;
    const saved = await eventStore.updateEvent(idByUid.get(uid) as string, patch);
    if (saved.ok) updated++;
  }
  for (const input of diff.toCreate) {
    const saved = await eventStore.createEvent(input);
    if (!saved.ok) continue;
    created++;
    if (input.uid != null) idByUid.set(input.uid, saved.value.id);
  }

  // Occurrences: the feed's set replaces each series' own.
  let exceptions = 0;
  const seriesIds = [...idByUid.values()];
  const existing = await eventStore.listExceptions(seriesIds);
  const wanted = new Set<string>();
  for (const exception of diff.exceptions) {
    const eventId = idByUid.get(exception.uid);
    if (eventId === undefined) continue;
    wanted.add(`${eventId}|${Date.parse(exception.recurrence_id)}`);
    const saved = await eventStore.upsertException(
      exception.cancelled
        ? {
            event_id: eventId,
            recurrence_id: exception.recurrence_id,
            cancelled: true,
            override_payload: null,
          }
        : {
            event_id: eventId,
            recurrence_id: exception.recurrence_id,
            cancelled: false,
            override_payload: exception.override_payload,
          },
    );
    if (saved.ok) exceptions++;
  }
  const stale = existing.filter(
    (row: StoredException) => !wanted.has(`${row.event_id}|${Date.parse(row.recurrence_id)}`),
  );
  for (const row of stale) {
    await eventStore.deleteException(row.id);
    exceptions++;
  }

  await eventStore.recordFeedRefresh(feed.id, {
    etag: result.etag ?? null,
    lastModified: result.lastModified ?? null,
    error: null,
    refreshedAt,
  });
  return { status: 'ok', created, updated, deleted, exceptions, skipped: diff.skipped };
}
