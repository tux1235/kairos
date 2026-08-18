/**
 * Placeholder so the workspace typechecks and the `@kairos/core` link is exercised from a
 * client package. Replaced by the Expo Router shell in P1 (Dev A).
 */
import { instantToZoned } from '@kairos/core';

/** The wall-clock time the next event starts, in the user's home zone. */
export function describeStart(instantMs: number, homeTz: string): string {
  const { hour, minute } = instantToZoned(instantMs, homeTz);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
