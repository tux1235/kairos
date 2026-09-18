import { buildApp } from './app.js';
import { startSyncLoop } from './sync-loop.js';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

const app = buildApp({ logger: true });

// #157's automatic sync loop. Needs its own service-role key, distinct from
// SUPABASE_ANON_KEY — unset (the common case until a Google OAuth app and a service role key
// are provisioned) just means no automatic sync runs; the manual `POST /v1/connections/:id/sync`
// endpoint (and `GET .../google/callback`'s own initial sync) still work either way.
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tokenEncryptionKey = process.env.KAIROS_TOKEN_ENCRYPTION_KEY;
const googleClientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
const googleRedirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI;

if (
  supabaseUrl &&
  supabaseServiceRoleKey &&
  tokenEncryptionKey &&
  googleClientId &&
  googleClientSecret &&
  googleRedirectUri
) {
  startSyncLoop({
    supabaseUrl,
    supabaseServiceRoleKey,
    tokenEncryptionKey,
    googleOAuth: {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      redirectUri: googleRedirectUri,
    },
    onError: (err) => app.log.error(err, 'Google sync sweep failed for one connection'),
  });
  app.log.info('Google sync loop started (30s interval)');
} else {
  app.log.info(
    'Google sync loop not started — SUPABASE_SERVICE_ROLE_KEY/KAIROS_TOKEN_ENCRYPTION_KEY/GOOGLE_OAUTH_* not fully configured',
  );
}

try {
  await app.listen({ port, host });
  app.log.info(`api listening on http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
