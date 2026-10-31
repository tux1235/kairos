/**
 * What the home-screen widgets show (#718): today's next events, as of one instant, and the
 * timeline of those readings a phone shows with Kairos closed.
 *
 * Pure, like the reminder plan, so the part of a widget that can be wrong (which event is next,
 * when the day is over, what a tap opens) is settled here and the two native widgets only draw it.
 */
import { describe, expect, it } from 'vitest';
import type { StoredEvent } from '../src/calendar-store';
import { openedPath } from '../src/open-with';
import {
  WIDGET_TODAY_LINK,
  currentWidgetDay,
  nextWidgetChange,
  widgetDay,
  widgetEventLink,
  widgetLinkTarget,
  widgetTimeline,
} from '../src/widget-day';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Thursday 10 September 2026, local midnight in Zagreb (CEST, UTC+2). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const SEP_11 = SEP_10 + 24 * HOUR;
const SEP_12 = SEP_11 + 24 * HOUR;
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

const standup = event();
const lunch = event({
  id: 'e2',
  title: 'Lunch with Ana',
  startMs: at(SEP_10, 12, 30),
  endMs: at(SEP_10, 13, 30),
  colour: '#15803D',
});
const review = event({
  id: 'e3',
  title: 'Design review',
  startMs: at(SEP_10, 15),
  endMs: at(SEP_10, 16),
});
const gym = event({ id: 'e4', title: 'Gym', startMs: at(SEP_10, 18), endMs: at(SEP_10, 19) });
const dinner = event({ id: 'e5', title: 'Dinner', startMs: at(SEP_10, 20), endMs: at(SEP_10, 22) });
const holiday = event({ id: 'h1', title: 'Holiday', startMs: SEP_10, endMs: SEP_11, allDay: true });

describe('widgetDay', () => {
  it('names the day it is about', () => {
    const day = widgetDay([], at(SEP_10, 8), options);

    expect(day.dayNumber).toBe('10');
    expect(day.weekday).toBe('THU');
  });

  it('leads with the next event, and says what follows it', () => {
    const day = widgetDay([lunch, standup, review], at(SEP_10, 8), options);

    expect(day.state).toBe('ahead');
    expect(day.lead).toMatchObject({ now: false, time: '09:00', title: 'Standup' });
    expect(day.then).toBe('12:30');
  });

  it('leads with the event under way as now', () => {
    const day = widgetDay([standup, lunch], at(SEP_10, 9, 10), options);

    expect(day.lead).toMatchObject({ now: true, title: 'Standup' });
    expect(day.then).toBe('12:30');
  });

  it('drops an event once it has ended', () => {
    const day = widgetDay([standup, lunch], at(SEP_10, 9, 30), options);

    expect(day.lead).toMatchObject({ now: false, title: 'Lunch with Ana' });
    expect(day.then).toBeNull();
  });

  it('lists three, and counts the rest', () => {
    const day = widgetDay([standup, lunch, review, gym, dinner], at(SEP_10, 8), options);

    expect(day.rows.map((row) => row.title)).toEqual([
      'Standup',
      'Lunch with Ana',
      'Design review',
    ]);
    expect(day.more).toBe(2);
  });

  it('prints each event in its ink, for both stocks', () => {
    const day = widgetDay([lunch], at(SEP_10, 8), options);

    // Green, as `inkFor` prints it on paper and on black.
    expect(day.rows[0]).toMatchObject({ inkLight: '#00A95C', inkDark: '#33DB8C' });
  });

  it('keeps an all-day event to its own line, never as next', () => {
    const day = widgetDay([holiday, lunch], at(SEP_10, 8), options);

    expect(day.allDay).toEqual(['Holiday']);
    expect(day.lead?.title).toBe('Lunch with Ana');
    expect(day.rows.map((row) => row.title)).toEqual(['Lunch with Ana']);
  });

  it('says the day is over, and shows tomorrow’s first event', () => {
    const tomorrow = event({
      id: 't1',
      title: 'Dentist',
      startMs: at(SEP_11, 10),
      endMs: at(SEP_11, 11),
    });
    const later = event({
      id: 't2',
      title: 'Call Mum',
      startMs: at(SEP_11, 17),
      endMs: at(SEP_11, 18),
    });

    const day = widgetDay([standup, later, tomorrow], at(SEP_10, 21), options);

    expect(day.state).toBe('over');
    expect(day.lead).toBeNull();
    expect(day.rows).toEqual([]);
    expect(day.tomorrow).toMatchObject({ time: '10:00', title: 'Dentist', allDay: false });
  });

  it('shows tomorrow’s all-day event when it has nothing timed', () => {
    const trip = event({ id: 't1', title: 'Trip', startMs: SEP_11, endMs: SEP_12, allDay: true });

    expect(widgetDay([standup, trip], at(SEP_10, 21), options).tomorrow).toMatchObject({
      title: 'Trip',
      allDay: true,
    });
  });

  it('counts a day with only an all-day event as over once it is the only thing left', () => {
    expect(widgetDay([holiday], at(SEP_10, 8), options).state).toBe('over');
  });

  it('says nothing is on when today has nothing at all', () => {
    const day = widgetDay([], at(SEP_10, 8), options);

    expect(day.state).toBe('empty');
    expect(day.tomorrow).toBeNull();
  });

  it('carries an event that began yesterday into today until it ends', () => {
    const overnight = event({
      id: 'n1',
      title: 'Night shift',
      startMs: at(SEP_10, -2),
      endMs: at(SEP_10, 6),
    });

    expect(widgetDay([overnight], at(SEP_10, 1), options).lead).toMatchObject({
      now: true,
      title: 'Night shift',
    });
  });

  it('draws a repeating event’s occurrence for today', () => {
    const daily = event({
      id: 's1',
      title: 'Walk',
      startMs: at(SEP_10, 7) - 7 * 24 * HOUR,
      endMs: at(SEP_10, 7, 30) - 7 * 24 * HOUR,
      rrule: 'FREQ=DAILY',
    });

    const day = widgetDay([daily], at(SEP_10, 6), options);

    expect(day.lead).toMatchObject({ title: 'Walk', time: '07:00' });
    expect(day.lead?.link).toBe(widgetEventLink('s1@' + at(SEP_10, 7), at(SEP_10, 7)));
  });

  it('opens the event that was tapped, and today from anywhere else', () => {
    const day = widgetDay([standup], at(SEP_10, 8), options);

    expect(day.lead?.link).toBe(widgetEventLink('e1', at(SEP_10, 9)));
    expect(day.link).toBe(WIDGET_TODAY_LINK);
  });
});

