import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { ScheduleJobStore } from './schedule-job-store.js';

/**
 * Mirrors `availability_link` and `availability_response` (`0018_availability_link.sql`, #457).
 *
 * The slot grid is the one agreed on #457: `slot_minutes`-long slots from the job's horizon
 * start, offered inside the daily `window`. `slots` is that grid's base64 bitmap, carried as
 * sent; checking it against the grid is the API's job (core's `decodeSlotBitmap`).
 */
export interface AvailabilityWindow {
  /** `HH:MM` in the horizon's zone. */
  start: string;
  /** `HH:MM`, after `start`; may be `24:00`. */
  end: string;
}

/** A link, as its job's owner sees it. */
export interface AvailabilityLink {
  id: string;
  job_id: string;
  token: string;
  job_name: string;
  window: AvailabilityWindow;
  slot_minutes: number;
  expires_at: string;
  created_at: string;
}

export interface NewAvailabilityLink {
  job_name: string;
  window: AvailabilityWindow;
  expires_at: string;
}

/** What a link shows a respondent, and nothing else about the job. */
export interface PublicAvailabilityLink {
  job_name: string;
  horizon: { start: string; end: string; tz: string };
  window: AvailabilityWindow;
  slot_minutes: number;
  expires_at: string;
}

/** A response, as its job's owner sees it: never the respondent's token. */
export interface AvailabilityResponse {
  id: string;
  link_id: string;
  respondent_label: string;
  slots: string;
  /** #571: the same grid, 1 = rather not; `null` for nothing avoided. */
  avoid: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface AvailabilityAnswer {
  respondent_label: string;
  slots: string;
  /** #571: the same grid as `slots`, 1 = rather not; `null` for nothing avoided. */
  avoid: string | null;
}

type BusyStatus = 'busy' | 'free' | 'tentative';

/**
 * #458: one of a sharer's events, as `0019`'s `shared_busy_events` returns it — its times and
 * nothing else. An exception's time fields are its override's, absent (`null`) where the
 * override leaves the series' value.
 */
export interface SharedBusyEvent {
  start_utc: string;
  end_utc: string;
  tz: string;
  all_day: boolean;
  busy_status: BusyStatus;
  rrule: string | null;
  exceptions: {
    recurrence_id: string;
    cancelled: boolean;
    start_utc: string | null;
    end_utc: string | null;
    all_day: boolean | null;
    busy_status: BusyStatus | null;
  }[];
}

/** #458: a Kairos user who shared their free/busy with a job, and their events' times. */
export interface FreeBusySharer {
  user_id: string;
  display_name: string | null;
  email: string;
  shared_at: string;
  events: SharedBusyEvent[];
}

/** The dev-mode stand-in for a signed-in sharer: dev mode has one user and no auth. */
export interface DevSharer {
  user_id: string;
  display_name: string | null;
  email: string;
  /** The sharer's events' times that may touch `horizon`. */
  events(horizon: { start: string; end: string }): Promise<SharedBusyEvent[]>;
}

/**
 * The owner's calls (`createLink`, `listLinks`, `listResponses`) are scoped by the caller's own
 * token through RLS and `0018`'s ownership check; the respondent's (`readLink` onwards) go
 * signed out, by token only; `deleteExpired` is the service role's sweep.
 */
export interface AvailabilityStore {
  /** `undefined` for no such job of the caller's. */
  createLink(jobId: string, link: NewAvailabilityLink): Promise<AvailabilityLink | undefined>;
  /** The job's links, newest first. */
  listLinks(jobId: string): Promise<AvailabilityLink[]>;
  /** The job's unexpired responses, oldest first. */
  listResponses(jobId: string): Promise<AvailabilityResponse[]>;

