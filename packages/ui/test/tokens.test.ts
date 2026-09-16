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
  palettes,
  radius,
  spacing,
  typography,
} from '../src/tokens';
import { WHEEL_EDGE_OPACITY } from '../src/components/wheel-geometry';
import type { Palette } from '../src/tokens';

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
  });

  it('keeps the accent legible as text, because it is drawn at 11px', () => {
    // The now reading, the today marker and the column header all set the accent as *type* on
    // the page, not only as a fill behind something white.
    expect(contrast(palette.accent, palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.accent, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.danger, palette.background)).toBeGreaterThanOrEqual(4.5);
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
    // The plate is washed, so its ink sits over two grounds rather than one. The lit end is the
    // harder of the two, and it is exactly where an unasserted gradient fails quietly.
    expect(contrast(palette.onField, palette.fieldLift)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.onFieldMuted, palette.fieldLift)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textInverse, palette.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.textInverse, palette.danger)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the blue out of the grounds, so a fill can never be mistaken for the cord', () => {
    // The discipline this world is built on, asserted rather than trusted to review: every
    // ground is neutral, and the only saturated colours in the palette are the ones that are
    // drawn as a line, a plate or a mark. A `today` tint lived here once and is gone for exactly
    // this reason.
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
  it('reads as a calendar’s mark on every ground it is drawn against, on both benches', () => {
    // A calendar's colour is a mark and never a ground (The Borrowed Colour Rule), so the pair
    // that has to hold is the mark against the bench and the board: 3:1, a graphic that carries
    // meaning (WCAG 1.4.11). One value per colour, so it has to hold at both ends at once.
    for (const { name, hex } of calendarColours) {
      for (const [bench, palette] of Object.entries(palettes)) {
        expect(contrast(hex, palette.background), `${name} on ${bench}`).toBeGreaterThanOrEqual(3);
        expect(contrast(hex, palette.surface), `${name} on ${bench}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('names every colour once and draws every colour once', () => {
    expect(new Set(calendarColours.map((it) => it.name)).size).toBe(calendarColours.length);
    expect(new Set(calendarColours.map((it) => it.hex)).size).toBe(calendarColours.length);
    for (const { hex } of calendarColours) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('starts from the colour a calendar row is created with, so a new account is on it', () => {
    // `0001_init.sql` defaults `calendar.colour` to `#3B82F6`.
    expect(calendarColours[0]).toEqual({ name: 'Blue', hex: '#3B82F6' });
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
      // The two inks on the departure yellow are the exception on purpose: the yellow is still
      // yellow at night, so what reads on it does not change.
      if (role === 'onField' || role === 'onFieldMuted') continue;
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
