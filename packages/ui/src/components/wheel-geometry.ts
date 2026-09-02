/**
 * The geometry of a wheel column, kept apart from the component that draws it.
 *
 * A wheel is a scroll position read as an index and an index written back as a scroll position,
 * and that arithmetic is the only part of it a test can see: jsdom performs no layout and
 * scrolls nothing, so the component's own behaviour is verified by tapping rows and the
 * *positions* are verified here.
 */

/**
 * One row of the wheel.
 *
 * 44dp because every row is also a tap target — a wheel that can only be spun is a wheel a
 * screen reader cannot use, and PRODUCT.md's 44dp floor applies to a row of a picker exactly as
 * it applies to a button.
 */
export const WHEEL_ITEM_HEIGHT = 44;

/** Rows on screen. Odd, so one of them is the middle one the selection band sits over. */
export const WHEEL_VISIBLE_ITEMS = 5;

/** 220dp — near enough the height every platform's own picker has settled on. */
export const WHEEL_HEIGHT = WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ITEMS;

/**
 * Blank rows above and below the list, so the first and last values can reach the middle band.
 * Without it a wheel can select everything except its own two ends.
 */
export const WHEEL_PADDING = ((WHEEL_VISIBLE_ITEMS - 1) / 2) * WHEEL_ITEM_HEIGHT;

/** One value on a wheel: what it means, and how it reads. */
export interface WheelOption {
  value: number;
  label: string;
}

/** Where the wheel rests when this index is the selected one. */
export function offsetForIndex(index: number): number {
  return index * WHEEL_ITEM_HEIGHT;
}

/**
 * The index the wheel has come to rest on.
 *
 * Clamped rather than trusted: a rubber-band overscroll reports an offset past either end, and
 * `NaN` arrives from any browser that reports a scroll position before layout. Neither is an
 * error worth surfacing — both mean "the nearest row", which is what rounding already says.
 */
export function indexAtOffset(offset: number, count: number): number {
  if (count === 0) return 0;
  if (!Number.isFinite(offset)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(offset / WHEEL_ITEM_HEIGHT)));
}

/** Where a value sits on the wheel, or 0 when it is not on it at all. */
export function indexOfValue(options: readonly WheelOption[], value: number): number {
  const found = options.findIndex((option) => option.value === value);
  return found === -1 ? 0 : found;
}