  /** The link behind a token, expired or not; `undefined` for an unknown token. */
  readLink(token: string): Promise<PublicAvailabilityLink | undefined>;
  /** A new answer to a live link: its respondent token, or `undefined` if the link is gone. */
  submitResponse(token: string, answer: AvailabilityAnswer): Promise<string | undefined>;
  /** The unexpired answer behind a respondent token on that link. */
  readResponse(token: string, respondentToken: string): Promise<AvailabilityAnswer | undefined>;
  /** Changes that answer. `false` when there is none to change. */
  updateResponse(
    token: string,
    respondentToken: string,
    answer: AvailabilityAnswer,
  ): Promise<boolean>;

  /** #458, signed in: the caller shares their free/busy with the job behind a live link.
   * Returns when they first shared, or `undefined` for no live link. */
  shareFreeBusy(token: string): Promise<string | undefined>;
  /** When the caller shared with the job behind the link, or `null`. */
  freeBusySharedAt(token: string): Promise<string | null>;
  /** Withdraws the caller's consent for that job. */
  unshareFreeBusy(token: string): Promise<void>;
  /** #716, signed in: joins the caller's account to the link answer behind `respondentToken`,
   * for §9.4's funnel (`0028`). An unknown token, or one already joined, changes nothing. */
  joinFunnelAnswer(respondentToken: string): Promise<void>;
  /** The owner's read: each sharer of the job, with their events' times only. */
  listFreeBusy(jobId: string): Promise<FreeBusySharer[]>;

