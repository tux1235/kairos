/**
 * Invariants the design system relies on. Not a restatement of the values — these catch the
 * two ways a token table rots: a variant added out of order, and a line height that clips.
 */
import { describe, expect, it } from 'vitest';
import { colour, radius, spacing, typography } from '../src/tokens';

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
});

describe('spacing and radius', () => {
  it('increase monotonically', () => {
    expect(Object.values(spacing)).toEqual([...Object.values(spacing)].sort((a, b) => a - b));
    expect(Object.values(radius)).toEqual([...Object.values(radius)].sort((a, b) => a - b));
  });
});

describe('colour', () => {
  it('is expressed as six-digit hex, so the rgb() conversion in the component tests holds', () => {
    for (const [name, value] of Object.entries(colour)) {
      expect(value, name).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('keeps body text legible on the page background (WCAG AA, NFR-6)', () => {
    expect(contrast(colour.text, colour.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour.textMuted, colour.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour.textInverse, colour.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour.danger, colour.background)).toBeGreaterThanOrEqual(4.5);
    // MonthView draws the "Today" marker with `tone="accent"` at caption size, so the accent
    // has to survive as *text* on the page, not only as a fill behind white.
    expect(contrast(colour.accent, colour.background)).toBeGreaterThanOrEqual(4.5);
  });
});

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
