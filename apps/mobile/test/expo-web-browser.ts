/**
 * A stand-in for `expo-web-browser`, aliased in by `vitest.config.ts`.
 *
 * `openAuthSessionAsync` opens a system browser the OS owns and resolves when it redirects back
 * — there is nothing under jsdom for it to open. `webBrowserState.answer` is what the browser
 * would have come back with, so a test can play the person who signed in with Google, the one
 * who closed the tab, and the one Google refused, without any of them needing a browser.
 */
export type AuthSessionResult =
  { type: 'success'; url: string } | { type: 'cancel' } | { type: 'dismiss' };

export const webBrowserState = {
  /** What the next `openAuthSessionAsync` resolves with. */
  answer: { type: 'cancel' } as AuthSessionResult,
  /** Every URL the app asked to open, so a test can check the redirect it handed the provider. */
  opened: [] as { url: string; redirect: string }[],
  reset() {
    this.answer = { type: 'cancel' };
    this.opened = [];
  },
};

export async function openAuthSessionAsync(
  url: string,
  redirect: string,
): Promise<AuthSessionResult> {
  webBrowserState.opened.push({ url, redirect });
  return webBrowserState.answer;
}
