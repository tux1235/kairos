import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@kairos/ui';
import { CalendarStoreProvider } from '../src/calendar-store';

/** Roughly a notched phone: the screen reads `insets.top`, so it cannot be zero everywhere. */
const INSETS = { top: 47, left: 0, right: 0, bottom: 34 };

/**
 * Render a screen inside the providers `app/_layout.tsx` puts above every route.
 *
 * `CalendarStoreProvider` is one of them: the board and the search screen read one calendar
 * through it, so a screen rendered without it throws rather than quietly holding its own copy.
 *
 * `SafeAreaProvider` is given `initialMetrics` rather than left to measure: jsdom never fires
 * the native measurement, so without them every inset is zero and the one thing the top inset
 * exists to prove — that the board title clears the status bar — would be untestable.
 *
 * `systemScheme` is pinned for the same reason `packages/ui`'s harness pins it: `useColorScheme()`
 * reports `light` under jsdom whatever the test needs.
 */
export function renderScreen(ui: ReactElement, width = 1280) {
  setViewportWidth(width);
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width, height: 800 }, insets: INSETS }}
    >
      <ThemeProvider initial="light" systemScheme="light">
        <CalendarStoreProvider>{ui}</CalendarStoreProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

/**
 * `useWindowDimensions` reads `document.documentElement.clientWidth` through
 * `react-native-web`'s `Dimensions` — not `window.innerWidth` — and caches the result until a
 * `resize`. jsdom performs no layout, so that measurement is 0 unless it is defined here, and
 * every test would silently run at the narrow breakpoint.
 */
function setViewportWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: width,
    configurable: true,
  });
  Object.defineProperty(document.documentElement, 'clientHeight', {
    value: 800,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

/**
 * Render a screen and wait until the calendar store has read the device's copy of the calendar.
 *
 * `useCalendarEvents` draws nothing until that read lands (it is a correctness gate — see the
 * hook), and the read is a promise on every target including this one, where AsyncStorage is
 * `localStorage` behind a `Promise`. So the board is genuinely absent on first commit and every
 * assertion about it has to be made after an await, not merely by convention.
 *
 * The New button is the thing waited on because it is on the board at every width and in every
 * view, so no test has to know which one it is about to assert on.
 */
export async function renderScreenReady(ui: ReactElement, width = 1280) {
  const result = renderScreen(ui, width);
  await screen.findByRole('button', { name: 'New' });
  return result;
}

/**
 * The day keys currently on screen, in order.
 *
 * Both calendar views label every day cell `YYYY-MM-DD, …`, which is the one part of the
 * rendered output that does not move with the viewer's locale — the header's range label is
 * formatted with `Intl` and would make these assertions depend on the machine running them.
 */
export function shownDayKeys(): string[] {
  return Array.from(document.querySelectorAll('[aria-label]'))
    .map((node) => node.getAttribute('aria-label') ?? '')
    .filter((label) => /^\d{4}-\d{2}-\d{2},/.test(label))
    .map((label) => label.slice(0, 10));
}
