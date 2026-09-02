/**
 * Deterministic natural-language event entry (FR-12 v0 — "deterministic parser first; an
 * optional model-assisted fallback for unparsed input" is a later, separate layer, not this
 * one).
 *
 * Recognises, anywhere in the input: a duration ("for 45m" / "for 1h" / …), a clock time
 * ("3pm" / "15:30"), a date ("today" / "tomorrow" / a weekday name, optionally prefixed
 * "next"), and — only once those are stripped — a trailing "at <place>" as the location.
 * Everything left over, whitespace-collapsed, is the title.
 *
 * **A start instant is produced only when both a date and a time are recognised.** A bare date
 * ("lunch thursday") or a bare time ("standup 9am") alone is not enough — there's no sound
 * default (assume today? assume no start at all?) and guessing one would silently misfile an
 * event. When that happens the input is returned untouched as the title, so nothing is lost:
 * the caller sees exactly what the user typed and can retry or fill in the rest by hand.
 * Likewise a recognised-but-invalid duration ("for 0m") is left in the title rather than
 * silently dropped or applied.
 *
 * A bare weekday resolves to the closest matching day *including today itself*; "next <weekday>"
 * skips ahead a further week. This is a real, debatable product choice (does "thursday" said on
 * a Thursday mean today or next week?) made explicit here rather than left to whichever
 * behaviour the regex happened to produce.
 *
 * The location rule is intentionally narrow: "at" is only read as introducing a place when it
 * trails the (date/time/duration-stripped) input, matching the FR-12 example's own word order.
 * "look at the calendar" has no clock time or date in it, so nothing gets stripped first, and
 * "at the calendar" reads as a (wrong) location — a known v0 limitation, not a bug, and the
 * reason FR-12 calls this deterministic pass a first version to harden later (P6), not the
 * finished parser.
 *
 * No participant extraction: "coffee with Ana" stays in the title verbatim. Resolving "Ana" to
 * a real contact needs a contacts source this zero-I/O package doesn't have (NFR-8) — that's a
 * later, higher layer's job, not a guess made here.
 */
import { civilAt, localDayNumber } from './civil-date.js';
import { zonedToInstant } from './timezone.js';

export interface ParseEventTextOptions {
  /** "Now", used to resolve relative dates like "thursday" or "tomorrow". UTC instant, ms. */
  now: number;
  /** IANA zone the relative dates and clock times are resolved in. */
  timeZone: string;
}

export interface ParsedEventDraft {
  title: string;
  /** UTC instant, ms. Present only when both a date and a time were recognised. */
  startMs?: number;
  /** UTC instant, ms, exclusive. Present only when `startMs` is set and a duration was too. */
  endMs?: number;
  location?: string;
}

interface Removal {
  start: number;
  end: number;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const DURATION = /\bfor\s+(\d+)\s*(minutes?|mins?|m|hours?|hrs?|h)\b/i;
const TIME_12H = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap]m)\b/i;
const TIME_24H = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const RELATIVE_DAY = /\btoday\b|\btomorrow\b/i;
const WEEKDAY = new RegExp(`\\b(next\\s+)?(${WEEKDAYS.join('|')})\\b`, 'i');
const TRAILING_LOCATION = /\bat\s+(.+)$/i;

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function matchRange(match: RegExpExecArray): Removal {
  return { start: match.index, end: match.index + match[0].length };
}

/** Parse free text into an event draft. Never throws — an unparsed input just becomes the title. */
export function parseEventText(text: string, options: ParseEventTextOptions): ParsedEventDraft {
  let durationMinutes: number | undefined;
  let durationRemoval: Removal | undefined;
  const durationMatch = DURATION.exec(text);
  if (durationMatch) {
    const value = Number(durationMatch[1]);
    if (value > 0) {
      const unit = durationMatch[2]!.toLowerCase();
      durationMinutes = unit.startsWith('h') ? value * 60 : value;
      durationRemoval = matchRange(durationMatch);
    }
  }

  let hour: number | undefined;
  let minute = 0;
  let timeRemoval: Removal | undefined;
  const time12 = TIME_12H.exec(text);
  if (time12) {
    let h = Number(time12[1]);
    const meridiem = time12[3]!.toLowerCase();
    if (meridiem === 'pm' && h !== 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    hour = h;
    minute = time12[2] ? Number(time12[2]) : 0;
    timeRemoval = matchRange(time12);
  } else {
    const time24 = TIME_24H.exec(text);
    if (time24) {
      hour = Number(time24[1]);
      minute = Number(time24[2]);
      timeRemoval = matchRange(time24);
    }
  }

  let targetDayNumber: number | undefined;
  let dateRemoval: Removal | undefined;
  const relativeMatch = RELATIVE_DAY.exec(text);
  if (relativeMatch) {
    const todayDayNumber = localDayNumber(options.now, options.timeZone);
    targetDayNumber = todayDayNumber + (relativeMatch[0].toLowerCase() === 'tomorrow' ? 1 : 0);
    dateRemoval = matchRange(relativeMatch);
  } else {
    const weekdayMatch = WEEKDAY.exec(text);
    if (weekdayMatch) {
      const isNext = Boolean(weekdayMatch[1]);
      const targetWeekday = WEEKDAYS.indexOf(weekdayMatch[2]!.toLowerCase());
      const todayDayNumber = localDayNumber(options.now, options.timeZone);
      const todayWeekday = civilAt(todayDayNumber).weekday;
      let offset = (targetWeekday - todayWeekday + 7) % 7;
      if (isNext) offset += 7;
      targetDayNumber = todayDayNumber + offset;
      dateRemoval = matchRange(weekdayMatch);
    }
  }

  const removals: Removal[] = [];
  let startMs: number | undefined;
  let endMs: number | undefined;

  if (targetDayNumber !== undefined && hour !== undefined) {
    const civil = civilAt(targetDayNumber);
    startMs = zonedToInstant(
      { year: civil.year, month: civil.month, day: civil.day, hour, minute, second: 0 },
      options.timeZone,
    );
    removals.push(dateRemoval!, timeRemoval!);
    if (durationMinutes !== undefined) {
      endMs = startMs + durationMinutes * 60_000;
      removals.push(durationRemoval!);
    }
  }

  removals.sort((a, b) => b.start - a.start);
  let remaining = text;
  for (const removal of removals) {
    remaining = remaining.slice(0, removal.start) + remaining.slice(removal.end);
  }

  let location: string | undefined;
  remaining = squash(remaining);
  const locationMatch = TRAILING_LOCATION.exec(remaining);
  if (locationMatch) {
    location = locationMatch[1]!.trim();
    remaining = remaining.slice(0, locationMatch.index);
  }

  const draft: ParsedEventDraft = { title: squash(remaining) };
  if (startMs !== undefined) draft.startMs = startMs;
  if (endMs !== undefined) draft.endMs = endMs;
  if (location !== undefined) draft.location = location;
  return draft;
}
