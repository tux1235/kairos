/**
 * True free time on the board (D-4, #471).
 *
 * Core decides what is free (#464); what this file pins down is what the board asks it — its own
 * occurrences against the settings on this device — and the words the answer comes back in.
 */
import { describe, expect, it } from 'vitest';
import { draftFromEvent } from '@kairos/ui';
import type { EventDraft } from '@kairos/ui';
import { freeSlots, notFreeTime, weeklyHours, whyNotFree } from '../src/free-time';
import type { FreeTimeInput } from '../src/free-time';
import type { StoredEvent } from '../src/calendar-store';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Thursday 8 October 2026, 00:00 in Zagreb (CEST, UTC+2). */
const THU = Date.UTC(2026, 9, 7, 22);
const at = (hour: number, minute = 0) => THU + hour * HOUR + minute * MINUTE;

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'standup',
    title: 'Standup',
    startMs: at(10),
    endMs: at(11),
    allDay: false,
    colour: '#3B82F6',
    location: 'Home',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
    ...overrides,
  };
}

/** The issue's day: 09:00–17:00, a meeting at home at 10:00 and one at the office at noon. */
function input(overrides: Partial<FreeTimeInput> = {}): FreeTimeInput {
  return {
    events: [
      event(),
      event({ id: 'client', title: 'Client', startMs: at(12), endMs: at(13), location: 'Office' }),
    ],
    settings: { bufferMinutes: 0, travelMinutes: 30, recovery: null },
    workingHours: { startHour: 9, endHour: 17 },
    timeZone: ZAGREB,
    ...overrides,
  };
}

function draft(startMs: number, endMs: number, overrides: Partial<EventDraft> = {}): EventDraft {
  return {
    ...draftFromEvent({
      id: 'draft',
      title: 'Lunch',
      startMs,
      endMs,
      allDay: false,
      colour: '#3B82F6',
    }),
    id: null,
    ...overrides,
  };
}

describe('the screened time on the board', () => {
  it('takes the travel out of the gap between two places, and names where to', () => {
    const pieces = notFreeTime(input(), THU, THU + DAY);

    expect(pieces).toContainEqual({
      startMs: at(11, 30),
      endMs: at(12),
      reason: 'travel',
      label: 'Travel to Office',
    });
  });

  it('takes no time for an all-day event, a birthday on the day of the meetings', () => {
    // Found on the emulator (#471): a synced birthday made the whole day busy, so nothing was
    // screened and Find a time skipped the day.
    const birthday = event({
      id: 'birthday',
      title: 'Happy birthday',
      startMs: THU,
      endMs: THU + DAY,
      allDay: true,
      location: '',
    });
    const pieces = notFreeTime(input({ events: [...input().events, birthday] }), THU, THU + DAY);

    expect(pieces.map((it) => it.reason)).toEqual(['outside_hours', 'travel', 'outside_hours']);
    expect(freeSlots(draft(at(9), at(10)), input({ events: [birthday] }), THU)[0]).toEqual({
      startMs: at(9),
      endMs: at(17),
    });
  });

  it('screens the hours outside the working day, morning and evening', () => {
    const outside = notFreeTime(input(), THU, THU + DAY).filter(
      (it) => it.reason === 'outside_hours',
    );

    expect(outside.map((it) => [it.startMs, it.endMs])).toEqual([
      [THU, at(9)],
      [at(17), THU + DAY],
    ]);
    expect(outside[0]!.label).toBe('Outside hours');
  });

  it('screens nothing as outside hours when working hours are off (#683)', () => {
    const off = input({ workingHours: null });

    expect(notFreeTime(off, THU, THU + DAY).some((it) => it.reason === 'outside_hours')).toBe(
      false,
    );
    expect(whyNotFree(draft(at(18), at(19)), off)).toBeNull();
    // Find a time searches the whole day: the first hour free is midnight, not 09:00.
    expect(freeSlots(draft(at(9), at(10)), off, THU)[0]?.startMs).toBe(THU);
  });

  it('applies the working day to every day of the week, Sunday included', () => {
    const hours = weeklyHours({ startHour: 8, endHour: 16 });

    expect(Object.keys(hours).sort()).toEqual(['fri', 'mon', 'sat', 'sun', 'thu', 'tue', 'wed']);
    expect(hours.sun).toEqual([['08:00', '16:00']]);
  });

  it('pads events by the buffer, and leaves the events themselves to the board', () => {
    const pieces = notFreeTime(
      input({ settings: { bufferMinutes: 10, travelMinutes: 0, recovery: null } }),
      THU,
      THU + DAY,
    );

    expect(pieces.filter((it) => it.reason === 'buffer')[0]).toMatchObject({
      startMs: at(9, 50),
      endMs: at(10),
      label: 'Buffer',
    });
    expect(pieces.some((it) => (it.reason as string) === 'busy')).toBe(false);
  });

  it('rests after a long stretch, when a rest is set', () => {
    const pieces = notFreeTime(
      input({
        events: [event({ startMs: at(9), endMs: at(11) })],
        settings: {
          bufferMinutes: 0,
          travelMinutes: 0,
          recovery: { afterBusyMinutes: 120, restMinutes: 15 },
        },
      }),
      THU,
      THU + DAY,
    );

    expect(pieces).toContainEqual({
      startMs: at(11),
      endMs: at(11, 15),
      reason: 'recovery',
      label: 'Rest',
    });
  });

  it('follows a repeating event week by week, the way the board draws it', () => {
    const nextWeek = 7 * DAY;
    const pieces = notFreeTime(
      input({
        events: [
          event({
            id: 'client',
            title: 'Client',
            startMs: at(12),
            endMs: at(13),
            rrule: 'FREQ=WEEKLY',
            location: 'Office',
          }),
          event({ startMs: at(10) + nextWeek, endMs: at(11) + nextWeek }),
        ],
      }),
      THU + nextWeek,
      THU + nextWeek + DAY,
    );

    expect(pieces.filter((it) => it.reason === 'travel')).toEqual([
      {
        startMs: at(11, 30) + nextWeek,
        endMs: at(12) + nextWeek,
        reason: 'travel',
        label: 'Travel to Office',
      },
    ]);
  });

  it('takes no trip from a place somebody was days ago', () => {
    const pieces = notFreeTime(
      input({
        events: [
          event({ id: 'gym', title: 'Gym', startMs: at(18), endMs: at(19), location: 'Gym' }),
          event({ startMs: at(10) + 7 * DAY, endMs: at(11) + 7 * DAY }),
        ],
      }),
      THU + 7 * DAY,
      THU + 8 * DAY,
    );

    expect(pieces.some((it) => it.reason === 'travel')).toBe(false);
  });
});

