import { useRef, useState } from 'react';
import { Wheel, WheelGroup, WheelSeparator } from '../components/Wheel';
import {
  dateFieldOrder,
  dayOptions,
  daysInMonth,
  hourOptions,
  minuteOptions,
  monthOptions,
  yearOptions,
} from './wheel-options';
import type { CivilDate, TimeOfDay } from './event-draft';

export interface TimeWheelProps {
  /** Names the columns to a screen reader: `Start time hour`, `Start time minute`. */
  label: string;
  value: TimeOfDay;
  onChange: (time: TimeOfDay) => void;
  locale?: string;
}

/**
 * Hour and minute, set the way a phone sets an alarm.
 *
 * Two columns rather than three, and **one reading across them**: `00`–`23` against `00`–`59`,
 * facing each other across a fixed colon, exactly as `clock.ts` writes the same time everywhere
 * else on the board. There is no day period to spin, and the hour column is not an `Intl` hour —
 * a 12-hour locale used to put `09 AM` above a bare `00`, so the two columns answered different
 * questions and the pair stopped reading as a time at all.
 *
 * The colon is the reason they read as one. It is the still point: the digits spin past it and it
 * does not move, which is what a clock looks like. Two centred columns on a 390dp phone put an
 * hour and its own minute 300dp apart with nothing between them — two readings, not one time.
 *
 * **Both columns loop**, because both are cycles and neither has an end: `00` follows `59` and
 * `00` follows `23`, so setting 23:50 from 00:10 is a nudge in the direction it is going rather
 * than a reversal and a spin the whole length of the column back. A clock face has no seam and
 * neither should the control that sets one.
 */
export function TimeWheel({ label, value, onChange, locale }: TimeWheelProps) {
  return (
    <WheelGroup>
      <Wheel
        label={`${label} hour`}
        options={hourOptions(locale)}
        value={value.hour}
        onChange={(hour) => onChange({ ...value, hour })}
        align="end"
        loop
      />
      <WheelSeparator label=":" />
      <Wheel
        label={`${label} minute`}
        options={minuteOptions(locale)}
        value={value.minute}
        onChange={(minute) => onChange({ ...value, minute })}
        align="start"
        loop
      />
    </WheelGroup>
  );
}

export interface DateWheelProps {
  /** Names the columns to a screen reader: `Day day`, `Day month`, `Day year`. */
  label: string;
  value: CivilDate;
  onChange: (date: CivilDate) => void;
  locale?: string;
}

/**
 * Day, month and year — in the order the viewer's locale writes them.
 *
 * The day column holds only the days that month has, and a month or year that shortens it
 * carries the day back with it: choosing February from the 31st gives the 28th, or the 29th in
 * a leap year. The alternative is a wheel that can be left resting on a date that does not
 * exist, which is the calendar bug this whole layer is built to make unreachable.
 */
export function DateWheel({ label, value, onChange, locale }: DateWheelProps) {
  // Anchored on the year it opened on and never moved, so the rows stay put while they are spun.
  const [years] = useState(() => yearOptions(value.year, locale));
  // The day asked for, which a short month only borrows (#782): a spun month reports every month
  // it passes, and the 31st carried back to the 28th on the way through February would still be
  // the 28th by March.
  const wanted = useRef(value.day);

  const columns = {
    day: (
      <Wheel
        key="day"
        label={`${label} day`}
        options={dayOptions(value.year, value.month, locale)}
        value={value.day}
        onChange={(day) => {
          wanted.current = day;
          onChange({ ...value, day });
        }}
      />
    ),
    month: (
      <Wheel
        key="month"
        label={`${label} month`}
        options={monthOptions(locale)}
        value={value.month}
        onChange={(month) => onChange(clampDay({ ...value, month }, wanted.current))}
      />
    ),
    year: (
      <Wheel
        key="year"
        label={`${label} year`}
        options={years}
        value={value.year}
        onChange={(year) => onChange(clampDay({ ...value, year }, wanted.current))}
      />
    ),
  };

  return <WheelGroup>{dateFieldOrder(locale).map((field) => columns[field])}</WheelGroup>;
}

/** The day asked for, or the last day of the month it landed in when that is past its end. */
function clampDay(date: CivilDate, day: number): CivilDate {
  return { ...date, day: Math.min(day, daysInMonth(date.year, date.month)) };
}
