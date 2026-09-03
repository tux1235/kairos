import { beforeEach } from 'vitest';

/**
 * A fresh device for every test.
 *
 * The calendar store persists to AsyncStorage, whose web implementation — the one this harness
 * runs, the same one the web target ships — is `window.localStorage`. jsdom keeps that alive for
 * the whole file, so without this an event created in one test is still on the board in the
 * next, and a test that passes alone fails in its own suite.
 *
 * Guarded because `vitest.config.ts` sets no environment: files opt into jsdom with a header
 * comment, and the ones that do not have no `localStorage` to clear.
 */
beforeEach(() => {
  if (typeof localStorage !== 'undefined') localStorage.clear();
});
