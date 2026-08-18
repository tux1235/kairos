/**
 * Placeholder so the workspace typechecks. Replaced by the Expo Router web target in P1 (Dev A).
 */
import { offsetMsAt } from '@kairos/core';

/** `+02:00` style label for the secondary time-zone rail in day/week views (FR-9). */
export function offsetLabel(instantMs: number, tz: string): string {
  const minutes = offsetMsAt(instantMs, tz) / 60_000;
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  return `${sign}${hours}:${String(absolute % 60).padStart(2, '0')}`;
}