describe('why the editor says a time is not free', () => {
  it('names the event a trip is for', () => {
    expect(whyNotFree(draft(at(11, 30), at(12)), input())).toBe(
      'In the travel time before Client (30 min).',
    );
  });

  it('names the working day when the time is outside it', () => {
    expect(whyNotFree(draft(at(18), at(19)), input())).toBe(
      'Outside your working hours, 09:00 – 17:00.',
    );
  });

  it('says nothing about free time, or about an all-day event', () => {
    expect(whyNotFree(draft(at(14), at(15)), input())).toBeNull();
    expect(whyNotFree(draft(THU, THU + DAY, { allDay: true }), input())).toBeNull();
  });

  it('never calls an event in its own way', () => {
    // Client opened in the editor: its own trip and its own time are not news to it.
    const editing = draft(at(12), at(13), { id: 'client' });
    const busy = whyNotFree(editing, input());

    expect(busy).toBeNull();
  });
});

describe('when could I fit this', () => {
  it('offers the free windows that hold the length, earliest first, on the quarter-hour', () => {
    const slots = freeSlots(draft(at(9), at(10)), input(), THU);

    expect(slots[0]).toEqual({ startMs: at(9), endMs: at(10) });
    // 11:00–11:30 is free but half an hour; 13:00–17:00 holds it.
    expect(slots[1]).toEqual({ startMs: at(13), endMs: at(17) });
    expect(slots.length).toBeLessThanOrEqual(6);
  });

  it('starts from now on a day that has begun, rounded up to the quarter', () => {
    const slots = freeSlots(draft(at(9), at(10)), input(), at(13, 7));

    expect(slots[0]!.startMs).toBe(at(13, 15));
  });

  it('finds an event being moved its own time back', () => {
    const slots = freeSlots(draft(at(10), at(11), { id: 'standup' }), input(), THU);

    // Client is then the day's first event with a place, and core gives a day's first no trip.
    expect(slots[0]).toEqual({ startMs: at(9), endMs: at(12) });
  });

  it('offers nothing for an all-day event', () => {
    expect(freeSlots(draft(THU, THU + DAY, { allDay: true }), input(), THU)).toEqual([]);
  });
});
