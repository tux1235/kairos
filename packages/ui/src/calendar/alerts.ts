/**
 * Alerts on an event (FR-6): how long before it starts a person wants to be told.
 *
 * Pure, and separate from the list that sets them for the reason `working-hours.ts` is separate
 * from its sheet — what can be wrong here is arithmetic and a reading, and neither needs a
 * screen to be answered.
 *
 * **One unit throughout: minutes before the event's start instant.** Positive is before, `0` is
 * at the start, and negative is after it — which is not a curiosity but the whole of how an
 * all-day alert works. An all-day event starts at local midnight, so "on the day at 09:00" is
 * nine hours *after* its start, and storing it as a signed offset means the scheduler has one
 * rule for every alert in the product (`startMs - minutes`) rather than two that can disagree.
 *
 * **What differs between a timed event and an all-day one is only which offsets are offered.**
 * A timed event is offered minutes and hours; an all-day one is offered days, each landing at
 * the hour the working day starts (FR-15) — because midnight is when the event begins and
 * nobody wants to hear about tomorrow's holiday at 23:45 tonight.
 *
 * **A reading is derived from the offset, never from the setting that suggested it.** An
 * all-day alert of `900` is fifteen hours before midnight, which is 09:00 the day before, and
 * it says so whatever the working day has since been changed to. Reading it back through the
 * *current* setting instead would relabel every alert already saved the moment someone moved
 * their working hours — a row that had quietly started lying about when it fires.
 */
import { clockFormat } from './clock';

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/**
 * What a timed event is offered, in minutes before its start.
 *
 * Eight, which is the list Apple and Google both converged on, and it stops at a day: an alert
 * further out than that is a different intention — a task — and FR-14 owns those.
 */
export const TIMED_ALERT_OFFSETS: readonly number[] = [0, 5, 10, 15, 30, 60, 120, MINUTES_PER_DAY];

/** What an all-day event is offered, in whole days before the day it falls on. */
export const ALL_DAY_ALERT_DAYS: readonly number[] = [0, 1, 2, 7];

/**
 * The all-day offsets, resolved against the hour the working day starts.
 *
 * `days * 1440 - startHour * 60`: a day before the event's midnight, less the hours into the
 * day the alert should land. At a 09:00 working day, "on the day" is `-540` and "1 day before"
 * is `900`.
 */
export function allDayAlertOffsets(startHour: number): number[] {
  return ALL_DAY_ALERT_DAYS.map((days) => days * MINUTES_PER_DAY - startHour * MINUTES_PER_HOUR);
}

/** The offsets an event of this kind may carry, in the order they are offered. */
export function alertOffsets(allDay: boolean, startHour: number): number[] {
  return allDay ? allDayAlertOffsets(startHour) : [...TIMED_ALERT_OFFSETS];
}

export interface AlertReading {
  allDay: boolean;
  locale?: string;
}

/**
 * One alert, in words: `30 minutes before`, `On the day, 09:00`.
 *
 * An all-day reading **names the time it will fire at**, and works that time out from the offset
 * itself: the event starts at local midnight, so an offset of `900` fires fifteen hours before
 * it, which is 09:00 on the previous day. Nothing here consults the working-hours setting — that
 * setting decides which offsets are *offered*, and an alert already chosen must go on meaning
 * what it meant when it was chosen.
 */
export function formatAlert(minutes: number, reading: AlertReading): string {
  if (reading.allDay) {
    // Minutes after the event's own midnight, which is negative for anything before the day.
    const afterMidnight = -minutes;
    const dayShift = Math.floor(afterMidnight / MINUTES_PER_DAY);
    const minuteOfDay = afterMidnight - dayShift * MINUTES_PER_DAY;
    return daysBefore(-dayShift) + ', ' + formatMinuteOfDay(minuteOfDay, reading.locale);
  }
  if (minutes === 0) return 'At the time of the event';
  if (minutes < 0) return plural(-minutes, 'minute') + ' after';
  if (minutes < MINUTES_PER_HOUR) return plural(minutes, 'minute') + ' before';
  if (minutes < MINUTES_PER_DAY && minutes % MINUTES_PER_HOUR === 0) {
    return plural(minutes / MINUTES_PER_HOUR, 'hour') + ' before';
  }
  if (minutes % MINUTES_PER_DAY === 0) {
    return plural(minutes / MINUTES_PER_DAY, 'day') + ' before';
  }
  return plural(minutes, 'minute') + ' before';
}

