/**
 * Invariants the design system relies on. Not a restatement of the values — these catch the
 * three ways a token table rots: a variant added out of order, a line height that clips, and a
 * colour that stops clearing WCAG AA on the board it is drawn against.
 *
 * Every contrast pair below is asserted on **both** boards. A palette that only holds in
 * daylight is how a dark theme ships broken, and nobody notices until it is on someone's phone.
 */
import { describe, expect, it } from 'vitest';
import {
  calendarColourName,
  calendarColours,
  inkFor,
  inks,
  palettes,
  radius,
  spacing,
  typography,
} from '../src/tokens';
import { WHEEL_EDGE_OPACITY } from '../src/components/wheel-geometry';
import type { Ink, Palette } from '../src/tokens';

describe('typography', () => {
  it('is a scale — every step is smaller than the one above it', () => {
    const sizes = ['title', 'heading', 'body', 'label', 'caption'].map(
      (name) => typography[name as keyof typeof typography].fontSize,
    );
    for (let i = 1; i < sizes.length; i += 1) {
      expect(sizes[i]!).toBeLessThan(sizes[i - 1]!);
    }
  });

  it('never sets a line height below its font size, which would clip descenders', () => {
    for (const [name, style] of Object.entries(typography)) {
      expect(style.lineHeight, name).toBeGreaterThan(style.fontSize);
    }
  });

  it('sets a sentence of explanation at 13, never the 11 of a metadata caption (#629)', () => {
    expect(typography.note.fontSize).toBe(13);
    expect(typography.note.fontSize).toBeGreaterThan(typography.caption.fontSize);
    expect(typography.note.fontWeight).toBe('600');
  });

  it('tightens tracking as the type grows, the way a grotesque is set', () => {
    expect(typography.title.letterSpacing).toBeLessThan(typography.body.letterSpacing);
    expect(typography.caption.letterSpacing).toBeGreaterThan(typography.body.letterSpacing);
  });
});

describe('spacing and radius', () => {
  it('increase monotonically', () => {
    expect(Object.values(spacing)).toEqual([...Object.values(spacing)].sort((a, b) => a - b));
    expect(Object.values(radius)).toEqual([...Object.values(radius)].sort((a, b) => a - b));
  });
});

