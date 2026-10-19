/**
 * Deterministic natural-language event entry (FR-12). The optional model-assisted fallback FR-12
 * also names is a separate, later layer, not this one.
 *
 * Reads, anywhere in the sentence: one day ("today", "tomorrow", "the day after tomorrow",
 * "in 3 days", a weekday with "this"/"next", "March 5", "5th of March", "the 15th",
 * `2026-03-12`, and `3/2` when the locale says which number is the month), one start time
 * ("3pm", "9:30 a.m.", "noon", "15:30") or one range ("3-4pm", "from 10am to noon",
 * "between 2 and 3pm"), and one length ("for 45m", "for an hour and a half"). Once those are
 * taken out, a trailing "at <place>" is the location and what is left is the title.
 *
 * **The rule everything else follows: a wrong time is worse than no time.** A sentence that
 * can't be read without a guess comes back as exactly `{ title: text }`, so nothing is lost and
 * the person sees nothing was understood. That covers a day without a time or a time without a
 * day, two days or two times ("tomorrow 3pm monday 9am"), a range and a length that disagree,
 * a time said as a limit ("until 5pm"), a past or repeating day ("last monday",
 * "every monday"), "midnight" as a start (which end of the day?), a date that doesn't exist
 * ("feb 30"), and a wall-clock time a DST change skips or repeats. A bare hour ("at 3") is never
 * a time, and on a 12-hour clock neither is "9:30" without am/pm. A length that can't be used
 * ("for 0m", "for 3 days") is left in the title rather than dropped.
 *
 * Days resolve in the device's zone. A bare weekday, or "this" one, is the next such day
 * including today. **"next friday" is Friday of next week**, where the week starts on the
 * locale's first day (`weekStartsOn`, NFR-7) — said on a Monday it's 11 days away, not 4. A month
 * and day without a year is the next one including today; "the 15th" likewise, skipping months
 * without that day. A length is elapsed time (a 4-hour shift across a DST change ends 4 hours
 * later); a range's end is the wall-clock time said.
 *
 * "at" before a time or "on" before a day is part of it. Any other "at" is read as the place once
 * the rest is out, so "look at the calendar friday 3pm" gets the place "the calendar" — that
 * sentence is genuinely ambiguous, and it's the one left to the person to correct.
 *
 * No participant extraction: "coffee with Ana" stays in the title. Resolving "Ana" to a contact
 * needs a source this zero-I/O package doesn't have (NFR-8).
 */
import { civilAt, civilDayNumber, localDayNumber } from './civil-date.js';
import { AmbiguousLocalTimeError, NonExistentLocalTimeError, zonedToInstant } from './timezone.js';

export interface ParseEventTextOptions {
  /** "Now", used to resolve relative dates like "thursday" or "tomorrow". UTC instant, ms. */
  now: number;
  /** IANA zone the relative dates and clock times are resolved in. */
  timeZone: string;
  /** The locale's first day of the week, 0 = Sunday … 6 = Saturday (NFR-7). Defaults to Monday. */
  weekStartsOn?: number;
  /**
   * The device's clock (NFR-7). On a 12-hour clock "9:30" without am/pm is either half of the
   * day and isn't read; on a 24-hour one it's 09:30. Defaults to 12, the one that never guesses.
   */
  hourCycle?: 12 | 24;
  /** How the locale writes a numeric date. Without it, "3/2" is never read as a date. */
  dateOrder?: 'dmy' | 'mdy';
}

export interface ParsedEventDraft {
  title: string;
  /** UTC instant, ms. Present only when both a date and a time were recognised. */
  startMs?: number;
  /** UTC instant, ms, exclusive. Present only when `startMs` is set and a length or range was too. */
  endMs?: number;
  location?: string;
}

/** Thrown while reading when the sentence can't be read without a guess. Never escapes. */
class Unread extends Error {}

function unread(): never {
  throw new Unread();
}

type Period = 'morning' | 'afternoon' | 'evening' | 'night';

interface Day {
  dayNumber: number;
  /** "tomorrow morning": the start has to fall in it. */
  period?: Period;
}

interface Clock {
  hour: number;
  minute: number;
  meridiem?: 'a' | 'p';
  word?: 'noon' | 'midnight';
  /** Written with minutes ("9:30"), so it's a clock reading rather than a bare number. */
  colon: boolean;
  /** Written with a leading zero ("09:30"), which only a 24-hour clock does. */
  padded: boolean;
}

