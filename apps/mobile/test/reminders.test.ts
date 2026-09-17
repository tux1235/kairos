/**
 * The plan (FR-6): which notifications a calendar is owed, and what they say.
 *
 * Pure, so this is where the arithmetic of reminders is actually settled — the scheduler above
 * it only hands the list to the OS. What is worth pinning here is the three things a reminder
 * gets wrong in the field: it fires for an event that has gone, it fires in the past, or there
 * are more of them than the phone will hold.
 */
import { describe, expect, it } from 'vitest';
import { MAX_SCHEDULED, planReminders } from '../src/reminders';
import type { StoredEvent } from '../src/calendar-store';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;
/** 10 September 2026, 09:00 in Zagreb (CEST, UTC+2). */
const SEP_10_0900 = Date.UTC(2026, 8, 10, 7);
const NOW = SEP_10_0900 - 3 * 3_600_000;

function event(over: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'e1',
    title: 'Coffee with Ana',
    startMs: SEP_10_0900,
    endMs: SEP_10_0900 + 30 * MINUTE,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
    ...over,
  };
}

const options = { timeZone: ZAGREB, locale: 'en-GB' };

describe('a repeating event (FR-5)', () => {
  it('is owed an alert for each occurrence coming up, not only its first', () => {
    const plan = planReminders(
      [event({ alerts: [10], rrule: 'FREQ=WEEKLY', startMs: SEP_10_0900 - 7 * 24 * 3_600_000 })],
      NOW,
      options,
    );

    // The series started a week ago; what is owed is this week's and the weeks after it.
    expect(plan[0]!.fireAtMs).toBe(SEP_10_0900 - 10 * MINUTE);
    expect(plan[1]!.fireAtMs).toBe(SEP_10_0900 + 7 * 24 * 3_600_000 - 10 * MINUTE);
    // Keys stay distinct, and a tapped notification still names the event it belongs to.
    expect(new Set(plan.map((it) => it.key)).size).toBe(plan.length);
    expect(plan.every((it) => it.eventId === 'e1')).toBe(true);
  });

  it('looks a few weeks ahead, not forever', () => {
    const daily = event({ alerts: [10], rrule: 'FREQ=DAILY' });

    const plan = planReminders([daily], NOW, options);

    expect(plan.length).toBeGreaterThan(20);
    expect(plan.at(-1)!.fireAtMs).toBeLessThan(NOW + 36 * 24 * 3_600_000);
  });
});

describe('what is planned', () => {
  it('plans nothing for a calendar nobody asked to be told about', () => {
    expect(planReminders([event()], NOW, options)).toEqual([]);
  });

  it('fires one alert per offset, at the offset before the start', () => {
    const plan = planReminders([event({ alerts: [10, 60] })], NOW, options);

    expect(plan.map((it) => it.fireAtMs)).toEqual([
      SEP_10_0900 - 60 * MINUTE,
      SEP_10_0900 - 10 * MINUTE,
    ]);
  });

  it('keys each one by the event and the offset, so two plans can be compared', () => {
    const plan = planReminders([event({ alerts: [10] })], NOW, options);
    expect(plan[0]!.key).toBe('e1@10');
    expect(plan[0]!.eventId).toBe('e1');
  });

  it('takes an all-day alert after the start as readily as one before it', () => {
    // "On the day, 09:00" is nine hours *after* an all-day event's midnight: a negative offset.
    const midnight = Date.UTC(2026, 8, 9, 22);
    const plan = planReminders(
      [event({ allDay: true, startMs: midnight, endMs: midnight + 86_400_000, alerts: [-540] })],
      NOW - 86_400_000,
      options,
    );

    expect(plan[0]!.fireAtMs).toBe(midnight + 540 * MINUTE);
  });
});

describe('what is left out', () => {
  it('drops an alert whose moment has passed rather than firing it late', () => {
    // The OS would deliver it the instant it was scheduled, which is not a reminder.
    const plan = planReminders([event({ alerts: [10, 1440] })], NOW, options);
    expect(plan.map((it) => it.key)).toEqual(['e1@10']);
  });

  it('drops one exactly on the moment, because it is already gone by the time it lands', () => {
    expect(planReminders([event({ alerts: [180] })], NOW, options)).toEqual([]);
  });

  it('keeps the soonest and stops, because a phone will not hold more', () => {
    // iOS keeps 64 pending notifications and drops the newest past that, which is the wrong
    // end — so the cut is made here, at the far end, on purpose.
    const many = Array.from({ length: 40 }, (_, index) =>
      event({
        id: 'e' + index,
        startMs: SEP_10_0900 + index * 86_400_000,
        endMs: SEP_10_0900 + index * 86_400_000 + 30 * MINUTE,
        alerts: [10, 60],
      }),
    );
    const plan = planReminders(many, NOW, options);

    expect(plan).toHaveLength(MAX_SCHEDULED);
    expect(plan[0]!.fireAtMs).toBeLessThan(plan[MAX_SCHEDULED - 1]!.fireAtMs);
  });

  it('sorts across events, not within one, so the soonest sixty are the soonest sixty', () => {
    const later = event({ id: 'later', startMs: SEP_10_0900 + 3_600_000, alerts: [10] });
    const sooner = event({ id: 'sooner', alerts: [10] });
    const plan = planReminders([later, sooner], NOW, options);

    expect(plan.map((it) => it.eventId)).toEqual(['sooner', 'later']);
  });
});

describe('an alert that is an alarm (#49)', () => {
  it('marks every alert of an alarmed event, because the flag is the event’s', () => {
    // One flag over the set, copied down onto each planned notification: the thing the OS is
    // handed is an alert, so the alert is what has to carry which channel it belongs on.
    const plan = planReminders([event({ alerts: [10, 60], alarm: true })], NOW, options);

    expect(plan).toHaveLength(2);
    expect(plan.every((reminder) => reminder.alarm)).toBe(true);
  });

  it('leaves an ordinary event’s alerts as notifications', () => {
    const plan = planReminders([event({ alerts: [10] })], NOW, options);

    expect(plan[0]?.alarm).toBe(false);
  });

  it('plans nothing at all for an alarm with no alerts', () => {
    // The flag is meaningless without something to sound, and it does not conjure one.
    expect(planReminders([event({ alarm: true })], NOW, options)).toEqual([]);
  });
});

describe('what it says', () => {
  it('names the day and the range, in the one clock', () => {
    const plan = planReminders([event({ alerts: [10] })], NOW, options);

    expect(plan[0]!.title).toBe('Coffee with Ana');
    expect(plan[0]!.body).toBe('Thu 10 Sept, 09:00 – 09:30');
  });

  it('says all day rather than a range for an event that has none', () => {
    const midnight = Date.UTC(2026, 8, 9, 22);
    const plan = planReminders(
      [event({ allDay: true, startMs: midnight, endMs: midnight + 86_400_000, alerts: [-540] })],
      NOW - 86_400_000,
      options,
    );

    expect(plan[0]!.body).toBe('Thu 10 Sept, all day');
  });

  it('names the day even for an alert ten minutes out, because the same body serves a week', () => {
    const plan = planReminders([event({ alerts: [10] })], NOW, options);
    expect(plan[0]!.body).toContain('Thu 10 Sept');
  });
});
