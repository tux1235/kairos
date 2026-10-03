/**
 * Where a sign-in comes back to (#73, FR-1), and nothing else.
 *
 * Both routes in — the magic link and Google — hand Supabase `auth/callback` as the redirect,
 * and until this file existed the app had no such route. What arrived instead was expo-router's
 * Unmatched Route screen, on a phone and in a browser alike, with `AuthProvider`'s exchange
 * running invisibly behind it: a sign-in that worked and read as one that had not.
 *
 * **It draws nothing on purpose.** Nobody is meant to read this screen — it is a doorway, and
 * the exchange it is waiting on is a network round trip, not a task. Giving it a spinner and a
 * sentence would be a new surface to design (CLAUDE.md §5) for a moment that should not be long
 * enough to look at. What it does instead is get out of the way: `AuthProvider` sends the reader
 * to Settings the moment the code is spent (#95), and the two cases the provider has nothing to
 * do with are sent to the calendar from here.
 *
 * **The popup is the web target's whole reason for this file.** `openAuthSessionAsync` opens a
 * popup in a browser rather than a system browser the OS owns, and it resolves `success` *only*
 * when the redirect page calls `maybeCompleteAuthSession`, which posts the URL back to the
 * window that opened it. With nothing calling it the popup simply shut, `signInWithGoogle` read
 * the close as "they backed out" — which it says nothing about, by design — and the app sat
 * there signed out. This is the page that calls it.
 */
import { useEffect } from 'react';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { authCodeFromUrl, authErrorFromUrl, isAuthPopup } from '../../../src/auth/callback';

export default function AuthCallback() {
  const url = Linking.useURL();

  // Once, on mount, and never as the URL settles: `maybeCompleteAuthSession` reads the window's
  // own location rather than anything passed to it, and posting the same redirect back twice
  // would be a second message about a handoff that is already done.
  useEffect(() => {
    if (isAuthPopup()) WebBrowser.maybeCompleteAuthSession();
  }, []);

  useEffect(() => {
    // A popup stays exactly where it is. Navigating it home would replace the page mid-handoff,
    // and it is about to be closed by the window it just posted to.
    if (isAuthPopup() || url === null) return;
    // A code or a refusal is the provider's to handle, and it navigates when it has. Anything
    // else — a redirect that lost its query, somebody typing the path — has nothing to wait for.
    if (authCodeFromUrl(url) === null && authErrorFromUrl(url) === null) router.replace('/');
  }, [url]);

  return null;
}
