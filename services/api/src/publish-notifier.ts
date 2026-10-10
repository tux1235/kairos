import type {
  NewPublishNotification,
  NotificationStore,
  PublishedFeed,
  ScheduleNames,
} from '@kairos/db';
import type { EmailSender, OutgoingEmail } from './email.js';

/**
 * #460 (D-3, SSD §6.6, ADR-031): when a published schedule gets version n+1, its subscribers are
 * told what changed. An address the feed was emailed to (#459) gets an email; a Kairos user whose
 * calendar subscribes to it gets a push on each device. Every email and push is recorded, sent or
 * failed with its reason (NFR-9).
 */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

/** `unregistered`: Expo says the token is gone (the app was removed), so it is forgotten. */
export type PushResult = { ok: true } | { ok: false; error: string; unregistered: boolean };

export interface PushSender {
  send(messages: PushMessage[]): Promise<PushResult[]>;
}

/** Expo's limit per request. */
const PUSH_BATCH = 100;

/** Expo's push service. `accessToken` is needed only once push security is on in Expo. */
export function createExpoPushSender(accessToken?: string): PushSender {
  return {
    async send(messages) {
      const results: PushResult[] = [];
      for (let start = 0; start < messages.length; start += PUSH_BATCH) {
        const chunk = messages.slice(start, start + PUSH_BATCH);
        results.push(...(await sendChunk(chunk, accessToken)));
      }
      return results;
    },
  };
}

async function sendChunk(chunk: PushMessage[], accessToken?: string): Promise<PushResult[]> {
  const failAll = (error: string) =>
    chunk.map((): PushResult => ({ ok: false, error, unregistered: false }));
  let response: Response;
  try {
    response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(chunk.map((message) => ({ ...message, sound: 'default' }))),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return failAll(`Push service unreachable: ${err instanceof Error ? err.message : String(err)}`);
  }
  const body = (await response.json().catch(() => ({}))) as {
    data?: { status: 'ok' | 'error'; message?: string; details?: { error?: string } }[];
  };
  if (!response.ok || !Array.isArray(body.data) || body.data.length !== chunk.length) {
    return failAll(`Push service refused the batch (${response.status})`);
  }
  return body.data.map((ticket) =>
    ticket.status === 'ok'
      ? { ok: true }
      : {
          ok: false,
          error: ticket.message ?? ticket.details?.error ?? 'Refused',
          unregistered: ticket.details?.error === 'DeviceNotRegistered',
        },
  );
}

interface Assignment {
  session_id: string;
  start: string;
  end: string;
  resource_id?: string;
}

/** How many lines of changes an email lists before `…and N more`. */
const MAX_LINES = 10;

/**
 * What moved between two versions, in words: one line per changed session, and a one-line
 * summary for a push. A session is matched by its key, as the feed's `UID` is (`ics-export.ts`),
 * and by its order among assignments of the same key.
 */
export function describeChanges(
  previous: { names: ScheduleNames; assignments: unknown[] },
  next: { names: ScheduleNames; assignments: unknown[] },
  tz: string,
): { lines: string[]; summary: string } {
  const keyed = (assignments: unknown[]) => {
    const seen = new Map<string, number>();
    const map = new Map<string, Assignment>();
    for (const each of assignments as Assignment[]) {
      const n = seen.get(each.session_id) ?? 0;
      seen.set(each.session_id, n + 1);
      map.set(`${each.session_id}#${n}`, each);
    }
    return map;
  };
  const before = keyed(previous.assignments);
  const after = keyed(next.assignments);
  const when = (instant: string) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(instant));
  const session = (id: string) =>
    next.names.sessions[id] ?? previous.names.sessions[id] ?? 'Untitled session';
  const room = (id: string | undefined, names: ScheduleNames) =>
    id === undefined ? 'no room' : (names.rooms[id] ?? id);

  const lines: string[] = [];
  let moved = 0;
  let added = 0;
  let removed = 0;
  for (const [key, now] of after) {
    const was = before.get(key);
    const name = session(now.session_id);
    if (was === undefined) {
      added++;
      lines.push(`New: ${name}, ${when(now.start)}`);
      continue;
    }
    const timeChanged =
      Date.parse(was.start) !== Date.parse(now.start) ||
      Date.parse(was.end) !== Date.parse(now.end);
    const roomChanged = was.resource_id !== now.resource_id;
    if (!timeChanged && !roomChanged) continue;
    moved++;
    const parts: string[] = [];
    if (timeChanged) parts.push(`${when(was.start)} → ${when(now.start)}`);
    if (roomChanged) {
      parts.push(`${room(was.resource_id, previous.names)} → ${room(now.resource_id, next.names)}`);
    }
    lines.push(`${name}: ${parts.join(', ')}`);
  }
  for (const [key, was] of before) {
    if (after.has(key)) continue;
    removed++;
    lines.push(`Cancelled: ${session(was.session_id)} (was ${when(was.start)})`);
  }

  const counts = [
    moved > 0 ? `${moved} ${moved === 1 ? 'session' : 'sessions'} moved` : '',
    added > 0 ? `${added} added` : '',
    removed > 0 ? `${removed} cancelled` : '',
  ].filter((part) => part !== '');
  const summary =
    counts.length === 0 ? 'Names or details changed; no session moved.' : `${counts.join(', ')}.`;
  const shown =
    lines.length > MAX_LINES
      ? [...lines.slice(0, MAX_LINES), `…and ${lines.length - MAX_LINES} more`]
      : lines;
  return { lines: shown, summary };
}

