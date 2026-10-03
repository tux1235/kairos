/**
 * Wall-clock `HH:MM` times of day, as working hours (`app_user.working_hours`) and an
 * availability link's window (#457) are written. Internal: not exported from the package.
 */

const MINUTES_PER_DAY = 24 * 60;
const CLOCK = /^(\d{2}):(\d{2})$/;

/** Minutes since midnight for `HH:MM`, from `00:00` up to and including `24:00`. */
export function clockMinutes(clock: string): number {
  const match = CLOCK.exec(clock);
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  if (!match || Number(match[2]) > 59 || minutes > MINUTES_PER_DAY) {
    throw new RangeError(`A time of day must be HH:MM up to 24:00, got "${clock}"`);
  }
  return minutes;
}