const MINUTES_PER_DAY = 1440;
const NOON = 720;

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH_KEYS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];
const MONTH =
  'january|february|march|april|may|june|july|august|september|october|november|december|' +
  'jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
const WEEKDAY_NAME =
  'sunday|monday|tuesday|wednesday|thursday|friday|saturday|' +
  'sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat';
const PERIOD = 'morning|afternoon|evening|night';

const MERIDIEM = String.raw`([ap])\.?m\.?`;
const CLOCK = String.raw`(?:(?:12\s+)?noon|midnight|\d{1,2}(?::[0-5]\d)?(?:\s*[ap]\.?m\.?)?)`;
const CLOCK_TOKEN = new RegExp(
  String.raw`^(?:(?:12\s+)?(noon)|(midnight)|(\d{1,2})(?::([0-5]\d))?(?:\s*${MERIDIEM})?)$`,
  'i',
);

const ISO_DATE = /(?<![\w-])(\d{4})-(\d{2})-(\d{2})(?![\w-])/g;
const RANGE = new RegExp(
  String.raw`(?<![\w:./])(?:(from|between)\s+)?(${CLOCK})\s*(-|–|—|to|until|till|and)\s*(${CLOCK})(?![\w:])`,
  'gi',
);
const TIME = new RegExp(
  String.raw`(?<![\w:./])(?:(?:12\s+)?noon|midnight|\d{1,2}(?::[0-5]\d)?\s*${MERIDIEM}|\d{1,2}:[0-5]\d)(?![\w:])`,
  'gi',
);
const DURATION = new RegExp(
  String.raw`(?<!\w)for\s+(?:(?:an?|one)\s+hour(\s+and\s+a\s+half)?|(half)\s+an?\s+hour|` +
    String.raw`(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)(?:\s*(?:and\s+)?(\d+)\s*(?:minutes?|mins?|m)?)?|` +
    String.raw`(\d+)\s*(?:minutes?|mins?|m))(?!\w)`,
  'gi',
);
const MONTH_DAY = new RegExp(
  String.raw`(?<!\w)(${MONTH})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?(?!\w)`,
  'gi',
);
const DAY_MONTH = new RegExp(
  String.raw`(?<!\w)(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(${MONTH})\.?(?:,?\s+(20\d\d))?(?!\w)`,
  'gi',
);
const NUMERIC_DATE = /(?<![\w/.:-])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\w/])/g;
const ORDINAL_DAY = /(?<!\w)the\s+(\d{1,2})(?:st|nd|rd|th)(?!\w)/gi;
const RELATIVE_DAY = new RegExp(
  String.raw`(?<!\w)(?:(?:the\s+)?(day\s+after\s+tomorrow)|(today|tomorrow|tonight)(?!['’]))` +
    String.raw`(?:\s+(${PERIOD}))?(?![\w'’])`,
  'gi',
);
const THIS_PERIOD = /(?<!\w)this\s+(morning|afternoon|evening)(?!\w)/gi;
const IN_DAYS = /(?<!\w)in\s+(\d+|an?|one)\s+(days?|weeks?)(?!\w)/gi;
const WEEKDAY = new RegExp(
  String.raw`(?<!\w)(?:(this|next|last|every|each)\s+)?(${WEEKDAY_NAME})\.?(\s+next\s+week)?` +
    String.raw`(?:\s+(${PERIOD}))?(?!\w)`,
  'gi',
);

/** Words that belong to what follows them: "at 3pm", "@ 3pm", "on friday". */
const AT = /(?<![\w@])(?:at|@)\s*$/i;
const ON = /(?<!\w)on\s*$/i;
/** A time said as a limit, not a start: "until 5pm", "before noon". */
const LIMIT = /(?<!\w)(?:until|till|before|after)\s*$/i;
const PLACE = /(?<![\w@])(?:at|@)\s+(\S.*)$/i;

/** The sentence, with what has been read blanked out so no later pattern reads it again. */
class Sentence {
  rest: string;

  constructor(text: string) {
    this.rest = text;
  }

  matches(pattern: RegExp): RegExpExecArray[] {
    return [...this.rest.matchAll(pattern)];
  }

  /** Mark a match read, with the connecting word just before it if there is one. */
  take(match: RegExpExecArray, connective?: RegExp): void {
    const end = match.index + match[0].length;
    const before = connective?.exec(this.rest.slice(0, match.index));
    const start = before ? before.index : match.index;
    this.rest = this.rest.slice(0, start) + ' '.repeat(end - start) + this.rest.slice(end);
  }

