import { MIN_TARGET } from '../tokens';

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
 * The target floor because every row is also a tap target — a wheel that can only be spun is a
 * wheel a screen reader cannot use, and PRODUCT.md's 44pt·48dp floor applies to a row of a picker
 * exactly as it applies to a button.
 */
export const WHEEL_ITEM_HEIGHT = MIN_TARGET;

/** Rows on screen. Odd, so one of them is the middle one the selection band sits over. */
export const WHEEL_VISIBLE_ITEMS = 5;

/** 220dp — near enough the height every platform's own picker has settled on. */
export const WHEEL_HEIGHT = WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ITEMS;

/**
 * Blank rows above and below the list, so the first and last values can reach the middle band.
 * Without it a wheel can select everything except its own two ends.
 */
export const WHEEL_PADDING = ((WHEEL_VISIBLE_ITEMS - 1) / 2) * WHEEL_ITEM_HEIGHT;

/**
 * How visible a row is once it has fallen fully away from the band.
 *
 * A **contrast** floor rather than a taste one, which is why it lives beside the geometry and is
 * asserted in `tokens.test.ts`: the first build faded the outer rows to 1.85:1 on the day bench,
 * dimmer than the flat list the fade was meant to improve on. At 0.5 the outermost visible row
 * clears 3:1 on both benches and the band still plainly owns the eye.
 */
export const WHEEL_EDGE_OPACITY = 0.5;

/**
 * Rows of run-up a looping wheel keeps beyond the copy it rests in, at either end.
 *
 * A loop is the options over and over, and the illusion holds only while a flick runs out of
 * momentum before it runs out of rows. 48 rows is 2112dp — nine wheel-heights, more than a hard
 * throw carries at `decelerationRate="normal"` — and it is bought with rows rendered, so it is
 * the smallest number that buys the illusion rather than the largest that fits.
 */
const LOOP_RUN_UP = 48;

/**
 * How many copies of the options a looping wheel is made of. Odd, so one of them is the middle.
 *
 * Three at least, because the copy it rests in needs one above and one below; more when the
 * options are too few for a copy to be a spin's worth on its own — an hour wheel of 24 rows is
 * half the run-up a minute wheel gets from a single copy.
 */
export function loopRepeats(count: number): number {
  if (count === 0) return 1;
  return 1 + 2 * Math.ceil(LOOP_RUN_UP / count);
}

/**
 * The first row of the copy a looping wheel rests in, which is the middle one.
 *
 * Every copy reads the same, so the wheel is put back here after each spin and the run-up is
 * whole again before the next one. `0` for a wheel that does not loop, which has one copy.
 */
export function loopHome(count: number, repeats: number): number {
  return count * ((repeats - 1) / 2);
}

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
