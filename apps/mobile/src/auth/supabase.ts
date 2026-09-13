/**
 * The device's Supabase client — the one that holds the signed-in session (#73, FR-1).
 *
 * There is exactly one, and it is shared: `session.tsx` signs in through it, `api.ts` reads the
 * access token off it, and `sync/connector.ts` hands the same token to PowerSync. A second
 * client would mean a second copy of the session, refreshing on its own schedule — two tokens
 * for one person, and PowerSync authenticating with the stale one.
 *
 * **It can be null, and that is a supported state.** Kairos runs signed-out as a local calendar
 * (FR-1's anonymous mode), so a build with no Supabase project configured must still start —
 * throwing here would take the whole app down over a missing environment variable on a device
 * that was never going to sync. Callers get `null` and say sign-in is unavailable.
 *
 * `EXPO_PUBLIC_*` because Metro inlines exactly that prefix into the bundle. Neither value is a
 * secret: the URL identifies the project and the anon key is the public client key every browser
 * gets — RLS (`0002_rls_policies.sql`) is what actually authorises anything, against the session
 * token (SSD §12.2).
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createChunkedStorage } from './secure-storage';
import { installWebCrypto } from './web-crypto';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** `undefined` = not built yet; `null` = built and there is no project to talk to. */
let client: SupabaseClient | null | undefined;

export function supabaseClient(): SupabaseClient | null {
  if (client !== undefined) return client;

  // Before the client exists, because PKCE is what it uses the moment anybody signs in: without
  // this, Hermes has no WebCrypto and the challenge silently degrades to `plain` (#105).
  if (Platform.OS !== 'web') installWebCrypto();

  client =
    SUPABASE_URL === undefined || SUPABASE_ANON_KEY === undefined
      ? null
      : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: {
            // The Keychain on a phone; supabase-js's own `localStorage` default on the web
            // target, which has no secure store to offer and where `expo-secure-store` throws.
            storage: Platform.OS === 'web' ? undefined : createChunkedStorage(SecureStore),
            persistSession: true,
            autoRefreshToken: true,
            // Both sign-in routes come back through a deep link this app opens itself
            // (`callback.ts`), so there is never a page load with a session in its URL to detect.
            // Left on, it would race `session.tsx`'s own exchange for the same one-time code.
            detectSessionInUrl: false,
            // The code lands in the redirect as `?code=`, exchanged for a session by a request
            // carrying a verifier that never leaves the device — so an intercepted magic link or
            // OAuth redirect is not by itself a login. The implicit flow puts the tokens
            // themselves in the URL, which on a phone means in any app registered for the scheme.
            flowType: 'pkce',
          },
        });

  return client;
}
