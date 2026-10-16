// @vitest-environment jsdom
/**
 * The board's quieter states — a day gone by, an event that has ended, a day outside the month,
 * the time on the now pill — still read at 4.5:1 on both stocks (NFR-6, #732). The token test
 * checks the inks; these states were faded with an opacity on top of them, which is how a past
 * weekday reached 2:1 on black stock without the token test seeing it.
 *
 * So this measures what is drawn: each word's ink through every opacity above it, against the
 * ground it actually sits on.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderOn } from './board';
import { palettes } from '../src/tokens';
import type { ColourScheme } from '../src/tokens';
import { TimeGridView } from '../src/calendar/TimeGridView';
import { MonthView } from '../src/calendar/MonthView';
import { buildTimeGrid } from '../src/calendar/time-grid';
import { buildMonthGrid } from '../src/calendar/month-grid';
import type { GridEvent } from '../src/calendar/month-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const SCHEMES: ColourScheme[] = ['light', 'dark'];

/** Monday 14 September 2026, 09:00–10:00 in Zagreb: over by the Wednesday the board is on. */
const ended: GridEvent = {
  id: 'ended',
  title: 'Earlier',
  startMs: Date.parse('2026-09-14T07:00:00.000Z'),
  endMs: Date.parse('2026-09-14T08:00:00.000Z'),
  allDay: false,
  colour: '#3B82F6',
};

function week(scheme: ColourScheme) {
  return renderOn(
    scheme,
    <TimeGridView
      grid={buildTimeGrid({ start: '2026-09-14', dayCount: 7, timeZone: ZAGREB, events: [ended] })}
      todayKey="2026-09-16"
      nowMinute={12 * 60}
      locale="en-GB"
    />,
  );
}

function month(scheme: ColourScheme) {
  return renderOn(
    scheme,
    <MonthView
      grid={buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, events: [], weekStartsOn: 1 })}
      todayKey="2026-09-15"
    />,
  );
}

const byTestId = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement;

describe('the board’s quieter states (NFR-6, #732)', () => {
  for (const scheme of SCHEMES) {
    const stock = palettes[scheme].background;

    it(`names a day gone by legibly on ${scheme}`, () => {
      week(scheme);
      for (const word of words(byTestId('day:2026-09-14'))) {
        expect(legibility(word, stock, stock), word.textContent!).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`prints an event that has ended so its words still read, on ${scheme}`, () => {
      const { container } = week(scheme);
      const block = Array.from(container.querySelectorAll('[aria-label]')).find((node) =>
        node.getAttribute('aria-label')?.startsWith('Earlier'),
      ) as HTMLElement;
      // The block's screen: its ink at the screen's strength, blended into the stock.
      const tint = colourOf(getComputedStyle(block.firstElementChild!).backgroundColor);
      const ground = (scheme === 'light' ? multiply : screen)(tint.hex, stock, tint.alpha);

      const printed = words(block);
      expect(printed.map((word) => word.textContent)).toEqual(['Earlier', '09:00']);
      for (const word of printed) {
        expect(legibility(word, ground, stock), word.textContent!).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`sets the now pill’s time in an ink that reads on the pink, on ${scheme}`, () => {
      week(scheme);
      const pill = byTestId('now-pill');
      const ground = colourOf(getComputedStyle(pill).backgroundColor).hex;
      for (const word of words(pill)) {
        expect(legibility(word, ground, stock), word.textContent!).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`prints the days outside the month, and the month’s past, legibly on ${scheme}`, () => {
      month(scheme);
      for (const key of ['2026-08-31', '2026-09-08', '2026-10-04']) {
        for (const word of words(byTestId(`day:${key}`))) {
          expect(legibility(word, stock, stock), key).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});

/** The elements that hold words: leaves with text in them. */
function words(root: HTMLElement): HTMLElement[] {
  return [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))].filter(
    (node) => node.children.length === 0 && (node.textContent ?? '').trim() !== '',
  );
}

/**
 * The contrast a word is drawn at: its ink and its ground, both seen through every opacity above
 * it onto the stock, which is what a faded group draws.
 */
function legibility(word: HTMLElement, ground: string, stock: string): number {
  let alpha = 1;
  for (let node: HTMLElement | null = word; node !== null; node = node.parentElement) {
    alpha *= Number(getComputedStyle(node).opacity || '1');
  }
  const ink = colourOf(getComputedStyle(word).color).hex;
  return contrast(mix(ink, stock, alpha), mix(ground, stock, alpha));
}

/** `rgb(…)` or `rgba(…)` as a hex and an alpha. */
function colourOf(css: string): { hex: string; alpha: number } {
  const [r, g, b, a] = css.match(/[\d.]+/g)!.map(Number) as [number, number, number, number?];
  return { hex: hexOf((shift) => [r, g, b][2 - shift / 8]!), alpha: a ?? 1 };
}

/** `over` seen through `under` at `alpha`, which is what an opacity draws. */
function mix(over: string, under: string, alpha: number): string {
  return hexOf((shift) =>
    Math.round(alpha * channel(over, shift) + (1 - alpha) * channel(under, shift)),
  );
}

/** An ink multiplied into paper at `alpha`: the light stock's overprint. */
function multiply(ink: string, paper: string, alpha: number): string {
  return mix(
    hexOf((shift) => Math.round((channel(ink, shift) * channel(paper, shift)) / 255)),
    paper,
    alpha,
  );
}

/** An ink screened onto black stock at `alpha`: the dark stock's overprint. */
function screen(ink: string, stock: string, alpha: number): string {
  return mix(
    hexOf((shift) =>
      Math.round(255 - ((255 - channel(ink, shift)) * (255 - channel(stock, shift))) / 255),
    ),
    stock,
    alpha,
  );
}

function channel(hex: string, shift: number): number {
  return (Number.parseInt(hex.slice(1), 16) >> shift) & 255;
}

function hexOf(channelAt: (shift: number) => number): string {
  return (
    '#' +
    [16, 8, 0]
      .map((shift) => channelAt(shift).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** WCAG 2.1 relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const c = channel(hex, shift) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
