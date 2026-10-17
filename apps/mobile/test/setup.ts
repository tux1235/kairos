import { createRequire } from 'node:module';
import { configure, getConfig } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { notificationState } from './expo-notifications';
import { secureStoreState } from './expo-secure-store';
import { linkingState } from './expo-linking';
import { webBrowserState } from './expo-web-browser';
import { appleState } from './expo-apple-authentication';
import { backgroundTaskState } from './expo-background-task';

/**
 * How long `findBy*` and `waitFor` wait: three seconds, not Testing Library's one.
 *
 * Nearly every screen here waits on the store's first read of the device before it draws, and
 * under the whole suite's load that read has come in past one second — so a test passed alone
 * and failed in the full run, a different one each time (`settings-persistence`,
 * `calendar-persistence`, `event-colour-tags`, `settings-screen`; merged red once, #281). The
 * first test in a file is the usual victim, because it pays for the cold imports too. Waiting
 * longer is not hiding a hang: a calendar that never reads still fails, three seconds later.
 */
configure({ asyncUtilTimeout: 3000 });

/**
 * And once a wait is over, React has finished the update it waited for (#746).
 *
 * `react-native-web` gives a Pressable its new `onPress` and `disabled` in a passive effect, a
 * step after the DOM shows them. After an update from a promise, React's scheduler runs those
 * effects as a task of its own, and Testing Library's one `setTimeout(0)` after a wait could come
 * due first on a loaded runner. The next click then reached the button as it was a render ago:
 * Make the schedule still configured as the disabled Checking…, New group as it was before the
 * store was ready, and nothing happened. A callback at low priority on the same scheduler runs
 * after every task already queued at normal priority, those effects among them.
 * `press-after-wait.test.tsx` draws the gap.
 */
const scheduler = createRequire(createRequire(import.meta.url).resolve('react-dom'))(
  'scheduler',
) as {
  unstable_scheduleCallback: (priority: number, callback: () => void) => unknown;
  unstable_LowPriority: number;
};
const settled = () =>
  new Promise<void>((resolve) => {
    scheduler.unstable_scheduleCallback(scheduler.unstable_LowPriority, resolve);
  });
const asyncWrapper = getConfig().asyncWrapper;
configure({
  asyncWrapper: (wait) =>
    asyncWrapper(async () => {
      const result = await wait();
      await settled();
      return result;
    }),
});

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
  // Same reason, one layer down: the notification stub is a module, so an alert scheduled in
  // one test is still pending in the next unless it is taken down here.
  notificationState.reset();
  backgroundTaskState.reset();
  // And the same again for the three the session needs: a Keychain still holding the last
  // test's session, a deep link still hanging in the air, and a browser still primed to answer
  // are each a test that passes because of the one before it.
  secureStoreState.reset();
  linkingState.reset();
  webBrowserState.reset();
  appleState.reset();
});
