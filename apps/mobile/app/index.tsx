import { useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { instantToZoned } from '@kairos/core';
import {
  Button,
  MonthView,
  Text,
  TimeGridView,
  buildMonthGrid,
  buildTimeGrid,
  colour,
  spacing,
  startOfWeekKey,
} from '@kairos/ui';
import { fixtureEvents, homeTimeZone } from '../src/fixtures/calendar';

type View3 = 'day' | 'week' | 'month';

/**
 * The calendar screen (P2, FR-4): day, week and month over the same fixture data.
 *
 * Paging is by whole units of whatever is on screen, and the zone is always on the header —
 * a calendar that hides which zone it is drawing is a calendar that lies. The data layer and
 * the event editor arrive later in P2; nothing here is tappable yet.
 */
export default function CalendarScreen() {
  const { width } = useWindowDimensions();
  const today = useMemo(() => instantToZoned(Date.now(), homeTimeZone), []);
  const todayKey = dayKey(today.year, today.month, today.day);

  const [view, setView] = useState<View3>('month');
  // The first day on screen for the day and week views, and any day of the shown month for the
  // month view. The week view snaps it to a week start when it is entered, not on every render:
  // re-deriving it each time would pin a three-day week to one Monday and make paging a no-op.
  const [anchorKey, setAnchorKey] = useState(todayKey);

  // Seven 44dp columns plus the hour gutter need roughly this much room; below it the week
  // shows three days rather than seven unreadable ones. The header says which days those are.
  const weekDayCount = width >= 600 ? 7 : 3;
  const dayCount = view === 'day' ? 1 : weekDayCount;

  const timeGrid = useMemo(
    () =>
      buildTimeGrid({
        start: anchorKey,
        dayCount,
        timeZone: homeTimeZone,
        events: fixtureEvents,
      }),
    [anchorKey, dayCount],
  );

  const monthGrid = useMemo(() => {
    const [year, month] = civilParts(anchorKey);
    return buildMonthGrid({
      year,
      month,
      timeZone: homeTimeZone,
      events: fixtureEvents,
      weekStartsOn: WEEK_STARTS_ON,
    });
  }, [anchorKey]);

  // Read once per render rather than ticked: the line is right when the screen is drawn, and a
  // per-minute re-render is a battery decision this unit of work has not made (NFR-1).
  const todayColumn = timeGrid.columns.find((column) => column.key === todayKey);
  const nowMinute = todayColumn ? (Date.now() - todayColumn.startMs) / 60_000 : undefined;

  return (
    <View style={styles.screen}>
      <View style={styles.titleRow}>
        <View style={styles.titleText}>
          <Text variant="title">{rangeLabel(view, timeGrid.columns, anchorKey)}</Text>
          <Text variant="caption" tone="muted">
            {homeTimeZone}
          </Text>
        </View>
        <Button
          label="Today"
          variant="quiet"
          disabled={isShowingToday(view, timeGrid.columns, anchorKey, todayKey)}
          onPress={() => setAnchorKey(snapTo(view, todayKey))}
        />
      </View>

      <View style={styles.controlRow}>
        <View style={styles.switcher} accessibilityRole="tablist">
          {(['day', 'week', 'month'] as const).map((option) => (
            <Button
              key={option}
              label={VIEW_LABELS[option]}
              variant={view === option ? 'primary' : 'quiet'}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === option }}
              onPress={() => {
                setAnchorKey(snapTo(option, anchorKey));
                setView(option);
              }}
            />
          ))}
        </View>
        <View style={styles.pager}>
          <Button label="Prev" variant="quiet" onPress={() => setAnchorKey(step(-1))} />
          <Button label="Next" variant="quiet" onPress={() => setAnchorKey(step(1))} />
        </View>
      </View>

      {view === 'month' ? (
        <MonthView grid={monthGrid} todayKey={todayKey} />
      ) : (
        <TimeGridView grid={timeGrid} todayKey={todayKey} nowMinute={nowMinute} />
      )}
    </View>
  );

  /** Page by whole units of whatever is on screen: a day, the days the week shows, a month. */
  function step(direction: -1 | 1): string {
    if (view === 'month') return addMonths(anchorKey, direction);
    return addDays(anchorKey, direction * dayCount);
  }
}

/** Entering the week view lands on a week start; the other two views take the day as given. */
function snapTo(view: View3, key: string): string {
  return view === 'week' ? startOfWeekKey(key, WEEK_STARTS_ON) : key;
}

/** 0 = Sunday, 1 = Monday, matching `buildMonthGrid`. FR-15 makes it a setting. */
const WEEK_STARTS_ON = 1;

const VIEW_LABELS: Record<View3, string> = { day: 'Day', week: 'Week', month: 'Month' };

function civilParts(key: string): [number, number, number] {
  return key.split('-').map(Number) as [number, number, number];
}

function dayKey(year: number, month: number, day: number): string {
  return (
    String(year).padStart(4, '0') +
    '-' +
    String(month).padStart(2, '0') +
    '-' +
    String(day).padStart(2, '0')
  );
}

/** Civil-date arithmetic: no zone is involved, so UTC is just a convenient calendar. */
function addDays(key: string, days: number): string {
  const [year, month, day] = civilParts(key);
  const moved = new Date(Date.UTC(year, month - 1, day) + days * 86_400_000);
  return dayKey(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/** Clamped to the target month's length, so 31 January plus a month is 28 February. */
function addMonths(key: string, months: number): string {
  const [year, month, day] = civilParts(key);
  const zeroBased = month - 1 + months;
  const targetYear = year + Math.floor(zeroBased / 12);
  const targetMonth = ((zeroBased % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return dayKey(targetYear, targetMonth + 1, Math.min(day, lastDay));
}

function isShowingToday(
  view: View3,
  columns: readonly { key: string }[],
  anchorKey: string,
  todayKey: string,
): boolean {
  if (view === 'month') return anchorKey.slice(0, 7) === todayKey.slice(0, 7);
  return columns.some((column) => column.key === todayKey);
}

/**
 * What the header says the user is looking at. The week view names its own span rather than
 * saying "week", because on a narrow screen that span is three days and claiming otherwise
 * would be the lie the zone caption exists to avoid.
 */
function rangeLabel(view: View3, columns: readonly { key: string }[], anchorKey: string): string {
  if (view === 'month') return format(anchorKey, { month: 'long', year: 'numeric' });
  const first = columns[0]?.key ?? anchorKey;
  const last = columns[columns.length - 1]?.key ?? first;
  if (first === last) return format(first, { weekday: 'long', day: 'numeric', month: 'long' });

  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  return (
    format(first, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' }) +
    ' – ' +
    format(last, { day: 'numeric', month: 'short', year: 'numeric' })
  );
}

/** Civil fields formatted in UTC, so the label cannot drift by a day. */
function format(key: string, options: Intl.DateTimeFormatOptions): string {
  const [year, month, day] = civilParts(key);
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colour.background, padding: spacing.sm },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleText: { flexShrink: 1 },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  switcher: { flexDirection: 'row', gap: spacing.xs },
  pager: { flexDirection: 'row', gap: spacing.xs },
});
