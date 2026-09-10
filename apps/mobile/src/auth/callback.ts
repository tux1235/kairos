/**
 * How a sign-in gets back into the app (#73, FR-1).
 *
 * Both routes leave: a magic link opens the mail app, Google opens a browser. Both come back the
 * same way — a deep link to `kairos://auth/callback` carrying a one-time `code` that
 * `session.tsx` exchanges for a session. `Linking.createURL` is what builds that link, and it
 * differs between a dev client (`exp://…/--/auth/callback`) and a store build
 * (`kairos://auth/callback`), which is why it is asked for at call time rather than written down.
 *
 * **The parsing is by hand, not through `URL`.** React Native's `URL` polyfill is partial and
 * historically wrong about custom schemes — the exact shape both of these links have. Six lines
 * that only ever read a query parameter are cheaper than finding out on a device which build of
 * which platform disagrees.
 */
import * as Linking from 'expo-linking';

/** Registered with Supabase as an allowed redirect; `app.json`'s `scheme` supplies the rest. */
const CALLBACK_PATH = 'auth/callback';

export function redirectUrl(): string {
  return Linking.createURL(CALLBACK_PATH);
}

/** One query or fragment parameter of a deep link, or null. Both halves are searched: PKCE puts
 *  its code in the query, and a provider refusing the sign-in may answer in either. */
function param(url: string, name: string): string | null {
  const query = url.split(/[?#]/).slice(1).join('&');
  for (const pair of query.split('&')) {
    const equals = pair.indexOf('=');
    if (equals === -1) continue;
    if (decodeURIComponent(pair.slice(0, equals)) !== name) continue;
    return decodeURIComponent(pair.slice(equals + 1).replace(/\+/g, ' '));
  }
  return null;
}

/**
 * The one-time code to exchange, if this link carries one.
 *
 * Presence of the code is the whole test — deliberately, rather than also matching the path.
 * Nothing else in this app deep-links with a `code`, and the path is the part that changes shape
 * between a dev client and a store build, so matching on it would mean a sign-in that works in
 * exactly one of them.
 */
export function authCodeFromUrl(url: string): string | null {
  return param(url, 'code');
}

/** What went wrong, when the link carries a refusal instead of a code. */
export function authErrorFromUrl(url: string): string | null {
  return param(url, 'error_description') ?? param(url, 'error');
}