/**
 * Every alert on an event, read out in full: what a screen reader is given for the row.
 *
 * `None` rather than an empty string, because a row whose value is nothing reads as a row that
 * failed to load.
 */
export function describeAlerts(
  alerts: readonly number[],
  reading: AlertReading,
  alarm = false,
): string {
  if (alerts.length === 0) return 'None';
  return withAlarm(alerts.map((minutes) => formatAlert(minutes, reading)).join(', '), alarm);
}

/**
 * The same alerts as one line of a form row: `30 minutes before +1`.
 *
 * The row is one line at 390dp and three alerts spelled out is not one line, so past the first
 * the rest are counted rather than named — the collapsed reading every calendar uses, and the
 * plane behind it names them all. `describeAlerts` is what the row is *announced* as, so the
 * count never has to be understood by ear.
 */
export function summariseAlerts(
  alerts: readonly number[],
  reading: AlertReading,
  alarm = false,
): string {
  if (alerts.length === 0) return 'None';
  const first = formatAlert(alerts[0]!, reading);
  return withAlarm(alerts.length === 1 ? first : first + ' +' + (alerts.length - 1), alarm);
}

/**
 * Name the alarm **first**, ahead of the offsets it applies to (#49).
 *
 * The reading it is prefixing is already collapsed to fit one line at 390dp, so the row has no
 * room to spare and something will be clipped at the top of the OS font scale. Leading with the
 * alarm decides *what* gets clipped: the tail is `+1`, a count the spoken reading gives in full
 * anyway, and the head is the one word that distinguishes an event which will sound through a
 * silent phone from one that will not. An ellipsis eats the end of a line, so the thing that
 * must survive it goes at the front.
 *
 * It is a clause of the same sentence rather than a badge beside it, because this world states
 * rather than amplifies — a coloured pill saying ALARM would be the barcode the event blocks
 * were kept out of, and it would have to earn a colour the palette does not have spare.
 *
 * **Never said of an empty set.** `Alarm, None` is not English and not true: nothing is
 * scheduled, so nothing sounds. The flag stays on the event either way — see `EventDraft` — and
 * the row simply stops mentioning a voice with nothing to say in it.
 */
function withAlarm(reading: string, alarm: boolean): string {
  return alarm ? 'Alarm, ' + reading : reading;
}

/**
 * Add an alert, or take it off again.
 *
 * Sorted by the offset in the order the picker offers them — nearest the event first — so the
 * list a person reads back is in the order they just chose from, and two events with the same
 * pair of alerts always read identically.
 */
export function toggleAlert(alerts: readonly number[], minutes: number): number[] {
  const next = alerts.includes(minutes)
    ? alerts.filter((alert) => alert !== minutes)
    : [...alerts, minutes];
  return [...next].sort((a, b) => a - b);
}

/**
 * Bring alerts onto a set of offsets they can exist on — what the all-day switch needs.
 *
 * An event that becomes all-day keeps alerts measured against a start that has just moved to
 * midnight, so `30` stops meaning "half an hour before the meeting" and starts meaning "23:30
 * the night before". Each one moves to the nearest offset the new kind offers instead of being
 * dropped: the row visibly changes, which is the honest outcome, and nothing a person asked for
 * disappears while they are looking away.
 */
export function realignAlerts(alerts: readonly number[], offsets: readonly number[]): number[] {
  if (offsets.length === 0) return [];
  const moved = alerts.map((alert) =>
    offsets.reduce((best, offset) =>
      Math.abs(offset - alert) < Math.abs(best - alert) ? offset : best,
    ),
  );
  return [...new Set(moved)].sort((a, b) => a - b);
}

/** `On the day`, `1 day before`, `1 week before`, `2 days after`. */
function daysBefore(days: number): string {
  if (days === 0) return 'On the day';
  if (days === 7) return '1 week before';
  if (days < 0) return plural(-days, 'day') + ' after';
  return plural(days, 'day') + ' before';
}

/** A time of day as the one clock writes it. No zone: this is a reading, not an instant. */
function formatMinuteOfDay(minuteOfDay: number, locale?: string): string {
  const at = new Date(Date.UTC(2021, 0, 1, 0, minuteOfDay));
  return clockFormat(locale, 'UTC').format(at);
}

function plural(count: number, unit: string): string {
  return count + ' ' + unit + (count === 1 ? '' : 's');
}
