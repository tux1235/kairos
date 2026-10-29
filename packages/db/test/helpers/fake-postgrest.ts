import { createServer, type IncomingMessage } from 'node:http';

/**
 * A minimal PostgREST double for testing `createSupabaseEventStore` without a live Supabase
 * project. It replicates exactly the slice of behaviour that store relies on: `eq` filters,
 * `Accept: application/vnd.pgrst.object+json` for `.single()`, and — the part that actually
 * matters here — Row Level Security. Ownership is derived from the unverified JWT payload's
 * `sub` claim (real signature checking is Postgres's job, not this test double's), and every
 * table access is scoped to it, exactly as `0002_rls_policies.sql` scopes `calendar`/`event`
 * to `auth.uid()`. A request for someone else's row simply doesn't see it — the same behaviour
 * the real RLS policies produce, and the reason `not_found` and "not yours" collapse into one
 * error kind in `event-store.ts`.
 */

interface Row extends Record<string, unknown> {
  id: string;
}

export interface FakePostgrest {
  url: string;
  calendars: Row[];
  events: Row[];
  users: Row[];
  connections: Row[];
  syncConflicts: Row[];
  exceptions: Row[];
  participants: Row[];
  tombstones: Row[];
  scheduleJobs: Row[];
  scheduleSolutions: Row[];
  groups: Row[];
  memberships: Row[];
  resources: Row[];
  publishedSchedules: Row[];
  availabilityLinks: Row[];
  availabilityResponses: Row[];
  freeBusyShares: Row[];
  emailInvitations: Row[];
  emailSuppressions: Set<string>;
  pushTokens: Row[];
  publishNotifications: Row[];
  subscriptions: Row[];
  funnelAnswers: Row[];
  close(): Promise<void>;
}

export function makeTestToken(sub: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub })).toString('base64url');
  return `${header}.${payload}.`;
}

/** Stands in for a Supabase service-role key: `role: 'service_role'` is what real Postgres RLS
 * policies (`0002_rls_policies.sql`) check to bypass `auth.uid()` scoping entirely — the
 * background sync loop's one deliberate, narrow exception (#157, `services/api`'s `main.ts`). */
export function makeServiceRoleToken(): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
  return `${header}.${payload}.`;
}

function decodeClaims(authHeader: string | undefined): { sub?: string; role?: string } | undefined {
  const token = authHeader?.replace(/^Bearer\s+/i, '');
  const payload = token?.split('.')[1];
  if (!payload) return undefined;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
    };
  } catch {
    return undefined;
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as unknown) : undefined;
}

