/**
 * True free time as the board draws it (D-4, #471): the time that isn't free for a reason other
 * than an event, screened on the day and week views, and the free windows the editor offers.
 *
 * View logic only. Which time is free is `packages/core`'s `computeTrueFreeTime` (#464); the
 * client turns its answer into these, with their words, and the views place them.
 */
import type { TimeGridColumn } from './time-grid';

/** Why a piece of time isn't free. Busy time is the event itself, which is drawn already. */
export type NotFreeReason = 'outside_hours' | 'travel' | 'buffer' | 'recovery';

export interface NotFreeTime {
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
  reason: NotFreeReason;
  /** What it is, printed in the piece and read out: `Travel to Office`, `Outside hours`. */
  label: string;
}

/** A free window "Find a time" offers: the event can start at `startMs` and end inside it. */
export interface FreeSlot {
  startMs: number;
  endMs: number;
}

export interface ColumnNotFree {
  piece: NotFreeTime;
  /** Minutes from the column's local midnight, clamped to the column. */
  startMinute: number;
  endMinute: number;
  /** It runs to the column's start: the morning before the working day. Its label goes last. */
  fromDayStart: boolean;
}

/** The pieces that fall on a column, on its own minute scale, in order. */
export function notFreeInColumn(
  column: TimeGridColumn,
  pieces: readonly NotFreeTime[],
): ColumnNotFree[] {
  return pieces
    .filter((piece) => piece.endMs > column.startMs && piece.startMs < column.endMs)
    .map((piece) => {
      const from = Math.max(piece.startMs, column.startMs);
      const to = Math.min(piece.endMs, column.endMs);
      return {
        piece,
        startMinute: (from - column.startMs) / 60_000,
        endMinute: (to - column.startMs) / 60_000,
        fromDayStart: from === column.startMs,
      };
    });
}

/**
 * What free time takes away around events, set in Settings (#471). Each value is one of a few
 * choices, so the settings sheet offers them as pills and a stored value can be checked.
 */
export interface FreeTimeSettings {
  /** Minutes kept clear before and after every event. */
  bufferMinutes: BufferMinutes;
  /** Minutes to get between two places, when one event is somewhere else from the last. */
  travelMinutes: TravelMinutes;
  /** A rest after a long stretch of events, or `null` for none. */
  recovery: Recovery;
}

export const BUFFER_CHOICES = [0, 5, 10, 15] as const;
export type BufferMinutes = (typeof BUFFER_CHOICES)[number];
export const TRAVEL_CHOICES = [0, 15, 30, 45, 60] as const;
export type TravelMinutes = (typeof TRAVEL_CHOICES)[number];
/** `restMinutes` after `afterBusyMinutes` of events in a row: core's `RecoveryRule`, two of them. */
export const RECOVERY_CHOICES = [
  null,
  { afterBusyMinutes: 120, restMinutes: 15 },
  { afterBusyMinutes: 180, restMinutes: 30 },
] as const;
export type Recovery = (typeof RECOVERY_CHOICES)[number];

/** The settings row's reading: `30 min travel · no buffer · no rest`. */
export function describeFreeTime(settings: FreeTimeSettings): string {
  return [
    settings.travelMinutes === 0 ? 'no travel' : `${settings.travelMinutes} min travel`,
    settings.bufferMinutes === 0 ? 'no buffer' : `${settings.bufferMinutes} min buffer`,
    settings.recovery === null
      ? 'no rest'
      : `${settings.recovery.restMinutes} min rest after ${settings.recovery.afterBusyMinutes / 60} h`,
  ].join(' · ');
}
