/**
 * The alert model (FR-6).
 *
 * Everything here is arithmetic and a reading, which is the whole reason `alerts.ts` is separate
 * from the list that sets them — the two things most likely to be wrong about a reminder are
 * *when* it fires and *what it claims* about when it fires, and neither needs a screen.
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_DAY_ALERT_DAYS,
  TIMED_ALERT_OFFSETS,
  alertOffsets,
  allDayAlertOffsets,
  describeAlerts,
  formatAlert,
  realignAlerts,
  summariseAlerts,
  toggleAlert,
} from '../src/calendar/alerts';

const TIMED = { allDay: false, locale: 'en-GB' };
const ALL_DAY = { allDay: true, locale: 'en-GB' };

describe('what is offered', () => {
  it('offers a timed event minutes, hours and a day, and stops there', () => {
    // Past a day an alert is a different intention — a task, which is FR-14's.
    expect(TIMED_ALERT_OFFSETS).toEqual([0, 5, 10, 15, 30, 60, 120, 1440]);
    expect(alertOffsets(false, 9)).toEqual([...TIMED_ALERT_OFFSETS]);
  });

  it('measures an all-day event in days from the hour the working day starts', () => {
    // An all-day event starts at local midnight, so "on the day at 09:00" is nine hours *after*
    // its start: -540. A day before at 09:00 is 1440 - 540 = 900.
    expect(allDayAlertOffsets(9)).toEqual([-540, 900, 2340, 9540]);
    expect(ALL_DAY_ALERT_DAYS).toEqual([0, 1, 2, 7]);
  });

  it('moves the whole all-day list when the working day moves', () => {
    // Someone whose day starts at 07:00 is told at 07:00, not at 09:00 — which is the only
    // thing the working-hours setting is asked for here.
    expect(allDayAlertOffsets(7)).toEqual([-420, 1020, 2460, 9660]);
  });
});

describe('how one reads', () => {
  it('names the minutes, the hours and the day a timed alert is worth', () => {
    expect(formatAlert(0, TIMED)).toBe('At the time of the event');
    expect(formatAlert(5, TIMED)).toBe('5 minutes before');
    expect(formatAlert(60, TIMED)).toBe('1 hour before');
    expect(formatAlert(120, TIMED)).toBe('2 hours before');
    expect(formatAlert(1440, TIMED)).toBe('1 day before');
  });

  it('says the time an all-day alert lands at, worked out from the offset itself', () => {
    expect(formatAlert(-540, ALL_DAY)).toBe('On the day, 09:00');
    expect(formatAlert(900, ALL_DAY)).toBe('1 day before, 09:00');
    expect(formatAlert(2340, ALL_DAY)).toBe('2 days before, 09:00');
    expect(formatAlert(9540, ALL_DAY)).toBe('1 week before, 09:00');
  });

  it('goes on reading an alert the same way after the working day is changed', () => {
    // The one thing this must never do. An alert chosen while the day started at 09:00 fires at
    // 09:00 for ever; reading it back through the *current* setting would silently relabel every
    // alert on the calendar the moment somebody moved their hours.
    const chosenAtNine = allDayAlertOffsets(9)[1]!;
    expect(formatAlert(chosenAtNine, ALL_DAY)).toBe('1 day before, 09:00');
    // …and a new one chosen at 07:00 reads as 07:00, on the same screen, at the same time.
    expect(formatAlert(allDayAlertOffsets(7)[1]!, ALL_DAY)).toBe('1 day before, 07:00');
  });

  it('writes the one clock, never AM/PM, whatever the locale asks for', () => {
    expect(formatAlert(-540, { allDay: true, locale: 'en-US' })).toBe('On the day, 09:00');
  });
});

describe('how a set of them reads', () => {
  it('collapses past the first for the row, and names them all for the ear', () => {
    const alerts = [10, 1440];
    expect(summariseAlerts(alerts, TIMED)).toBe('10 minutes before +1');
    expect(describeAlerts(alerts, TIMED)).toBe('10 minutes before, 1 day before');
  });

  it('says None rather than nothing, because a blank row reads as a broken one', () => {
    expect(summariseAlerts([], TIMED)).toBe('None');
    expect(describeAlerts([], TIMED)).toBe('None');
  });

  it('does not collapse a single alert', () => {
    expect(summariseAlerts([30], TIMED)).toBe('30 minutes before');
  });

  /**
   * The alarm (#49) is one flag over the whole set, so it is one clause of the set's reading —
   * and it comes first, because the row is one line at 390dp and an ellipsis eats the end of a
   * line. What must survive the clipping goes in front of what the ear is given in full anyway.
   */
  it('names an alarm ahead of the offsets it applies to', () => {
    const alerts = [10, 1440];
    expect(summariseAlerts(alerts, TIMED, true)).toBe('Alarm, 10 minutes before +1');
    expect(describeAlerts(alerts, TIMED, true)).toBe('Alarm, 10 minutes before, 1 day before');
  });

  it('reads an all-day set as an alarm the same way', () => {
    expect(summariseAlerts([900], ALL_DAY, true)).toBe('Alarm, 1 day before, 09:00');
  });

  it('says nothing of an alarm with no alerts to sound', () => {
    // `Alarm, None` is neither English nor true: an empty set schedules nothing, so nothing
    // arrives in either voice. The flag stays on the event; the row stops mentioning it.
    expect(summariseAlerts([], TIMED, true)).toBe('None');
    expect(describeAlerts([], TIMED, true)).toBe('None');
  });

  it('is a notification unless it is told otherwise', () => {
    expect(summariseAlerts([30], TIMED)).toBe(summariseAlerts([30], TIMED, false));
  });
});

describe('choosing them', () => {
  it('adds one, takes it off again, and keeps the list in the order it was offered in', () => {
    expect(toggleAlert([], 30)).toEqual([30]);
    expect(toggleAlert([30], 10)).toEqual([10, 30]);
    expect(toggleAlert([10, 30], 30)).toEqual([10]);
  });
});

describe('realigning them when the kind of event changes', () => {
  it('moves each alert to the nearest one its new kind offers, rather than dropping it', () => {
    // 30 minutes before a timed meeting is nothing an all-day event can mean. The nearest thing
    // it *can* mean is "on the day", and the row shows that change rather than swallowing it.
    expect(realignAlerts([30], allDayAlertOffsets(9))).toEqual([-540]);
    expect(realignAlerts([1440], allDayAlertOffsets(9))).toEqual([900]);
  });

  it('brings an all-day alert back to a timed one the same way', () => {
    expect(realignAlerts([-540], [...TIMED_ALERT_OFFSETS])).toEqual([0]);
    expect(realignAlerts([900], [...TIMED_ALERT_OFFSETS])).toEqual([1440]);
  });

  it('collapses two alerts that land on the same offset instead of storing it twice', () => {
    // 5 and 10 minutes before both become "on the day" — one alert, not two identical ones.
    expect(realignAlerts([5, 10], allDayAlertOffsets(9))).toEqual([-540]);
  });

  it('leaves alerts that are already offered exactly where they are', () => {
    expect(realignAlerts([10, 60], [...TIMED_ALERT_OFFSETS])).toEqual([10, 60]);
  });
});