export interface NotifierDeps {
  /** The service role's store. */
  notifications: NotificationStore;
  readFeed(token: string, version: number): Promise<PublishedFeed | undefined>;
  /** Unset: every email is recorded failed, "Email is not configured". */
  email?: EmailSender;
  push: PushSender;
  /** The web app's origin, for the visible unsubscribe link; unset, the API's. */
  linkBaseUrl?: string;
}

/**
 * One sweep: claims the versions nobody has been told about and tells each one's subscribers.
 * A version whose previous version isn't behind the same live token (version 1, or the first of
 * a new token after a withdrawal) has no subscribers to tell. Returns how many were sent.
 */
export async function notifySubscribers(deps: NotifierDeps, batch = 10): Promise<number> {
  let sent = 0;
  for (const version of await deps.notifications.claimUnnotified(batch)) {
    if (version.version === 1) continue;
    const [previous, next] = await Promise.all([
      deps.readFeed(version.ics_feed_token, version.version - 1),
      deps.readFeed(version.ics_feed_token, version.version),
    ]);
    if (previous === undefined || next === undefined) continue;
    const subscribers = await deps.notifications.subscribers(
      version.job_id,
      version.ics_feed_token,
    );
    if (subscribers.length === 0) continue;

    const name = version.names.name || 'Kairos schedule';
    const { lines, summary } = describeChanges(previous, next, version.tz);
    const records: NewPublishNotification[] = [];
    const base = { job_id: version.job_id, version: version.version };

    const emails = subscribers.filter((each) => each.channel === 'email');
    if (emails.length > 0) {
      const messages = emails.map((each): OutgoingEmail => {
        const origin = new URL(each.url).origin;
        const unsubscribePageUrl = `${deps.linkBaseUrl ?? origin}/unsubscribe/${each.unsubscribe_token}`;
        return {
          to: each.email,
          subject: `Schedule changed: ${name}`,
          text: [
            `“${name}” has changed. ${summary}`,
            '',
            ...lines,
            '',
            'If you added it to your calendar app, it updates there by itself. The schedule:',
            each.url,
            '',
            '—',
            `To get no more email from Kairos: ${unsubscribePageUrl}`,
          ].join('\n'),
          unsubscribeUrl: `${origin}/v1/email/unsubscribe/${each.unsubscribe_token}`,
        };
      });
      const results =
        deps.email === undefined
          ? messages.map(() => ({ ok: false as const, error: 'Email is not configured' }))
          : await deps.email.send(messages);
      for (const [index, each] of emails.entries()) {
        const result = results[index] ?? { ok: false, error: 'No answer from the provider' };
        if (result.ok) sent++;
        records.push({
          ...base,
          channel: 'email',
          email: each.email,
          user_id: null,
          status: result.ok ? 'sent' : 'failed',
          error: result.ok ? null : result.error,
        });
      }
    }

    const devices = subscribers.filter((each) => each.channel === 'push');
    if (devices.length > 0) {
      const results = await deps.push.send(
        devices.map((each) => ({
          to: each.token,
          title: `${name} changed`,
          body: summary,
          data: {
            kind: 'published_schedule',
            job_id: version.job_id,
            version: String(version.version),
          },
        })),
      );
      for (const [index, each] of devices.entries()) {
        const result = results[index] ?? { ok: false, error: 'No answer', unregistered: false };
        if (result.ok) sent++;
        else if (result.unregistered) await deps.notifications.deletePushToken(each.token);
        records.push({
          ...base,
          channel: 'push',
          email: null,
          user_id: each.user_id,
          status: result.ok ? 'sent' : 'failed',
          error: result.ok ? null : result.error,
        });
      }
    }
    await deps.notifications.record(records);
  }
  return sent;
}

/** The sweep on a timer, as `schedule-worker.ts` runs the solver's. */
export function startPublishNotifier(
  deps: NotifierDeps & { onError: (err: unknown) => void },
  intervalMs = 30_000,
): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    notifySubscribers(deps)
      .catch(deps.onError)
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  return () => clearInterval(timer);
}
