import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { ScheduleNames } from './schedule-job-store.js';

/**
 * Mirrors `push_token` and `publish_notification`, and `0024`'s sweep functions (#460,
 * ADR-031): telling a feed's subscribers that it has a new version.
 */
export type PushPlatform = 'ios' | 'android';

/** A version nobody has been told about yet, claimed by the sweep. */
export interface UnnotifiedVersion {
  job_id: string;
  version: number;
  ics_feed_token: string;
  names: ScheduleNames;
  /** The job's horizon zone, for the times in a message. */
  tz: string;
}

/** Someone to tell: an address the feed was emailed to, or one device of a Kairos user whose
 * calendar subscribes to it. */
export type FeedSubscriber =
  | { channel: 'email'; email: string; unsubscribe_token: string; url: string }
  | { channel: 'push'; user_id: string; token: string };

/** One email or push about one version, as the job's owner sees it: a push names its user,
 * never their token. */
export interface PublishNotification {
  id: string;
  job_id: string;
  version: number;
  channel: 'email' | 'push';
  email: string | null;
  user_id: string | null;
  status: 'sent' | 'failed';
  error: string | null;
  created_at: string;
}

export type NewPublishNotification = Omit<PublishNotification, 'id' | 'created_at'>;

/**
 * `registerPushToken`, `deletePushToken` and `listNotifications` are the signed-in caller's,
 * scoped by RLS; the rest are the sweep's, as the service role (and `deletePushToken` too, for a
 * token Expo says is no longer registered).
 */
export interface NotificationStore {
  registerPushToken(token: string, platform: PushPlatform): Promise<void>;
  deletePushToken(token: string): Promise<void>;
  /** The job's notifications, newest version first. */
  listNotifications(jobId: string): Promise<PublishNotification[]>;

  /** Claims up to `batch` unnotified, unwithdrawn versions, marking them told. */
  claimUnnotified(batch: number): Promise<UnnotifiedVersion[]>;
  subscribers(jobId: string, feedToken: string): Promise<FeedSubscriber[]>;
  record(notifications: NewPublishNotification[]): Promise<void>;
}

const NOTIFICATION_COLUMNS =
  'id, job_id, version, channel, email, user_id, status, error, created_at';

function notificationOf(row: PublishNotification): PublishNotification {
  const { id, job_id, version, channel, email, user_id, status, error, created_at } = row;
  return { id, job_id, version, channel, email, user_id, status, error, created_at };
}

/** The dev-mode counterpart, for the signed-in calls: dev mode runs no sweep, so nothing is ever
 * claimed. `record` is there for tests. */
export function createInMemoryNotificationStore(now: () => number = Date.now): NotificationStore {
  const tokens = new Map<string, PushPlatform>();
  const notifications: PublishNotification[] = [];

  return {
    async registerPushToken(token, platform) {
      tokens.set(token, platform);
    },
    async deletePushToken(token) {
      tokens.delete(token);
    },
    async listNotifications(jobId) {
      return notifications
        .filter((row) => row.job_id === jobId)
        .sort((a, b) => b.version - a.version)
        .map(notificationOf);
    },
    async claimUnnotified() {
      return [];
    },
    async subscribers() {
      return [];
    },
    async record(rows) {
      const stamp = new Date(now()).toISOString();
      notifications.push(...rows.map((row) => ({ ...row, id: randomUUID(), created_at: stamp })));
    },
  };
}

interface SubscriberRow {
  channel: 'email' | 'push';
  email: string | null;
  unsubscribe_token: string | null;
  url: string | null;
  user_id: string | null;
  push: string | null;
}

/**
 * Supabase-backed, scoped to one access token: a user's for their calls, the service-role key
 * (passed again as `accessToken`) for the sweep's.
 */
export function createSupabaseNotificationStore(
  url: string,
  key: string,
  accessToken: string,
): NotificationStore {
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async registerPushToken(token, platform) {
      const { error } = await client.rpc('register_push_token', {
        device_token: token,
        device_platform: platform,
      });
      if (error) throw new Error(error.message);
    },

    async deletePushToken(token) {
      const { error } = await client.from('push_token').delete().eq('token', token);
      if (error) throw new Error(error.message);
    },

    async listNotifications(jobId) {
      const { data, error } = await client
        .from('publish_notification')
        .select(NOTIFICATION_COLUMNS)
        .eq('job_id', jobId)
        .order('version', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data ?? []) as PublishNotification[]).map(notificationOf);
    },

    async claimUnnotified(batch) {
      const { data, error } = await client.rpc('claim_unnotified_versions', { batch });
      if (error) throw new Error(error.message);
      return ((data ?? []) as UnnotifiedVersion[]).map(
        ({ job_id, version, ics_feed_token, names, tz }) => ({
          job_id,
          version,
          ics_feed_token,
          names,
          tz,
        }),
      );
    },

    async subscribers(jobId, feedToken) {
      const { data, error } = await client.rpc('feed_subscribers', {
        target_job: jobId,
        feed_token: feedToken,
      });
      if (error) throw new Error(error.message);
      return ((data ?? []) as SubscriberRow[]).map((row): FeedSubscriber =>
        row.channel === 'email'
          ? {
              channel: 'email',
              email: row.email!,
              unsubscribe_token: row.unsubscribe_token!,
              url: row.url!,
            }
          : { channel: 'push', user_id: row.user_id!, token: row.push! },
      );
    },

    async record(rows) {
      if (rows.length === 0) return;
      const { error } = await client.from('publish_notification').insert(rows);
      if (error) throw new Error(error.message);
    },
  };
}