describe.each(Object.entries(palettes))('the %s board', (_name, palette: Palette) => {
  it('is expressed as six-digit hex, so the rgb() conversion in the component tests holds', () => {
    for (const [role, value] of Object.entries(palette)) {
      expect(value, role).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('keeps text legible on the ground it is drawn on (WCAG AA, NFR-6)', () => {
    expect(contrast(palette.text, palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textMuted, palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.text, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textMuted, palette.surfaceMuted)).toBeGreaterThanOrEqual(4.5);
    // The third ink is still text: weekday caps, hour labels, field keys, an inactive tab.
    expect(contrast(palette.textFaint, palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textFaint, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.danger, palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.danger, palette.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('prints the spot colour only where 3:1 is the bar, and puts ink that clears AA on it', () => {
    // Fluorescent pink on paper cannot clear 4.5:1, so it is drawn as large type (the poster
    // numeral, today's date at 19dp bold) and as graphics (the now line, the tab's disc), where
    // WCAG asks 3:1. Small type on it, the now reading's pill, is `onAccent`.
    expect(contrast(palette.accent, palette.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(palette.accent, palette.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(palette.onAccent, palette.accent)).toBeGreaterThanOrEqual(4.5);
    // The FAB's plus is a graphic on the key plate.
    expect(contrast(palette.accentOnField, palette.field)).toBeGreaterThanOrEqual(3);
  });

  it('cuts an outlined pill in a line that marks the control, with a word that reads in it', () => {
    for (const ground of [palette.background, palette.surface]) {
      expect(contrast(palette.outline, ground)).toBeGreaterThanOrEqual(3);
      expect(contrast(palette.outlineInk, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('spends the field’s contrast budget on its ink, which is all that may sit on it', () => {
    // `field` is a ground, never a text colour: the primary button is ink on a loaded member,
    // so this pair is the one that has to hold.
    expect(contrast(palette.onField, palette.field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.onField, palette.fieldPressed)).toBeGreaterThanOrEqual(4.5);
    // Secondary ink is a *token*, not `onField` at reduced opacity: a blend cannot be asserted
    // here, and the version that was one fell to ~4.0:1 over the night board's today cell.
    expect(contrast(palette.onFieldMuted, palette.field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.onFieldMuted, palette.fieldPressed)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textInverse, palette.field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textInverse, palette.danger)).toBeGreaterThanOrEqual(4.5);
  });

  it('prints on plain stock, so every colour on the page is an ink laid over it', () => {
    // The paper and the black stock are neutral. Colour arrives only as a plate (an event's
    // screen, a dot, the spot pink), which is what lets overprint read as overprint.
    for (const role of ['background', 'surface', 'surfaceMuted', 'border'] as const) {
      expect(isNeutral(palette[role]), `${role} ${palette[role]}`).toBe(true);
    }
  });

  it('outlines a text field in an ink that clears the 3:1 a boundary needs (WCAG 1.4.11)', () => {
    // `border` is a hairline that divides; at ~1.6:1 it cannot say where a field starts, which is
    // what the owner found on both phones. The field's outline is `textMuted` for that reason.
    expect(contrast(palette.textMuted, palette.surface)).toBeGreaterThanOrEqual(3);
  });

  it('rules read against the surface they divide', () => {
    expect(contrast(palette.border, palette.surface)).toBeGreaterThan(1.15);
    // The header rule outranks the hairlines, which is how rank is carried without colour.
    expect(contrast(palette.borderStrong, palette.surface)).toBeGreaterThan(
      contrast(palette.border, palette.surface),
    );
  });
});

describe('the wheel’s falloff', () => {
  it('dims its outer rows without dissolving them', () => {
    // A wheel exists so the values you are about to land on can be read before you land on
    // them. The first build faded them to 1.85:1 — dimmer than the flat list it replaced — so
    // the floor is asserted here rather than left to a screenshot: the outermost visible row
    // clears 3:1 against the plate it is drawn on, on both benches.
    for (const [name, palette] of Object.entries(palettes)) {
      const faded = blend(palette.text, palette.surface, WHEEL_EDGE_OPACITY);
      expect(contrast(faded, palette.surface), name).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('the calendar palette (FR-13)', () => {
  it('keeps an event’s type legible on its own screen, in every ink on both stocks', () => {
    // An event is printed as a screen: one flat tint of its ink, multiplied into the paper or
    // screened onto the black stock. Its title is key ink and its time the second ink, so
    // those are the pairs that hold, against the screen's average cover (`SCREEN_COVER`).
    for (const ink of Object.keys(inks.light) as Ink[]) {
      const day = multiply(inks.light[ink], palettes.light.background, SCREEN_COVER.day);
      expect(contrast(palettes.light.text, day), `${ink} by day`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palettes.light.textMuted, day), `${ink} by day`).toBeGreaterThanOrEqual(4.5);
      const night = screen(inks.dark[ink], palettes.dark.background, SCREEN_COVER.night);
      expect(contrast(palettes.dark.text, night), `${ink} at night`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palettes.dark.textMuted, night), `${ink} at night`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it('prints every stored colour in its own ink, and an off-palette one as itself', () => {
    for (const { hex, ink } of calendarColours) {
      expect(inkFor(hex, 'light')).toBe(inks.light[ink]);
      expect(inkFor(hex.toLowerCase(), 'dark')).toBe(inks.dark[ink]);
    }
    expect(inkFor('#123456', 'light')).toBe('#123456');
  });

  it('names every colour once and draws every colour once', () => {
    expect(new Set(calendarColours.map((it) => it.name)).size).toBe(calendarColours.length);
    expect(new Set(calendarColours.map((it) => it.hex)).size).toBe(calendarColours.length);
    for (const { hex } of calendarColours) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('starts from the colour a calendar row is created with, so a new account is on it', () => {
    // `0001_init.sql` defaults `calendar.colour` to `#3B82F6`.
    expect(calendarColours[0]).toEqual({ name: 'Blue', hex: '#3B82F6', ink: 'blue' });
  });

  it('names a stored colour however it is cased, and nothing off the palette', () => {
    expect(calendarColourName('#3b82f6')).toBe('Blue');
    expect(calendarColourName('#123456')).toBeNull();
  });
});

describe('the two boards together', () => {
  it('name exactly the same roles, so a component is written once (SSD §10)', () => {
    expect(Object.keys(palettes.dark).sort()).toEqual(Object.keys(palettes.light).sort());
  });

  it('are genuinely two boards and not one palette twice', () => {
    for (const role of Object.keys(palettes.light) as (keyof Palette)[]) {
      expect(palettes.dark[role], role).not.toBe(palettes.light[role]);
    }
  });
});

/**
 * Whether a colour is a grey rather than a tinted one.
 *
 * The spread between its widest channels, against a tolerance that grows with brightness: a few
 * points apart is rounding at `#F8F8F5`, and the same few points at `#0F0F11` is all the colour
 * such a dark value can hold. A flat ratio fails at both ends — it calls every near-black tinted
 * and every near-white neutral. The blue-slate ramp this palette started on (`#171A20`,
 * `#2C313B`) fails this; carbon passes it.
 */
function isNeutral(hex: string): boolean {
  const n = Number.parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const high = Math.max(...channels);
  return high - Math.min(...channels) <= 4 + 0.06 * high;
}

/** How much of an event's ground its tint covers: one flat fill, 0.3 by day and 0.32 at night (#529). */
const SCREEN_COVER = { day: 0.3, night: 0.32 };

/** An ink multiplied into paper at `alpha`: the light stock's overprint. */
function multiply(ink: string, paper: string, alpha: number): string {
  const a = Number.parseInt(ink.slice(1), 16);
  const b = Number.parseInt(paper.slice(1), 16);
  return hexOf((shift) => {
    const under = (b >> shift) & 255;
    const product = (((a >> shift) & 255) * under) / 255;
    return Math.round(alpha * product + (1 - alpha) * under);
  });
}

/** An ink screened onto black stock at `alpha`: the dark stock's overprint, which adds light. */
function screen(ink: string, stock: string, alpha: number): string {
  const a = Number.parseInt(ink.slice(1), 16);
  const b = Number.parseInt(stock.slice(1), 16);
  return hexOf((shift) => {
    const under = (b >> shift) & 255;
    const lit = 255 - ((255 - ((a >> shift) & 255)) * (255 - under)) / 255;
    return Math.round(alpha * lit + (1 - alpha) * under);
  });
}

function hexOf(channel: (shift: number) => number): string {
  return (
    '#' +
    [16, 8, 0]
      .map((shift) => channel(shift).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** `over` seen through `under` at `alpha`, which is what an opacity actually draws. */
function blend(over: string, under: string, alpha: number): string {
  const a = Number.parseInt(over.slice(1), 16);
  const b = Number.parseInt(under.slice(1), 16);
  const channel = (shift: number) =>
    Math.round(alpha * ((a >> shift) & 255) + (1 - alpha) * ((b >> shift) & 255));
  return (
    '#' +
    [16, 8, 0]
      .map((shift) => channel(shift).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** WCAG 2.1 relative luminance. */
function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((raw) => {
    const c = raw / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}
