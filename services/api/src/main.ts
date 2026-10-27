import { buildApp } from './app.js';
import {
  createSupabaseAvailabilityStore,
  createSupabaseNotificationStore,
  createSupabaseScheduleJobStore,
} from '@kairos/db';
import { createResendSender } from './email.js';
import { createExpoPushSender, startPublishNotifier } from './publish-notifier.js';
import { startScheduleWorker } from './schedule-worker.js';
import { startSyncLoop } from './sync-loop.js';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

// #807: the job worker, started below, is woken by a submit rather than polling every 2 s.
let wakeScheduleWorker = (): void => {};
const app = buildApp({ logger: true, onJobQueued: () => wakeScheduleWorker() });

// #157's automatic sync loop — every provider's connections (#158) and every subscribed feed
// (#160). It needs the service-role key and the token key; Google's OAuth client is needed only for
// Google connections, which fail their sync as "not configured" without it.
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tokenEncryptionKey = process.env.KAIROS_TOKEN_ENCRYPTION_KEY;
const googleClientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
const googleRedirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI;
const microsoftClientId = process.env.MICROSOFT_OAUTH_CLIENT_ID;
const microsoftClientSecret = process.env.MICROSOFT_OAUTH_CLIENT_SECRET;
const microsoftRedirectUri = process.env.MICROSOFT_OAUTH_REDIRECT_URI;

if (supabaseUrl && supabaseServiceRoleKey && tokenEncryptionKey) {
  startSyncLoop({
    supabaseUrl,
    supabaseServiceRoleKey,
    tokenEncryptionKey,
    googleOAuth:
      googleClientId && googleClientSecret && googleRedirectUri
        ? {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            redirectUri: googleRedirectUri,
          }
        : undefined,
    microsoftOAuth:
      microsoftClientId && microsoftClientSecret && microsoftRedirectUri
        ? {
            clientId: microsoftClientId,
            clientSecret: microsoftClientSecret,
            redirectUri: microsoftRedirectUri,
          }
        : undefined,
    onError: (err) => app.log.error(err, 'sync sweep failed for one connection or feed'),
  });
  app.log.info('sync loop started (30s interval)');
} else {
  app.log.info(
    'sync loop not started — SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/KAIROS_TOKEN_ENCRYPTION_KEY not all set',
  );
}

// #360's schedule job worker: runs queued solves against the solver, as the service role so it
// sees every caller's queued jobs. Dev mode (no Supabase) runs a job in-process instead (app.ts).
if (supabaseUrl && supabaseServiceRoleKey) {
  wakeScheduleWorker = startScheduleWorker({
    store: createSupabaseScheduleJobStore(
      supabaseUrl,
      supabaseServiceRoleKey,
      supabaseServiceRoleKey,
    ),
    solverUrl: process.env.KAIROS_SOLVER_URL ?? 'http://127.0.0.1:8000',
    onError: (err) => app.log.error(err, 'schedule job worker'),
  }).wake;
  app.log.info('schedule job worker started (woken on submit, 30s interval)');

  // #457: expired availability responses are deleted on a schedule (NFR-5), as the service role,
  // the only role `0018`'s sweep is granted to.
  const availability = createSupabaseAvailabilityStore(
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseServiceRoleKey,
  );
  setInterval(() => {
    availability
      .deleteExpired()
      .catch((err: unknown) => app.log.error(err, 'availability expiry sweep'));
  }, 60 * 60_000);

  // #460: a feed's new version is told to its subscribers, by email (#459's invitations) and by
  // push to Kairos users whose calendar subscribes to it.
  const feeds = createSupabaseScheduleJobStore(
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseServiceRoleKey,
  );
  const resendKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.KAIROS_EMAIL_FROM;
  startPublishNotifier({
    notifications: createSupabaseNotificationStore(
      supabaseUrl,
      supabaseServiceRoleKey,
      supabaseServiceRoleKey,
    ),
    readFeed: (token, version) => feeds.readFeed(token, version),
    email: resendKey && emailFrom ? createResendSender(resendKey, emailFrom) : undefined,
    push: createExpoPushSender(process.env.EXPO_ACCESS_TOKEN),
    linkBaseUrl: process.env.KAIROS_LINK_BASE_URL?.replace(/\/+$/, ''),
    onError: (err) => app.log.error(err, 'publish notifier'),
  });
  app.log.info('publish notifier started (30s interval)');
}

try {
  await app.listen({ port, host });
  app.log.info(`api listening on http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