  precededBy(match: RegExpExecArray, pattern: RegExp): boolean {
    return pattern.test(this.rest.slice(0, match.index));
  }
}

/** Parse free text into an event draft. A sentence it can't read just becomes the title. */
export function parseEventText(text: string, options: ParseEventTextOptions): ParsedEventDraft {
  try {
    return read(text, options);
  } catch (error) {
    if (
      error instanceof Unread ||
      error instanceof NonExistentLocalTimeError ||
      error instanceof AmbiguousLocalTimeError
    ) {
      return { title: text };
    }
    throw error;
  }
}

function read(text: string, options: ParseEventTextOptions): ParsedEventDraft {
  const { timeZone, weekStartsOn = 1, hourCycle = 12, dateOrder } = options;
  const today = localDayNumber(options.now, timeZone);
  const sentence = new Sentence(text);
  const days: Day[] = [];
  const times: Array<{ start: number; end?: number }> = [];
  const lengths: number[] = [];

  // ISO dates first: their dashes would otherwise read as a range.
  for (const m of sentence.matches(ISO_DATE)) {
    days.push({ dayNumber: dayOf(Number(m[1]), Number(m[2]), Number(m[3])) ?? unread() });
    sentence.take(m, ON);
  }

  for (const m of sentence.matches(RANGE)) {
    if (m[3]!.toLowerCase() === 'and' && m[1]?.toLowerCase() !== 'between') continue;
    const range = readRange(readClock(m[2]!), readClock(m[4]!), hourCycle);
    if (!range) continue;
    times.push(range);
    sentence.take(m, AT);
  }

  for (const m of sentence.matches(TIME)) {
    if (sentence.precededBy(m, LIMIT)) unread();
    times.push({ start: startOf(readClock(m[0]), hourCycle) });
    sentence.take(m, AT);
  }

  for (const m of sentence.matches(DURATION)) {
    const minutes = readDuration(m);
    if (minutes === undefined) continue;
    lengths.push(minutes);
    sentence.take(m);
  }

  for (const m of sentence.matches(MONTH_DAY)) {
    days.push({ dayNumber: monthDay(monthOf(m[1]!), Number(m[2]), m[3], today) });
    sentence.take(m, ON);
  }

  for (const m of sentence.matches(DAY_MONTH)) {
    days.push({ dayNumber: monthDay(monthOf(m[2]!), Number(m[1]), m[3], today) });
    sentence.take(m, ON);
  }

  if (dateOrder) {
    for (const m of sentence.matches(NUMERIC_DATE)) {
      const [first, second] = [Number(m[1]), Number(m[2])];
      const [day, month] = dateOrder === 'dmy' ? [first, second] : [second, first];
      const year = m[3] && (m[3].length === 2 ? `20${m[3]}` : m[3]);
      days.push({ dayNumber: monthDay(month, day, year, today) });
      sentence.take(m, ON);
    }
  }

  for (const m of sentence.matches(ORDINAL_DAY)) {
    days.push({ dayNumber: dayOfMonth(Number(m[1]), today) });
    sentence.take(m, ON);
  }

  for (const m of sentence.matches(RELATIVE_DAY)) {
    const word = (m[1] ?? m[2]!).toLowerCase();
    const offset = word === 'today' || word === 'tonight' ? 0 : word === 'tomorrow' ? 1 : 2;
    const period =
      (m[3]?.toLowerCase() as Period | undefined) ?? (word === 'tonight' ? 'night' : undefined);
    days.push({ dayNumber: today + offset, period });
    sentence.take(m, ON);
  }

  for (const m of sentence.matches(THIS_PERIOD)) {
    days.push({ dayNumber: today, period: m[1]!.toLowerCase() as Period });
    sentence.take(m);
  }

  for (const m of sentence.matches(IN_DAYS)) {
    const count = /^\d+$/.test(m[1]!) ? Number(m[1]) : 1;
    days.push({ dayNumber: today + count * (m[2]!.toLowerCase().startsWith('week') ? 7 : 1) });
    sentence.take(m);
  }

  for (const m of sentence.matches(WEEKDAY)) {
    const qualifier = m[1]?.toLowerCase();
    if (qualifier === 'last' || qualifier === 'every' || qualifier === 'each') unread();
    const weekday = WEEKDAY_KEYS.indexOf(m[2]!.slice(0, 3).toLowerCase());
    const next = qualifier === 'next' || m[3] !== undefined;
    days.push({
      dayNumber: next ? inNextWeek(weekday, today, weekStartsOn) : upcoming(weekday, today),
      period: m[4]?.toLowerCase() as Period | undefined,
    });
    sentence.take(m, ON);
  }

  if (days.length !== 1 || times.length !== 1 || lengths.length > 1) unread();
  const [{ dayNumber, period }] = days as [Day];
  const [{ start, end }] = times as [{ start: number; end?: number }];
  if (end !== undefined && lengths.length > 0) unread();
  if (period && !inPeriod(start, period)) unread();

  const startMs = wallClock(dayNumber, start, timeZone);
  let endMs: number | undefined;
  if (end !== undefined) endMs = wallClock(dayNumber, end, timeZone);
  if (lengths.length > 0) endMs = startMs + lengths[0]! * 60_000;

  let rest = sentence.rest.replace(/\s+/g, ' ').replace(/,(?:\s*,)+/g, ',');
  let location: string | undefined;
  const place = PLACE.exec(rest);
  if (place) {
    location = trimPunctuation(place[1]!);
    rest = rest.slice(0, place.index);
  }

  const draft: ParsedEventDraft = { title: trimPunctuation(rest), startMs };
  if (endMs !== undefined) draft.endMs = endMs;
  if (location !== undefined) draft.location = location;
  return draft;
}

