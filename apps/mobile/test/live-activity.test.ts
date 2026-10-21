/**
 * What the Live Activity shows (#719): the next timed event, from an hour before it starts until
 * it ends.
 *
 * Pure, like the widget's reading, so the part that can be wrong (which event, when it appears,
 * what follows it) is settled here and the activity only draws it.
 */
import { describe, expect, it } from 'vitest';
import type { StoredEvent } from '../src/calendar-store';
import { liveActivityAt } from '../src/live-activity';
import { widgetEventLink } from '../src/widget-day';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Thursday 10 September 2026, local midnight in Zagreb (CEST, UTC+2). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const SEP_11 = SEP_10 + 24 * HOUR;
const at = (day: number, hour: number, minute = 0) => day + hour * HOUR + minute * MINUTE;

function event(over: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'e1',
    title: 'Standup',
    startMs: at(SEP_10, 9),
    endMs: at(SEP_10, 9, 30),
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

const standup = event({ location: 'Room 4' });
const review = event({
  id: 'e2',
  title: 'Design review',
  startMs: at(SEP_10, 10),
  endMs: at(SEP_10, 11),
});

describe('liveActivityAt', () => {
  it('shows nothing more than an hour before the next event', () => {
    expect(liveActivityAt([standup], at(SEP_10, 7, 59), options)).toBeNull();
  });

  it('shows the next event from an hour before it starts', () => {
    const activity = liveActivityAt([standup], at(SEP_10, 8), options);

    expect(activity).toEqual({
      startMs: at(SEP_10, 9),
      endMs: at(SEP_10, 9, 30),
      time: '09:00',
      title: 'Standup',
      inkLight: expect.stringMatching(/^#/),
      inkDark: expect.stringMatching(/^#/),
      detail: 'Room 4',
      link: widgetEventLink('e1', at(SEP_10, 9)),
    });
  });

  it('keeps the event while it is on, and lets it go when it ends', () => {
    expect(liveActivityAt([standup], at(SEP_10, 9, 29), options)?.title).toBe('Standup');
    expect(liveActivityAt([standup], at(SEP_10, 9, 30), options)).toBeNull();
  });

  it('says what follows the event the same day, after its place', () => {
    const activity = liveActivityAt([review, standup], at(SEP_10, 8, 30), options);

    expect(activity?.title).toBe('Standup');
    expect(activity?.detail).toBe('Room 4 · then 10:00');
  });

  it('moves to the event after once the one under way ends', () => {
    expect(liveActivityAt([standup, review], at(SEP_10, 9, 30), options)?.title).toBe(
      'Design review',
    );
  });

  it('says nothing of an event that follows on another day', () => {
    const late = event({
      id: 'l',
      title: 'Night shift',
      startMs: at(SEP_10, 23, 30),
      endMs: at(SEP_10, 23, 45),
    });
    const early = event({
      id: 'm',
      title: 'Train',
      startMs: at(SEP_11, 0, 15),
      endMs: at(SEP_11, 1),
    });

    expect(liveActivityAt([late, early], at(SEP_10, 23), options)?.detail).toBe('');
  });

  it('crosses midnight to an event starting within the hour', () => {
    const train = event({
      id: 'm',
      title: 'Train',
      startMs: at(SEP_11, 0, 15),
      endMs: at(SEP_11, 1),
    });

    expect(liveActivityAt([train], at(SEP_10, 23, 30), options)?.title).toBe('Train');
  });

  it('never shows an all-day event', () => {
    const holiday = event({ id: 'h', allDay: true, startMs: SEP_10, endMs: SEP_11 });

    expect(liveActivityAt([holiday], at(SEP_10, 8), options)).toBeNull();
  });

  it('shows the occurrence of a repeating event, and opens that occurrence', () => {
    const daily = event({ rrule: 'FREQ=DAILY' });
    const activity = liveActivityAt([daily], at(SEP_11, 8, 30), options);

    expect(activity?.startMs).toBe(at(SEP_11, 9));
    expect(activity?.link).toContain(`at=${at(SEP_11, 9)}`);
  });

  it('leads with the earlier start when two events are close', () => {
    const coffee = event({ id: 'c', title: 'Coffee', startMs: at(SEP_10, 9, 15) });

    expect(liveActivityAt([coffee, standup], at(SEP_10, 8, 30), options)?.title).toBe('Standup');
  });
});