describe('widgetTimeline', () => {
  it('starts now and changes at every start and end still to come', () => {
    const entries = widgetTimeline([standup, lunch], at(SEP_10, 9, 10), options);

    expect(entries.map((entry) => entry.atMs)).toEqual([
      at(SEP_10, 9, 10),
      at(SEP_10, 9, 30),
      at(SEP_10, 12, 30),
      at(SEP_10, 13, 30),
      SEP_11,
      SEP_12,
    ]);
    expect(entries[1]!.day.lead?.title).toBe('Lunch with Ana');
    expect(entries[3]!.day.state).toBe('over');
  });

  it('turns over to tomorrow at midnight', () => {
    const tomorrow = event({
      id: 't1',
      title: 'Dentist',
      startMs: at(SEP_11, 10),
      endMs: at(SEP_11, 11),
    });

    const midnight = widgetTimeline([tomorrow], at(SEP_10, 21), options).find(
      (entry) => entry.atMs === SEP_11,
    );

    expect(midnight?.day).toMatchObject({ dayNumber: '11', state: 'ahead' });
    expect(midnight?.day.lead?.title).toBe('Dentist');
  });
});

describe('currentWidgetDay', () => {
  const entries = widgetTimeline([standup, lunch], at(SEP_10, 8), options);

  it('is the reading laid down for the moment it is asked at', () => {
    expect(currentWidgetDay(entries, at(SEP_10, 9, 40))?.lead?.title).toBe('Lunch with Ana');
  });

  it('keeps the last reading once the timeline has run out', () => {
    expect(currentWidgetDay(entries, SEP_12 + 5 * HOUR)?.dayNumber).toBe('12');
  });

  it('is the first reading before the timeline starts, and nothing without one', () => {
    expect(currentWidgetDay(entries, at(SEP_10, 7))?.lead?.title).toBe('Standup');
    expect(currentWidgetDay([], at(SEP_10, 7))).toBeNull();
  });
});

describe('nextWidgetChange', () => {
  // Standup 09:00–09:30, lunch 12:30 on: Android sets its one alarm for the next of these (#827).
  const entries = widgetTimeline([standup, lunch], at(SEP_10, 8), options);

  it('is the next start or end after the moment it is asked at', () => {
    expect(nextWidgetChange(entries, at(SEP_10, 8))).toBe(at(SEP_10, 9));
    expect(nextWidgetChange(entries, at(SEP_10, 9))).toBe(at(SEP_10, 9, 30));
    expect(nextWidgetChange(entries, at(SEP_10, 10))).toBe(at(SEP_10, 12, 30));
  });

  it('is the midnight once today has nothing left to start or end', () => {
    expect(nextWidgetChange(entries, at(SEP_10, 22))).toBe(SEP_11);
  });

  it('is nothing once the timeline has run out, or without one', () => {
    expect(nextWidgetChange(entries, SEP_12 + 5 * HOUR)).toBeNull();
    expect(nextWidgetChange([], at(SEP_10, 7))).toBeNull();
  });
});

describe('the widget’s link', () => {
  /** The board's query, as the router hands it over once `openedPath` has rewritten the link. */
  const params = (link: string) =>
    Object.fromEntries(new URL(openedPath(link), 'kairos://x').searchParams);

  it('opens the board on the event and the start it names', () => {
    const link = widgetEventLink('s1@123', 123);

    expect(openedPath(link).startsWith('/?')).toBe(true);
    expect(widgetLinkTarget(params(link))).toEqual({ eventId: 's1@123', startMs: 123 });
  });

  it('opens the board on today from the widget itself', () => {
    expect(openedPath(WIDGET_TODAY_LINK)).toBe('/?today=1');
  });

  it('reads the link whole or as the path the router takes off it', () => {
    expect(openedPath('/widget?event=e1&at=5')).toBe('/?event=e1&at=5');
    expect(openedPath('widget')).toBe('/?today=1');
    expect(openedPath('/widgets')).toBe('/widgets');
  });

  it('reads nothing from a link that names no event', () => {
    expect(widgetLinkTarget({})).toBeNull();
    expect(widgetLinkTarget({ event: 'x', at: 'soon' })).toBeNull();
  });
});
