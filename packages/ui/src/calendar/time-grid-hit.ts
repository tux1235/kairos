/**
 * Which event a touch on the time grid meant — the answer to the one problem the day and week
 * views could not solve by drawing.
 *
 * At 72dp per hour a 15-minute event is 18dp tall. PRODUCT.md commits to a 44pt/48dp minimum
 * target, so **the drawn block cannot be the tap target**: obeying the minimum by growing the
 * block would mean drawing a quarter of an hour as though it were three quarters, and lying
 * about the timetable is worse than a small target.
 *
 * So the block keeps its true height and carries a touch band that does not. Bands overlap
 * where blocks are short and consecutive, and this module says so rather than guessing: it
 * returns **every** candidate, nearest centre first, and the view asks the user when there is
 * more than one. A calendar that silently opens the wrong event teaches people not to trust it.
 *
 * Pure view geometry in minutes, the same scale `time-grid.ts` decided everything else on. It
 * knows nothing about dp, gestures or React — the view converts its own pixels to minutes and
 * this decides what they hit.
 */
import type { TimeGridColumn, TimeGridPlacement } from './time-grid';

export interface HitOptions {
  /**
   * The shortest block the view actually draws, in minutes. Blocks below it are drawn at this
   * height, so their touch band is centred on the drawn box rather than on the true interval.
   */
  minBlockMinutes: number;
  /** The minimum touch target, in minutes at the view's own scale. */
  minTouchMinutes: number;
}

/** The vertical span of a placement's touch target, in minutes from local midnight. */
export interface TouchBand {
  from: number;
  to: number;
  /** Where the band is centred — what "nearest" is measured against. */
  centre: number;
}

/**
 * The band is centred on the **drawn** box, not on the interval.
 *
 * A five-minute event is drawn at the minimum block height, so its box already extends past its
 * end; centring on the interval would put the band a few minutes above the thing the user can
 * see and aimed at.
 */
export function touchBand(placement: TimeGridPlacement, options: HitOptions): TouchBand {
  const drawn = Math.max(options.minBlockMinutes, placement.endMinute - placement.startMinute);
  const centre = placement.startMinute + drawn / 2;
  const reach = Math.max(drawn, options.minTouchMinutes) / 2;
  return { from: centre - reach, to: centre + reach, centre };
}

/**
 * Every placement a touch could plausibly have meant, nearest centre first.
 *
 * Empty means the touch was on open grid, which is how a new event begins. One is unambiguous.
 * Two or more is the honest case: consecutive quarter-hours whose bands overlap, which the view
 * resolves by asking rather than by choosing.
 *
 * `fraction` is the touch's horizontal position across the column, 0 at its left edge and 1 at
 * its right. Overlapping events are drawn in lanes, so a touch inside one lane cannot have
 * meant an event in another — that is what keeps a busy morning from being ambiguous everywhere
 * rather than only where blocks genuinely stack.
 */
export function hitTest(
  column: TimeGridColumn,
  minute: number,
  fraction: number,
  options: HitOptions,
): TimeGridPlacement[] {
  return column.timed
    .map((placement) => ({ placement, band: touchBand(placement, options) }))
    .filter(({ placement, band }) => {
      if (minute < band.from || minute > band.to) return false;
      const lane = 1 / placement.columnCount;
      const left = placement.column * lane;
      // The last lane owns its right edge; every other lane ends where the next begins, so a
      // touch on a boundary belongs to exactly one lane rather than to both or to neither.
      const isLast = placement.column === placement.columnCount - 1;
      return fraction >= left && (isLast ? fraction <= 1 : fraction < left + lane);
    })
    .sort((a, b) => Math.abs(minute - a.band.centre) - Math.abs(minute - b.band.centre))
    .map(({ placement }) => placement);
}

/**
 * The slot a touch on open grid creates in: the quarter-hour containing it.
 *
 * The quarter-hour is the unit the whole view is built on — 72dp per hour was chosen so that a
 * quarter is exactly one line of caption text — so it is also the unit a new event starts on.
 * Snapping down rather than to the nearest means a touch always creates at or after the time
 * under the finger, never before it.
 */
export function slotStartMinute(minute: number, slotMinutes: number): number {
  return Math.floor(minute / slotMinutes) * slotMinutes;
}

/**
 * Clamped so a slot at the end of the day cannot start past it. A DST short day is 1380 minutes
 * long, and its last slot has to be inside that, not inside a nominal 1440.
 */
export function clampToColumn(column: TimeGridColumn, minute: number, slotMinutes: number): number {
  return Math.min(Math.max(0, minute), Math.max(0, column.lengthMinutes - slotMinutes));
}

/**
 * Where a column's parts sit across it, in dp from its leading edge (D-3, #470): the person's own
 * events in the first `ownWidth`, then one lane per track.
 */
export interface ColumnLanes {
  ownWidth: number;
  /** Each track's lane, index for index with `TimeGridColumn.tracks`. */
  tracks: readonly { from: number; to: number }[];
  /**
   * How far past its drawn edges a lane takes a touch. A lane at week width is a few dp, far under
   * the target floor, so a touch beside it may have meant it — and where that touch is also near
   * one of the person's own events, both are returned and the view asks.
   */
  reach: number;
}

/**
 * Every event a touch at `x` dp across the column could have meant, the person's own and the
 * tracks' together, nearest centre first — `hitTest`'s promise, kept across the lanes.
 */
export function hitColumn(
  column: TimeGridColumn,
  minute: number,
  x: number,
  lanes: ColumnLanes,
  options: HitOptions,
): TimeGridPlacement[] {
  // Unmeasured (the first frame, or a test with no layout), every touch is in the first lane, as
  // `hitTest` has always read a column of unknown width, and no lane has a place to be touched.
  const measured = lanes.ownWidth > 0;
  const own =
    !measured || x < lanes.ownWidth
      ? hitTest(column, minute, measured ? x / lanes.ownWidth : 0, options)
      : [];
  const tracked = column.tracks.flatMap((placements, index) => {
    const lane = lanes.tracks[index];
    if (!measured || lane === undefined) return [];
    if (x < lane.from - lanes.reach || x > lane.to + lanes.reach) return [];
    return placements.filter((placement) => {
      const band = touchBand(placement, options);
      return minute >= band.from && minute <= band.to;
    });
  });
  if (tracked.length === 0) return own;
  const distance = (placement: TimeGridPlacement) =>
    Math.abs(minute - touchBand(placement, options).centre);
  return [...own, ...tracked].sort((a, b) => distance(a) - distance(b));
}