  /** Deletes every expired response (NFR-5). Returns how many. */
  deleteExpired(): Promise<number>;
}

/** 244 random bits, the same form `0018` makes. */
function newToken(): string {
  return `${randomUUID()}${randomUUID()}`.replace(/-/g, '');
}

interface LinkRow {
  id: string;
  job_id: string;
  token: string;
  job_name: string;
  window_start: string;
  window_end: string;
  slot_minutes: number;
  expires_at: string;
  created_at: string;
}

function linkOf(row: LinkRow): AvailabilityLink {
  const { id, job_id, token, job_name, window_start, window_end, slot_minutes } = row;
  return {
    id,
    job_id,
    token,
    job_name,
    window: { start: window_start, end: window_end },
    slot_minutes,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}

function responseOf(row: AvailabilityResponse): AvailabilityResponse {
  const { id, link_id, respondent_label, slots, expires_at, created_at, updated_at } = row;
  const avoid = row.avoid ?? null;
  return { id, link_id, respondent_label, slots, avoid, expires_at, created_at, updated_at };
}

const LINK_COLUMNS =
  'id, job_id, token, job_name, window_start, window_end, slot_minutes, expires_at, created_at';
const RESPONSE_COLUMNS =
  'id, link_id, respondent_label, slots, avoid, expires_at, created_at, updated_at';

/** PostgREST's answer to `0018`'s `P0002`: no such job of the caller's, or no live link. */
const NOT_FOUND = 'P0002';

/**
 * The dev-mode counterpart. `jobs` is the dev job store, whose reads are unscoped there, so a
 * link can find its job's horizon the way `0018`'s join does. `sharer` is the one user who can
 * share free/busy (#458); without one, nobody can.
 */
export function createInMemoryAvailabilityStore(
  jobs: ScheduleJobStore,
  now: () => number = Date.now,
  sharer?: DevSharer,
): AvailabilityStore {
  const links: LinkRow[] = [];
  const responses: (AvailabilityResponse & { job_id: string; respondent_token: string })[] = [];
  const shares = new Map<string, string>();
  const live = (expiresAt: string) => Date.parse(expiresAt) > now();

  return {
    async createLink(jobId, link) {
      if ((await jobs.getJob(jobId)) === undefined) return undefined;
      const row: LinkRow = {
        id: randomUUID(),
        job_id: jobId,
        token: newToken(),
        job_name: link.job_name,
        window_start: link.window.start,
        window_end: link.window.end,
        slot_minutes: 30,
        expires_at: link.expires_at,
        created_at: new Date(now()).toISOString(),
      };
      links.push(row);
      return linkOf(row);
    },

    async listLinks(jobId) {
      return links
        .filter((row) => row.job_id === jobId)
        .reverse()
        .map(linkOf);
    },

    async listResponses(jobId) {
      return responses
        .filter((row) => row.job_id === jobId && live(row.expires_at))
        .map(responseOf);
    },

    async readLink(token) {
      const link = links.find((row) => row.token === token);
      if (link === undefined) return undefined;
      const job = await jobs.getJob(link.job_id);
      return {
        job_name: link.job_name,
        horizon: job!.spec.horizon as PublicAvailabilityLink['horizon'],
        window: { start: link.window_start, end: link.window_end },
        slot_minutes: link.slot_minutes,
        expires_at: link.expires_at,
      };
    },

    async submitResponse(token, answer) {
      const link = links.find((row) => row.token === token && live(row.expires_at));
      if (link === undefined) return undefined;
      const stamp = new Date(now()).toISOString();
      const respondentToken = newToken();
      responses.push({
        id: randomUUID(),
        job_id: link.job_id,
        link_id: link.id,
        respondent_token: respondentToken,
        ...answer,
        expires_at: link.expires_at,
        created_at: stamp,
        updated_at: stamp,
      });
      return respondentToken;
    },

    async readResponse(token, respondentToken) {
      const link = links.find((row) => row.token === token);
      const row = responses.find(
        (each) =>
          each.link_id === link?.id &&
          each.respondent_token === respondentToken &&
          live(each.expires_at),
      );
      return (
        row && {
          respondent_label: row.respondent_label,
          slots: row.slots,
          avoid: row.avoid ?? null,
        }
      );
    },

    async updateResponse(token, respondentToken, answer) {
      const link = links.find((row) => row.token === token);
      const row = responses.find(
        (each) =>
          each.link_id === link?.id &&
          each.respondent_token === respondentToken &&
          live(each.expires_at),
      );
      if (row === undefined) return false;
      Object.assign(row, answer, { updated_at: new Date(now()).toISOString() });
      return true;
    },

    async shareFreeBusy(token) {
      const link = links.find((row) => row.token === token && live(row.expires_at));
      if (link === undefined || sharer === undefined) return undefined;
      if (!shares.has(link.job_id)) shares.set(link.job_id, new Date(now()).toISOString());
      return shares.get(link.job_id);
    },

    async freeBusySharedAt(token) {
      const link = links.find((row) => row.token === token);
      return (link && shares.get(link.job_id)) ?? null;
    },

    async unshareFreeBusy(token) {
      const link = links.find((row) => row.token === token);
      if (link) shares.delete(link.job_id);
    },

    // Dev mode keeps no funnel: §9.4 is measured in Postgres alone (`0028`).
    async joinFunnelAnswer() {},

    async listFreeBusy(jobId) {
      const sharedAt = shares.get(jobId);
      const job = await jobs.getJob(jobId);
      if (sharedAt === undefined || sharer === undefined || job === undefined) return [];
      const { user_id, display_name, email } = sharer;
      const horizon = job.spec.horizon as { start: string; end: string };
      return [
        { user_id, display_name, email, shared_at: sharedAt, events: await sharer.events(horizon) },
      ];
    },

    async deleteExpired() {
      const expired = responses.filter((row) => !live(row.expires_at));
      for (const row of expired) responses.splice(responses.indexOf(row), 1);
      return expired.length;
    },
  };
}

/**
 * Supabase-backed, scoped to one access token: a user's for the owner's calls, the anon key
 * (passed again as `accessToken`) for a respondent's, the service-role key for the sweep.
 */
export function createSupabaseAvailabilityStore(
  url: string,
  key: string,
  accessToken: string,
): AvailabilityStore {
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async createLink(jobId, link) {
      const { data, error } = await client.rpc('create_availability_link', {
        target_job: jobId,
        link_job_name: link.job_name,
        link_window_start: link.window.start,
        link_window_end: link.window.end,
        link_expires_at: link.expires_at,
      });
      if (error?.code === NOT_FOUND) return undefined;
      if (error) throw new Error(error.message);
      return linkOf(data as LinkRow);
    },

    async listLinks(jobId) {
      const { data, error } = await client
        .from('availability_link')
        .select(LINK_COLUMNS)
        .eq('job_id', jobId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data ?? []) as LinkRow[]).map(linkOf);
    },

    async listResponses(jobId) {
      const { data, error } = await client
        .from('availability_response')
        .select(RESPONSE_COLUMNS)
        .eq('job_id', jobId)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      return ((data ?? []) as AvailabilityResponse[]).map(responseOf);
    },

    async readLink(token) {
      const { data, error } = await client.rpc('availability_link_by_token', {
        link_token: token,
      });
      if (error) throw new Error(error.message);
      const row = (
        (data ?? []) as (Omit<PublicAvailabilityLink, 'window'> & {
          window_start: string;
          window_end: string;
        })[]
      )[0];
      if (row === undefined) return undefined;
      const { job_name, horizon, window_start, window_end, slot_minutes, expires_at } = row;
      return {
        job_name,
        horizon,
        window: { start: window_start, end: window_end },
        slot_minutes,
        expires_at,
      };
    },

    async submitResponse(token, answer) {
      const { data, error } = await client.rpc('submit_availability_response', {
        link_token: token,
        label: answer.respondent_label,
        response_slots: answer.slots,
        response_avoid: answer.avoid,
      });
      if (error?.code === NOT_FOUND) return undefined;
      if (error) throw new Error(error.message);
      return data as string;
    },

    async readResponse(token, respondentToken) {
      const { data, error } = await client.rpc('availability_response_by_token', {
        link_token: token,
        respondent: respondentToken,
      });
      if (error) throw new Error(error.message);
      const row = ((data ?? []) as AvailabilityAnswer[])[0];
      return (
        row && {
          respondent_label: row.respondent_label,
          slots: row.slots,
          avoid: row.avoid ?? null,
        }
      );
    },

    async updateResponse(token, respondentToken, answer) {
      const { data, error } = await client.rpc('update_availability_response', {
        link_token: token,
        respondent: respondentToken,
        label: answer.respondent_label,
        response_slots: answer.slots,
        response_avoid: answer.avoid,
      });
      if (error) throw new Error(error.message);
      return data as boolean;
    },

    async shareFreeBusy(token) {
      const { data, error } = await client.rpc('share_free_busy', { link_token: token });
      if (error?.code === NOT_FOUND) return undefined;
      if (error) throw new Error(error.message);
      return data as string;
    },

    async freeBusySharedAt(token) {
      const { data, error } = await client.rpc('free_busy_shared_at', { link_token: token });
      if (error) throw new Error(error.message);
      return (data as string | null) ?? null;
    },

    async unshareFreeBusy(token) {
      const { error } = await client.rpc('unshare_free_busy', { link_token: token });
      if (error) throw new Error(error.message);
    },

    async joinFunnelAnswer(respondentToken) {
      const { error } = await client.rpc('join_funnel_answer', { respondent: respondentToken });
      if (error) throw new Error(error.message);
    },

    async listFreeBusy(jobId) {
      const { data, error } = await client.rpc('shared_busy_events', { target_job: jobId });
      if (error) throw new Error(error.message);
      // Copied field by field, so nothing the function might add reaches a caller.
      return ((data ?? []) as FreeBusySharer[]).map(
        ({ user_id, display_name, email, shared_at, events }) => ({
          user_id,
          display_name,
          email,
          shared_at,
          events: events.map(
            ({ start_utc, end_utc, tz, all_day, busy_status, rrule, exceptions }) => ({
              start_utc,
              end_utc,
              tz,
              all_day,
              busy_status,
              rrule,
              exceptions: exceptions.map((each) => ({
                recurrence_id: each.recurrence_id,
                cancelled: each.cancelled,
                start_utc: each.start_utc ?? null,
                end_utc: each.end_utc ?? null,
                all_day: each.all_day ?? null,
                busy_status: each.busy_status ?? null,
              })),
            }),
          ),
        }),
      );
    },

    async deleteExpired() {
      const { data, error } = await client.rpc('delete_expired_availability');
      if (error) throw new Error(error.message);
      return data as number;
    },
  };
}