function trimPunctuation(text: string): string {
  return text.replace(/^[\s,]+|[\s,]+$/g, '');
}

function readClock(token: string): Clock {
  const m = CLOCK_TOKEN.exec(token.trim())!;
  if (m[1]) return { hour: 12, minute: 0, word: 'noon', colon: false, padded: false };
  if (m[2]) return { hour: 0, minute: 0, word: 'midnight', colon: false, padded: false };
  return {
    hour: Number(m[3]),
    minute: m[4] ? Number(m[4]) : 0,
    meridiem: m[5]?.toLowerCase() as 'a' | 'p' | undefined,
    colon: m[4] !== undefined,
    padded: m[3]!.length === 2 && m[3]!.startsWith('0'),
  };
}

/** Minutes into the day for an hour on a 12-hour clock. */
function twelveHour(clock: Clock, meridiem: 'a' | 'p'): number {
  if (clock.word === 'noon') return NOON;
  if (clock.hour < 1 || clock.hour > 12) unread();
  return ((clock.hour % 12) + (meridiem === 'p' ? 12 : 0)) * 60 + clock.minute;
}

function twentyFourHour(clock: Clock): number {
  if (clock.hour > 23) unread();
  return clock.hour * 60 + clock.minute;
}

/** "17:00", "0:15", "09:30" can only be a 24-hour clock; "9:30" could be either. */
function plainly24Hour(clock: Clock): boolean {
  return clock.colon && (clock.hour === 0 || clock.hour > 12 || clock.padded);
}

const flip = (meridiem: 'a' | 'p'): 'a' | 'p' => (meridiem === 'a' ? 'p' : 'a');

/** When a single time starts, in minutes into its day. */
function startOf(clock: Clock, hourCycle: 12 | 24): number {
  if (clock.word === 'midnight') unread();
  if (clock.word === 'noon') return NOON;
  if (clock.meridiem) return twelveHour(clock, clock.meridiem);
  if (hourCycle === 12 && !plainly24Hour(clock)) unread();
  return twentyFourHour(clock);
}

/**
 * A range's start and end in minutes into the start's day; the end may run past midnight.
 * Undefined when the two ends are bare numbers ("3-4"), which aren't times at all.
 */
