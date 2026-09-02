import { Wheel, WheelGroup } from '../components/Wheel';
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
 * Two columns rather than three: the hour column is read in the viewer's own clock, so a
 * 12-hour locale sees `09 AM` on the hour wheel and has no separate day period to spin.
 *
 * They **face each other** rather than each centring in half the sheet. Two centred columns on a
 * 390dp phone put the hour and its own minute 300dp apart, which is two readings, not one time.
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
      />
      <Wheel
        label={`${label} minute`}
        options={minuteOptions(locale)}
        value={value.minute}
        onChange={(minute) => onChange({ ...value, minute })}
        align="start"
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
  const columns = {
    day: (
      <Wheel
        key="day"
        label={`${label} day`}
        options={dayOptions(value.year, value.month, locale)}
        value={value.day}
        onChange={(day) => onChange({ ...value, day })}
      />
    ),
    month: (
      <Wheel
        key="month"
        label={`${label} month`}
        options={monthOptions(locale)}
        value={value.month}
        onChange={(month) => onChange(clampDay({ ...value, month }))}
      />
    ),
    year: (
      <Wheel
        key="year"
        label={`${label} year`}
        options={yearOptions(value.year, locale)}
        value={value.year}
        onChange={(year) => onChange(clampDay({ ...value, year }))}
      />
    ),
  };

  return <WheelGroup>{dateFieldOrder(locale).map((field) => columns[field])}</WheelGroup>;
}

/** The last day of the month it landed in, when the day it came from is past the end of it. */
function clampDay(date: CivilDate): CivilDate {
  return { ...date, day: Math.min(date.day, daysInMonth(date.year, date.month)) };
}
