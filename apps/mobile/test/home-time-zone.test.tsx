// @vitest-environment jsdom
/**
 * The zone the board is read in (P1, FR-4).
 *
 * Until this landed the home zone was a constant in `src/fixtures/calendar.ts`, so every phone
 * on earth drew Europe/Zagreb. What is guarded here is that the zone now *flows* — the board
 * derives today, the anchor and every grid from whatever zone it is handed, rather than from a
 * literal — and that a shell told nothing falls back to the phone's own zone, which is what
 * P1's exit criterion means by "their own time zone".
 *
 * The assertion is deliberately a *week boundary* rather than the header's zone caption: a
 * caption only proves a string was threaded through, whereas two zones either side of the
 * dateline put the board on two different weeks, which is the behaviour the plumbing exists for.
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/index';
import { deviceTimeZone } from '../src/home-time-zone';
import { renderScreenReady, shownDayKeys } from './screen';

/**
 * 23:30 UTC on Sunday 13 September 2026 — late enough that the two zones below are on different
 * calendar days, and positioned so that those two days fall in different Monday-start weeks.
 */
const NOW = Date.parse('2026-09-13T23:30:00.000Z');
/** +12: already Monday 14 September, so the week is 14–20. */
const AUCKLAND = 'Pacific/Auckland';
/** −4: still Sunday 13 September, so the week is the one before, 7–13. */
const NEW_YORK = 'America/New_York';

/** Wide enough for the week view's seven columns; under 600dp it draws three. */
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the home time zone', () => {
  it('puts the board on the week that is current *there*', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, AUCKLAND);
    expect(shownDayKeys()[0]).toBe('2026-09-14');
  });

  it('draws a different week for the same instant in a zone behind it', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, NEW_YORK);
    expect(shownDayKeys()[0]).toBe('2026-09-07');
  });

  it('names the zone it is reading in', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, AUCKLAND);
    expect(screen.getByText(AUCKLAND)).toBeTruthy();
  });

  it('falls back to the phone’s own zone when nothing supplies one', () => {
    // The harness pins a zone so the suites above it do not move with the machine; the shell
    // passes nothing, and this is the value it gets instead.
    expect(deviceTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