function readRange(
  from: Clock,
  to: Clock,
  hourCycle: 12 | 24,
): { start: number; end: number } | undefined {
  const bare = (clock: Clock) => !clock.word && !clock.meridiem && !clock.colon;
  if (bare(from) && bare(to)) return undefined;
  if (from.word === 'midnight') unread();

  let start: number;
  let end: number;
  if (to.word === 'midnight') {
    // "10pm-midnight" ends the day; "10-midnight" could be either half of it.
    if (bare(from)) unread();
    start = startOf(from, hourCycle);
    end = MINUTES_PER_DAY;
  } else if (from.meridiem || from.word || to.meridiem || to.word) {
    // An unmarked end takes the other's half of the day, unless that puts the start after the
    // end: "3-4pm" is 3pm, "11-1pm" is 11am, "9am-5" is 5pm.
    const fromHalf = from.word ? 'p' : from.meridiem;
    const toHalf = to.word ? 'p' : to.meridiem;
    if (fromHalf && toHalf) {
      start = twelveHour(from, fromHalf);
      end = twelveHour(to, toHalf);
    } else if (toHalf) {
      end = twelveHour(to, toHalf);
      start = twelveHour(from, toHalf);
      if (start >= end) start = twelveHour(from, flip(toHalf));
    } else {
      start = twelveHour(from, fromHalf!);
      end = twelveHour(to, fromHalf!);
      if (end <= start) end = twelveHour(to, flip(fromHalf!));
    }
  } else {
    if (hourCycle === 12 && !plainly24Hour(from) && !plainly24Hour(to)) unread();
    start = twentyFourHour(from);
    end = twentyFourHour(to);
  }

  if (end <= start) {
    // Only an evening into the small hours runs past midnight; "4pm-3pm" is a slip, not 23 hours.
    if (start < NOON || end >= NOON) unread();
    end += MINUTES_PER_DAY;
  }
  return { start, end };
}

/** Minutes, or undefined for a length that can't be used ("for 0m", "for 1.33 hours"). */
function readDuration(m: RegExpExecArray): number | undefined {
  let minutes: number;
  if (m[3] !== undefined) minutes = Number(m[3]) * 60 + (m[4] ? Number(m[4]) : 0);
  else if (m[5] !== undefined) minutes = Number(m[5]);
  else if (m[2] !== undefined) minutes = 30;
  else minutes = m[1] ? 90 : 60;
  return Number.isInteger(minutes) && minutes > 0 ? minutes : undefined;
}

function inPeriod(start: number, period: Period): boolean {
  const hour = Math.floor(start / 60);
  if (period === 'morning') return hour < 12;
  if (period === 'afternoon') return hour >= 12 && hour < 18;
  return hour >= 17;
}

function monthOf(name: string): number {
  return MONTH_KEYS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

/** The day number of a civil date, or undefined when it doesn't exist ("feb 30"). */
function dayOf(year: number, month: number, day: number): number | undefined {
  if (month < 1 || month > 12 || day < 1) return undefined;
  const dayNumber = civilDayNumber(year, month, day);
  const civil = civilAt(dayNumber);
  return civil.month === month && civil.day === day ? dayNumber : undefined;
}

/** A month and day: in the year given, or else the next one including today. */
function monthDay(month: number, day: number, year: string | undefined, today: number): number {
  if (year !== undefined) return dayOf(Number(year), month, day) ?? unread();
  const thisYear = civilAt(today).year;
  for (const candidate of [thisYear, thisYear + 1]) {
    const dayNumber = dayOf(candidate, month, day);
    if (dayNumber !== undefined && dayNumber >= today) return dayNumber;
  }
  return unread();
}

/** "the 15th": the next 15th including today, skipping months that haven't one. */
function dayOfMonth(day: number, today: number): number {
  const { year, month } = civilAt(today);
  for (let ahead = 0; ahead < 12; ahead += 1) {
    const index = month - 1 + ahead;
    const dayNumber = dayOf(year + Math.floor(index / 12), (index % 12) + 1, day);
    if (dayNumber !== undefined && dayNumber >= today) return dayNumber;
  }
  return unread();
}

/** The next such weekday, today included. */
function upcoming(weekday: number, today: number): number {
  return today + ((weekday - civilAt(today).weekday + 7) % 7);
}

/** That weekday in the week after this one, the week starting on `weekStartsOn`. */
function inNextWeek(weekday: number, today: number, weekStartsOn: number): number {
  const startOfWeek = today - ((civilAt(today).weekday - weekStartsOn + 7) % 7);
  return startOfWeek + 7 + ((weekday - weekStartsOn + 7) % 7);
}

/** The instant a wall-clock time is, refusing one a DST change skips or repeats. */
function wallClock(dayNumber: number, minutes: number, timeZone: string): number {
  const civil = civilAt(dayNumber + Math.floor(minutes / MINUTES_PER_DAY));
  const ofDay = minutes % MINUTES_PER_DAY;
  return zonedToInstant(
    {
      year: civil.year,
      month: civil.month,
      day: civil.day,
      hour: Math.floor(ofDay / 60),
      minute: ofDay % 60,
      second: 0,
    },
    timeZone,
    { disambiguation: 'reject' },
  );
}