export async function startFakePostgrest(
  seedCalendars: Row[],
  seedEvents: Row[],
  seedUsers: Row[] = [],
  seedConnections: Row[] = [],
  seedSyncConflicts: Row[] = [],
  seedExceptions: Row[] = [],
  seedParticipants: Row[] = [],
): Promise<FakePostgrest> {
  const calendars = seedCalendars.map((row) => ({ ...row }));
  const events = seedEvents.map((row) => ({ ...row }));
  const users = seedUsers.map((row) => ({ ...row }));
  const connections = seedConnections.map((row) => ({ ...row }));
  const syncConflicts = seedSyncConflicts.map((row) => ({ ...row }));
  const exceptions = seedExceptions.map((row) => ({ ...row }));
  const participants = seedParticipants.map((row) => ({ ...row }));
  const tombstones: Row[] = [];
  const scheduleJobs: Row[] = [];
  const scheduleSolutions: Row[] = [];
  const groups: Row[] = [];
  const memberships: Row[] = [];
  const resources: Row[] = [];
  const publishedSchedules: Row[] = [];
  const availabilityLinks: Row[] = [];
  const availabilityResponses: Row[] = [];
  const freeBusyShares: Row[] = [];
  const emailInvitations: Row[] = [];
  const emailSuppressions = new Set<string>();
  const pushTokens: Row[] = [];
  const publishNotifications: Row[] = [];
  const subscriptions: Row[] = [];
  // 0028 keeps a hash; the fake keeps the token itself, which is what the tests can name.
  const funnelAnswers: Row[] = [];
  const isLive = (row: Row | undefined) =>
    row !== undefined && Date.parse(String(row.expires_at)) > Date.now();
  // 0014: members and resources are scoped through their group's creator.
  const ownsGroup = (groupId: unknown, sub: string) =>
    groups.some((row) => row.id === groupId && row.created_by === sub);

  const ownsCalendar = (calendarId: unknown, sub: string) =>
    calendars.some((row) => row.id === calendarId && row.owner_id === sub);
  // sync_conflict is scoped through event -> calendar, same as event/event_exception/
  // participant — see 0009_sync_conflict.sql's RLS policy.
  const ownsEvent = (eventId: unknown, sub: string) => {
    const event = events.find((row) => row.id === eventId);
    return event !== undefined && ownsCalendar(event.calendar_id, sub);
  };

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const table = url.pathname.replace('/rest/v1/', '');
      const claims = decodeClaims(req.headers.authorization);
      const sub = claims?.sub;
      const isServiceRole = claims?.role === 'service_role';
      const single = (req.headers.accept ?? '').includes('vnd.pgrst.object+json');
      const body = await readBody(req);

      const respond = (status: number, payload?: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(payload === undefined ? '' : JSON.stringify(payload));
      };

      // 0023's `unsubscribe_email`: granted to anon, by token only.
      if (table === 'rpc/unsubscribe_email' && req.method === 'POST') {
        const { token } = body as { token: string };
        const row = emailInvitations.find((each) => each.unsubscribe_token === token);
        if (row !== undefined) emailSuppressions.add(String(row.email));
        return respond(200, row !== undefined);
      }

      // 0017's `published_feed`: granted to anon, so it answers with no signed-in caller at all.
      if (table === 'rpc/published_feed' && req.method === 'POST') {
        const { feed_token, feed_version } = body as {
          feed_token: string;
          feed_version: number | null;
        };
        const row = publishedSchedules
          .filter(
            (candidate) =>
              candidate.ics_feed_token === feed_token &&
              candidate.revoked_at === null &&
              (feed_version === null || candidate.version === feed_version),
          )
          .sort((a, b) => Number(b.version) - Number(a.version))[0];
        const solution = scheduleSolutions.find((candidate) => candidate.id === row?.solution_id);
        return respond(
          200,
          row === undefined
            ? []
            : [
                {
                  job_id: row.job_id,
                  version: row.version,
                  published_at: row.published_at,
                  names: row.names,
                  assignments: solution?.assignments,
                },
              ],
        );
      }

      // 0018's respondent functions: granted to anon, keyed by the link's token alone.
      if (table === 'rpc/availability_link_by_token' && req.method === 'POST') {
        const { link_token } = body as { link_token: string };
        const link = availabilityLinks.find((row) => row.token === link_token);
        const job = scheduleJobs.find((row) => row.id === link?.job_id);
        return respond(
          200,
          link === undefined
            ? []
            : [
                {
                  job_name: link.job_name,
                  horizon: (job?.spec as { horizon?: unknown } | undefined)?.horizon,
                  window_start: link.window_start,
                  window_end: link.window_end,
                  slot_minutes: link.slot_minutes,
                  expires_at: link.expires_at,
                },
              ],
        );
      }
      if (table === 'rpc/submit_availability_response' && req.method === 'POST') {
        const { link_token, label, response_slots, response_avoid } = body as Record<
          string,
          string
        >;
        const link = availabilityLinks.find((row) => row.token === link_token);
        if (!isLive(link)) return respond(404, { code: 'P0002', message: 'no live link' });
        const respondent = `respondent-${availabilityResponses.length + 1}`;
        const stamp = new Date().toISOString();
        availabilityResponses.push({
          id: `response-${availabilityResponses.length + 1}`,
          job_id: link!.job_id,
          link_id: link!.id,
          respondent_token: respondent,
          respondent_label: label,
          slots: response_slots,
          avoid: response_avoid ?? null,
          expires_at: link!.expires_at,
          created_at: stamp,
          updated_at: stamp,
        });
        // 0028's trigger: every answer leaves a funnel row.
        funnelAnswers.push({
          id: `funnel-${funnelAnswers.length + 1}`,
          respondent_token: respondent,
          answered_at: stamp,
          user_id: null,
        });
        return respond(200, respondent);
      }
      const respondentRow = (linkToken: string, respondent: string) => {
        const link = availabilityLinks.find((row) => row.token === linkToken);
        return availabilityResponses.find(
          (row) => row.link_id === link?.id && row.respondent_token === respondent && isLive(row),
        );
      };
      if (table === 'rpc/availability_response_by_token' && req.method === 'POST') {
        const { link_token, respondent } = body as Record<string, string>;
        const row = respondentRow(link_token!, respondent!);
        return respond(
          200,
          row === undefined
            ? []
            : [{ respondent_label: row.respondent_label, slots: row.slots, avoid: row.avoid }],
        );
      }
      if (table === 'rpc/update_availability_response' && req.method === 'POST') {
        const { link_token, respondent, label, response_slots, response_avoid } = body as Record<
          string,
          string
        >;
        const row = respondentRow(link_token!, respondent!);
        if (row !== undefined) {
          Object.assign(row, {
            respondent_label: label,
            slots: response_slots,
            avoid: response_avoid ?? null,
            updated_at: new Date().toISOString(),
          });
        }
        return respond(200, row !== undefined);
      }

      if (!sub && !isServiceRole) return respond(401, { message: 'missing bearer token' });

      // 0018's sweep: revoked from every caller role but the service role.
      if (table === 'rpc/delete_expired_availability' && req.method === 'POST') {
        if (!isServiceRole) return respond(403, { code: '42501', message: 'permission denied' });
        const expired = availabilityResponses.filter((row) => !isLive(row));
        for (const row of expired) {
          availabilityResponses.splice(availabilityResponses.indexOf(row), 1);
        }
        return respond(200, expired.length);
      }

      // 0017's `publish_schedule` and `revoke_schedule_feed`: they check the job's owner themselves.
      const ownsJob = (jobId: unknown) =>
        scheduleJobs.some((job) => job.id === jobId && job.created_by === sub);

      // 0023's `queue_email_invitations` checks the group and the job are the caller's, and
      // `record_email_event` is the service role's alone.
      if (table === 'rpc/queue_email_invitations' && req.method === 'POST') {
        const { target_group, target_job, invite_kind, invite_url, recipients } = body as {
          target_group: string;
          target_job: string;
          invite_kind: string;
          invite_url: string;
          recipients: { membership_id: string | null; email: string }[];
        };
        if (!ownsGroup(target_group, sub!) || !ownsJob(target_job)) {
          return respond(404, { code: 'P0002', message: 'no group or job for this caller' });
        }
        const created = recipients.map((recipient, index): Row => {
          const email = recipient.email.toLowerCase();
          const stamp = new Date(Date.now() + emailInvitations.length + index).toISOString();
          return {
            id: `invitation-${emailInvitations.length + index + 1}`,
            created_by: sub,
            group_id: target_group,
            membership_id: recipient.membership_id,
            job_id: target_job,
            email,
            kind: invite_kind,
            url: invite_url,
            status: emailSuppressions.has(email) ? 'suppressed' : 'queued',
            error: null,
            provider_message_id: null,
            unsubscribe_token: `unsubscribe-${emailInvitations.length + index + 1}`,
            created_at: stamp,
            updated_at: stamp,
          };
        });
        emailInvitations.push(...created);
        return respond(200, created);
      }
      // 0027's `my_subscriptions`: the caller's own, and their groups' (member or creator), in
      // force.
      if (table === 'rpc/my_subscriptions' && req.method === 'POST') {
        const inForce = subscriptions.filter(
          (row) =>
            (row.ends_at === null || Date.parse(String(row.ends_at)) > Date.now()) &&
            (row.user_id === sub ||
              memberships.some((each) => each.group_id === row.group_id && each.user_id === sub) ||
              groups.some((each) => each.id === row.group_id && each.created_by === sub)),
        );
        return respond(
          200,
          inForce.map(({ plan, source, renews_at, ends_at, group_id }) => ({
            plan,
            source,
            renews_at,
            ends_at,
            group_id,
          })),
        );
      }
      // 0024's `register_push_token`: the token is the caller's from now on, whoever had it.
      if (table === 'rpc/register_push_token' && req.method === 'POST') {
        const { device_token, device_platform } = body as Record<string, string>;
        const row = pushTokens.find((each) => each.token === device_token);
        if (row) Object.assign(row, { user_id: sub, platform: device_platform });
        else {
          pushTokens.push({
            id: `push-${pushTokens.length + 1}`,
            user_id: sub,
            token: device_token,
            platform: device_platform,
          });
        }
        return respond(200, null);
      }
      // 0024's sweep functions, the service role's alone.
      if (table === 'rpc/claim_unnotified_versions' && req.method === 'POST') {
        if (!isServiceRole) return respond(403, { code: '42501', message: 'permission denied' });
        const { batch } = body as { batch: number };
        const claimed = publishedSchedules
          .filter((row) => row.notified_at === null || row.notified_at === undefined)
          .slice(0, batch);
        for (const row of claimed) row.notified_at = new Date().toISOString();
        return respond(
          200,
          claimed
            .filter((row) => row.revoked_at === null)
            .map((row) => {
              const job = scheduleJobs.find((each) => each.id === row.job_id);
              const spec = job?.spec as { horizon?: { tz?: string } } | undefined;
              return {
                job_id: row.job_id,
                version: row.version,
                ics_feed_token: row.ics_feed_token,
                names: row.names,
                tz: spec?.horizon?.tz ?? 'UTC',
              };
            }),
        );
      }
      if (table === 'rpc/feed_subscribers' && req.method === 'POST') {
        if (!isServiceRole) return respond(403, { code: '42501', message: 'permission denied' });
        const { target_job, feed_token } = body as Record<string, string>;
        const feed = `/v1/feeds/${feed_token}.ics`;
        const emails = emailInvitations.filter(
          (row) =>
            row.job_id === target_job &&
            row.kind === 'published_feed' &&
            String(row.url).endsWith(feed) &&
            ['sent', 'delivered'].includes(String(row.status)) &&
            !emailSuppressions.has(String(row.email)),
        );
        const subscribed = new Set(
          calendars
            .filter((row) => row.source === 'ics' && String(row.feed_url).includes(feed))
            .map((row) => row.owner_id),
        );
        return respond(200, [
          ...emails.map((row) => ({
            channel: 'email',
            email: row.email,
            unsubscribe_token: row.unsubscribe_token,
            url: row.url,
            user_id: null,
            push: null,
          })),
          ...pushTokens
            .filter((row) => subscribed.has(row.user_id))
            .map((row) => ({
              channel: 'push',
              email: null,
              unsubscribe_token: null,
              url: null,
              user_id: row.user_id,
              push: row.token,
            })),
        ]);
      }
      if (table === 'rpc/record_email_event' && req.method === 'POST') {
        if (!isServiceRole) return respond(403, { code: '42501', message: 'permission denied' });
        const { message_id, event, detail } = body as Record<string, string | null>;
        const row = emailInvitations.find((each) => each.provider_message_id === message_id);
        if (row === undefined) return respond(200, false);
        const keep =
          event === 'delivered' && ['bounced', 'complained'].includes(String(row.status));
        Object.assign(row, { status: keep ? row.status : event, error: detail ?? row.error });
        if (event !== 'delivered') emailSuppressions.add(String(row.email));
        return respond(200, true);
      }
      if (table === 'rpc/publish_schedule' && req.method === 'POST') {
        const { target_job, target_rank, schedule_names } = body as {
          target_job: string;
          target_rank: number;
          schedule_names: unknown;
        };
        // 0021: among the job's current revision.
        const revision = scheduleJobs.find((job) => job.id === target_job)?.revision ?? 1;
        const solution = scheduleSolutions.find(
          (candidate) =>
            candidate.job_id === target_job &&
            (candidate.revision ?? 1) === revision &&
            candidate.rank === target_rank,
        );
        if (!ownsJob(target_job) || solution === undefined) {
          return respond(404, {
            code: 'P0002',
            message: `no solution ${target_rank} for this job`,
          });
        }
        const versions = publishedSchedules.filter((row) => row.job_id === target_job);
        const live = versions.filter((row) => row.revoked_at === null).at(-1);
        const row: Row = {
          id: `published-${publishedSchedules.length + 1}`,
          job_id: target_job,
          solution_id: solution.id,
          version: versions.length + 1,
          ics_feed_token: live?.ics_feed_token ?? `token-${publishedSchedules.length + 1}`,
          names: schedule_names,
          published_at: new Date(Date.now() + publishedSchedules.length).toISOString(),
          revoked_at: null,
        };
        publishedSchedules.push(row);
        return respond(200, row);
      }
      // 0021's `edit_schedule_job` and `solve_schedule_job`: refused while the job is being solved.
      if (
        (table === 'rpc/edit_schedule_job' || table === 'rpc/solve_schedule_job') &&
        req.method === 'POST'
      ) {
        const { target_job, new_spec } = body as { target_job: string; new_spec?: unknown };
        const job = scheduleJobs.find((row) => row.id === target_job && row.created_by === sub);
        if (job === undefined) {
          return respond(404, { code: 'P0002', message: `no job ${target_job} for this caller` });
        }
        if (job.status === 'queued' || job.status === 'running') {
          return respond(400, { code: '55000', message: `job ${target_job} is being solved` });
        }
        if (table === 'rpc/edit_schedule_job') {
          Object.assign(job, { spec: new_spec, status: 'draft' });
        } else {
          Object.assign(job, {
            status: 'queued',
            revision: Number(job.revision) + 1,
            solver_version: null,
            error: null,
            started_at: null,
            finished_at: null,
          });
        }
        return respond(200, job);
      }
      if (table === 'rpc/create_availability_link' && req.method === 'POST') {
        const { target_job, link_job_name, link_window_start, link_window_end, link_expires_at } =
          body as Record<string, string>;
        if (!ownsJob(target_job)) {
          return respond(404, { code: 'P0002', message: `no job ${target_job} for this caller` });
        }
        const row: Row = {
          id: `link-${availabilityLinks.length + 1}`,
          job_id: target_job,
          token: `link-token-${availabilityLinks.length + 1}`,
          job_name: link_job_name,
          window_start: link_window_start,
          window_end: link_window_end,
          slot_minutes: 30,
          expires_at: link_expires_at,
          created_at: new Date(Date.now() + availabilityLinks.length).toISOString(),
        };
        availabilityLinks.push(row);
        return respond(200, row);
      }
      // 0019's functions: a sharer's consent by link, and the owner's times-only read.
      if (table === 'rpc/share_free_busy' && req.method === 'POST') {
        const { link_token } = body as { link_token: string };
        const link = availabilityLinks.find((row) => row.token === link_token);
        if (!isLive(link)) return respond(404, { code: 'P0002', message: 'no live link' });
        let share = freeBusyShares.find(
          (row) => row.job_id === link!.job_id && row.user_id === sub,
        );
        if (share === undefined) {
          share = {
            id: `share-${freeBusyShares.length + 1}`,
            job_id: link!.job_id,
            user_id: sub,
            created_at: new Date(Date.now() + freeBusyShares.length).toISOString(),
          };
          freeBusyShares.push(share);
        }
        return respond(200, share.created_at);
      }
      const sharesByLink = (linkToken: string) => {
        const link = availabilityLinks.find((row) => row.token === linkToken);
        return freeBusyShares.filter((row) => row.job_id === link?.job_id && row.user_id === sub);
      };
      if (table === 'rpc/free_busy_shared_at' && req.method === 'POST') {
        const { link_token } = body as { link_token: string };
        return respond(200, sharesByLink(link_token)[0]?.created_at ?? null);
      }
      // 0028's `join_funnel_answer`: the first signed-in account to hand a token back keeps it.
      if (table === 'rpc/join_funnel_answer' && req.method === 'POST') {
        if (!sub) return respond(403, { code: '42501', message: 'signed in only' });
        const { respondent } = body as { respondent: string };
        const answer = funnelAnswers.find((row) => row.respondent_token === respondent);
        if (answer && answer.user_id === null) answer.user_id = sub;
        return respond(200, null);
      }
      if (table === 'rpc/unshare_free_busy' && req.method === 'POST') {
        const { link_token } = body as { link_token: string };
        const withdrawn = sharesByLink(link_token);
        for (const row of withdrawn) freeBusyShares.splice(freeBusyShares.indexOf(row), 1);
        return respond(200, withdrawn.length);
      }
      if (table === 'rpc/shared_busy_events' && req.method === 'POST') {
        const { target_job } = body as { target_job: string };
        if (!ownsJob(target_job)) return respond(200, []);
        const horizon = (
          scheduleJobs.find((job) => job.id === target_job)?.spec as {
            horizon: { start: string; end: string };
          }
        ).horizon;
        const pick = (payload: unknown, key: string) =>
          (payload as Record<string, unknown> | null)?.[key] ?? null;
        return respond(
          200,
          freeBusyShares
            .filter((share) => share.job_id === target_job)
            .map((share) => {
              const user = users.find((row) => row.id === share.user_id);
              const owned = calendars.filter(
                (row) => row.owner_id === share.user_id && row.source !== 'ics',
              );
              return {
                user_id: share.user_id,
                display_name: user?.display_name ?? null,
                email: user?.email,
                shared_at: share.created_at,
                events: events
                  .filter((event) => owned.some((calendar) => calendar.id === event.calendar_id))
                  .filter(
                    (event) =>
                      event.rrule != null ||
                      (Date.parse(String(event.start_utc)) < Date.parse(horizon.end) &&
                        Date.parse(String(event.end_utc)) > Date.parse(horizon.start)),
                  )
                  .map((event) => ({
                    start_utc: event.start_utc,
                    end_utc: event.end_utc,
                    tz: event.tz,
                    all_day: event.all_day,
                    busy_status: event.busy_status,
                    rrule: event.rrule ?? null,
                    exceptions: exceptions
                      .filter((row) => row.event_id === event.id)
                      .map((row) => ({
                        recurrence_id: row.recurrence_id,
                        cancelled: row.cancelled,
                        start_utc: pick(row.override_payload, 'start_utc'),
                        end_utc: pick(row.override_payload, 'end_utc'),
                        all_day: pick(row.override_payload, 'all_day'),
                        busy_status: pick(row.override_payload, 'busy_status'),
                      })),
                  })),
              };
            }),
        );
      }
      if (table === 'rpc/revoke_schedule_feed' && req.method === 'POST') {
        const { target_job } = body as { target_job: string };
        const live = ownsJob(target_job)
          ? publishedSchedules.filter((row) => row.job_id === target_job && row.revoked_at === null)
          : [];
        for (const row of live) row.revoked_at = new Date().toISOString();
        return respond(200, live.length);
      }

      // 0012's `delete_mirrored_*`: security invoker, so the caller's own RLS view applies. The
      // triggers they silence are not simulated here (no Postgres); the in-memory store's are.
      const rpc = /^rpc\/(delete_mirrored_event|delete_mirrored_exception)$/.exec(table);
      if (rpc && req.method === 'POST') {
        const target = (body as { target?: string } | undefined)?.target;
        const list = rpc[1] === 'delete_mirrored_event' ? events : exceptions;
        const visible = (row: Row) =>
          isServiceRole ||
          (rpc[1] === 'delete_mirrored_event'
            ? ownsCalendar(row.calendar_id, sub ?? '')
            : ownsEvent(row.event_id, sub ?? ''));
        const row = list.find((candidate) => candidate.id === target && visible(candidate));
        if (row) list.splice(list.indexOf(row), 1);
        return respond(200, row !== undefined);
      }

      const eqFilters = [...url.searchParams]
        .map(([key, value]) => [key, /^eq\.(.*)$/.exec(value)?.[1]] as const)
        .filter((pair): pair is [string, string] => pair[1] !== undefined);
      // `.is(col, null)` — PostgREST's own spelling for `IS NULL`/`IS NOT NULL`, which `eq.`
      // can never express (SQL: `NULL = x` is never true). #233's fix relies on this to find a
      // pre-`0008` connection row whose `account_email` was never backfilled.
      const isFilters = [...url.searchParams]
        .map(([key, value]) => [key, /^is\.(.*)$/.exec(value)?.[1]] as const)
        .filter((pair): pair is [string, string] => pair[1] !== undefined);
      // `.in(col, [...])` — #205 lists the exceptions of several series at once.
      const inFilters = [...url.searchParams]
        .map(([key, value]) => [key, /^in\.\((.*)\)$/.exec(value)?.[1]] as const)
        .filter((pair): pair is [string, string] => pair[1] !== undefined)
        .map(([key, list]) => [key, list.split(',').map((v) => v.replace(/^"|"$/g, ''))] as const);
      // `.lt(col, value)` on an ISO instant — #360's worker finds jobs left `running`.
      const ltFilters = [...url.searchParams]
        .map(([key, value]) => [key, /^lt\.(.*)$/.exec(value)?.[1]] as const)
        .filter((pair): pair is [string, string] => pair[1] !== undefined);
      // `.gte(col, value)` on an ISO instant — #459 counts a day's invitations.
      const gteFilters = [...url.searchParams]
        .map(([key, value]) => [key, /^gte\.(.*)$/.exec(value)?.[1]] as const)
        .filter((pair): pair is [string, string] => pair[1] !== undefined);
      // `.gt(col, value)` on an ISO instant — #457 lists only unexpired responses.
      const gtFilters = [...url.searchParams]
        .map(([key, value]) => [key, /^gt\.(.*)$/.exec(value)?.[1]] as const)
        .filter((pair): pair is [string, string] => pair[1] !== undefined);
      // `.order(col, { ascending })` and `.limit(n)` — #360's lists and its oldest-first claim.
      const order = /^(\w+)\.(asc|desc)/.exec(url.searchParams.get('order') ?? '');
      const limit = url.searchParams.has('limit')
        ? Number(url.searchParams.get('limit'))
        : undefined;

      const rows =
        table === 'calendar'
          ? calendars
          : table === 'app_user'
            ? users
            : table === 'account_connection'
              ? connections
              : table === 'sync_conflict'
                ? syncConflicts
                : table === 'event_exception'
                  ? exceptions
                  : table === 'participant'
                    ? participants
                    : table === 'provider_tombstone'
                      ? tombstones
                      : table === 'schedule_job'
                        ? scheduleJobs
                        : table === 'schedule_solution'
                          ? scheduleSolutions
                          : table === 'app_group'
                            ? groups
                            : table === 'membership'
                              ? memberships
                              : table === 'resource'
                                ? resources
                                : table === 'published_schedule'
                                  ? publishedSchedules
                                  : table === 'availability_link'
                                    ? availabilityLinks
                                    : table === 'availability_response'
                                      ? availabilityResponses
                                      : table === 'email_invitation'
                                        ? emailInvitations
                                        : table === 'push_token'
                                          ? pushTokens
                                          : table === 'publish_notification'
                                            ? publishNotifications
                                            : table === 'subscription'
                                              ? subscriptions
                                              : events;
      // The service role bypasses row ownership entirely — real Postgres RLS grants it that way
      // (`0002_rls_policies.sql`'s policies all key off `auth.uid()`, which service-role calls
      // never carry), and it's exactly what the background sync loop needs to see every user's
      // connections, not just one caller's.
      const scoped = isServiceRole
        ? rows
        : table === 'calendar'
          ? calendars.filter((row) => row.owner_id === sub)
          : table === 'app_user'
            ? users.filter((row) => row.id === sub)
            : table === 'account_connection'
              ? connections.filter((row) => row.user_id === sub)
              : table === 'sync_conflict'
                ? syncConflicts.filter((row) => ownsEvent(row.event_id, sub ?? ''))
                : table === 'event_exception'
                  ? exceptions.filter((row) => ownsEvent(row.event_id, sub ?? ''))
                  : table === 'participant'
                    ? participants.filter((row) => ownsEvent(row.event_id, sub ?? ''))
                    : table === 'provider_tombstone'
                      ? tombstones.filter((row) => ownsCalendar(row.calendar_id, sub ?? ''))
                      : table === 'schedule_job'
                        ? scheduleJobs.filter((row) => row.created_by === sub)
                        : table === 'schedule_solution'
                          ? scheduleSolutions.filter((row) =>
                              scheduleJobs.some(
                                (job) => job.id === row.job_id && job.created_by === sub,
                              ),
                            )
                          : table === 'app_group'
                            ? groups.filter((row) => row.created_by === sub)
                            : table === 'membership'
                              ? memberships.filter((row) => ownsGroup(row.group_id, sub ?? ''))
                              : table === 'resource'
                                ? resources.filter((row) => ownsGroup(row.group_id, sub ?? ''))
                                : table === 'published_schedule' ||
                                    table === 'availability_link' ||
                                    table === 'availability_response'
                                  ? rows.filter((row) =>
                                      scheduleJobs.some(
                                        (job) => job.id === row.job_id && job.created_by === sub,
                                      ),
                                    )
                                  : table === 'email_invitation'
                                    ? emailInvitations.filter((row) => row.created_by === sub)
                                    : table === 'push_token'
                                      ? pushTokens.filter((row) => row.user_id === sub)
                                      : table === 'publish_notification'
                                        ? publishNotifications.filter((row) =>
                                            scheduleJobs.some(
                                              (job) =>
                                                job.id === row.job_id && job.created_by === sub,
                                            ),
                                          )
                                        : table === 'subscription'
                                          ? [] // 0027: RLS on, no policy
                                          : events.filter((row) =>
                                              ownsCalendar(row.calendar_id, sub ?? ''),
                                            );
      const matching = (candidates: Row[]) => {
        const matched = candidates.filter(
          (row) =>
            eqFilters.every(([key, value]) => String(row[key]) === value) &&
            inFilters.every(([key, values]) => values.includes(String(row[key]))) &&
            ltFilters.every(([key, value]) => String(row[key]) < value) &&
            gtFilters.every(([key, value]) => String(row[key]) > value) &&
            gteFilters.every(([key, value]) => String(row[key]) >= value) &&
            isFilters.every(([key, value]) =>
              value === 'null'
                ? row[key] === null || row[key] === undefined
                : String(row[key]) === value,
            ),
        );
        if (order) {
          const [, column, direction] = order;
          matched.sort(
            (a, b) =>
              (String(a[column!]) < String(b[column!]) ? -1 : 1) * (direction === 'desc' ? -1 : 1),
          );
        }
        return limit === undefined ? matched : matched.slice(0, limit);
      };

      if (req.method === 'GET') return respond(200, matching(scoped));
      // `.select(..., { count: 'exact', head: true })`: the count in `Content-Range`, no body.
      if (req.method === 'HEAD') {
        const count = matching(scoped).length;
        res.writeHead(200, { 'content-range': `*/${count}` });
        return res.end();
      }

      if (req.method === 'POST') {
        const inputs = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
        const input = inputs[0]!;
        if (table === 'event' && !isServiceRole && !ownsCalendar(input.calendar_id, sub!)) {
          return respond(403, { code: '42501', message: 'row-level security violation' });
        }
        if (table === 'account_connection' && !isServiceRole) input.user_id = sub;
        // 0013's column defaults and 0021's insert policy: created_by = auth.uid(), status
        // 'queued' or 'draft', revision 1.
        if (table === 'schedule_job') {
          if (
            !isServiceRole &&
            input.status !== undefined &&
            input.status !== 'queued' &&
            input.status !== 'draft'
          ) {
            return respond(403, { code: '42501', message: 'row-level security violation' });
          }
          Object.assign(input, {
            created_by: sub,
            status: 'queued',
            revision: 1,
            solver_version: null,
            error: null,
            created_at: new Date(Date.now() + rows.length).toISOString(),
            started_at: null,
            finished_at: null,
            ...input,
          });
        }
        const stamp = new Date(Date.now() + rows.length).toISOString();
        if (table === 'app_group')
          Object.assign(input, { created_by: sub, created_at: stamp, ...input });
        if (
          (table === 'membership' || table === 'resource') &&
          !isServiceRole &&
          !inputs.every((each) => ownsGroup(each.group_id, sub!))
        ) {
          return respond(403, { code: '42501', message: 'row-level security violation' });
        }
        if (table === 'membership' || table === 'resource') {
          inputs.forEach((each, index) =>
            Object.assign(each, {
              user_id: null,
              created_at: new Date(Date.now() + rows.length + index).toISOString(),
              ...each,
            }),
          );
        }
        if (table === 'publish_notification' && !isServiceRole) {
          return respond(403, { code: '42501', message: 'row-level security violation' });
        }
        if (table === 'schedule_solution' && !isServiceRole) {
          return respond(403, { code: '42501', message: 'row-level security violation' });
        }
        if (inputs.length > 1) {
          const created = inputs.map((each, index) => ({
            id: `generated-${rows.length + index + 1}`,
            ...each,
          })) as Row[];
          rows.push(...created);
          return respond(201, created);
        }
        if (table === 'event_exception' && !isServiceRole && !ownsEvent(input.event_id, sub!)) {
          return respond(403, { code: '42501', message: 'row-level security violation' });
        }
        const row: Row = { id: `generated-${rows.length + 1}`, ...input } as Row;
        rows.push(row);
        return respond(201, single ? row : [row]);
      }

      if (req.method === 'PATCH') {
        const matched = matching(scoped);
        if (table === 'event') {
          for (const row of matched) {
            const merged = { ...row, ...(body as Record<string, unknown>) };
            if (Date.parse(String(merged.end_utc)) < Date.parse(String(merged.start_utc))) {
              return respond(400, {
                code: '23514',
                message:
                  'new row for relation "event" violates check constraint ' +
                  '"event_ends_after_it_starts"',
              });
            }
          }
        }
        for (const row of matched) Object.assign(row, body as Record<string, unknown>);
        // Mirrors POST's own single/array split above — real PostgREST answers a `.single()`
        // caller with one object, not a one-element array, and `supabase-js` parses the body
        // accordingly. Nothing here needed it before #233's fix exercised the update-existing
        // path with an assertion that reads `.id` straight off the result.
        return respond(200, single ? matched[0] : matched);
      }

      if (req.method === 'DELETE') {
        const matched = matching(scoped);
        for (const row of matched) rows.splice(rows.indexOf(row), 1);
        return respond(200, matched);
      }

      respond(404, { message: 'no route' });
    })();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('fake PostgREST failed to bind');

  return {
    url: `http://127.0.0.1:${address.port}`,
    calendars,
    events,
    users,
    connections,
    syncConflicts,
    exceptions,
    participants,
    tombstones,
    scheduleJobs,
    scheduleSolutions,
    groups,
    memberships,
    resources,
    publishedSchedules,
    availabilityLinks,
    availabilityResponses,
    freeBusyShares,
    emailInvitations,
    emailSuppressions,
    pushTokens,
    publishNotifications,
    subscriptions,
    funnelAnswers,
    close: () => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
