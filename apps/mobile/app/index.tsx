import { useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { instantToZoned } from '@kairos/core';
import {
  Button,
  EventEditor,
  EventPicker,
  MonthView,
  Segmented,
  Text,
  ThemeSwitch,
  TimeGridView,
  buildMonthGrid,
  buildTimeGrid,
  draftAtSlot,
  draftFromEvent,
  spacing,
  startOfWeekKey,
  useColour,
  useMinuteTick,
} from '@kairos/ui';
import type { EventDraft, GridEvent, MonthDayCell, TimeGridColumn } from '@kairos/ui';
import { calendarColours, homeTimeZone } from '../src/fixtures/calendar';
import { useCalendarEvents } from '../src/calendar-store';

type View3 = 'day' | 'week' | 'month';

const VIEW_OPTIONS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const satisfies readonly { value: View3; label: string }[];

/**
 * The calendar screen (P2, FR-4): day, week and month over the same fixture data, set as a
 * departure board.
 *
 * The header is the board header — the range in tabular figures, the zone as a tracked label
 * beneath it, one heavy rule closing it off. A calendar that hides which zone it is drawing is a
 * calendar that lies, so the zone is never off screen. Paging moves by whole units of whatever
 * is showing. Every surface on the board is now a target: the grid opens the editor, and a date
 * in the month view opens that day.
 */
export default function CalendarScreen() {
  const colour = useColour();
  const { width } = useWindowDimensions();
  const store = useCalendarEvents();
  // The navigator header is off, so nothing else is supplying the top inset: without this the
  // board title sits under the Dynamic Island on iOS and the status bar on Android. A browser
  // capture cannot show it, which is exactly why it has to be reasoned about rather than seen.
  const insets = useSafeAreaInsets();
  const today = useMemo(() => instantToZoned(Date.now(), homeTimeZone), []);
  const todayKey = dayKey(today.year, today.month, today.day);
  // The now rail steps with the wall clock rather than with whatever else happens to re-render.
  const minute = useMinuteTick();

  // The board is what opens, not the month: the time grid with the current hour and the now rail
  // on screen is the answer to "what is happening", and it is the reason the rest exists.
  const [view, setView] = useState<View3>('week');
  // The first day on screen for the day and week views, and any day of the shown month for the
  // month view. The week view snaps it to a week start when it is entered, not on every render:
  // re-deriving it each time would pin a three-day week to one Monday and make paging a no-op.
  const [anchorKey, setAnchorKey] = useState(() => snapTo('week', todayKey));
  // The editor is open exactly when there is a draft; the picker is open exactly when a touch
  // was ambiguous. Two nullable values rather than a mode enum, because they cannot both be
  // meaningful at once and each carries the data its own sheet needs.
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [ambiguous, setAmbiguous] = useState<readonly GridEvent[]>([]);

  // Seven 44dp columns plus the hour gutter need roughly this much room; below it the week
  // shows three days rather than seven unreadable ones. The header names the span it is showing.
  const weekDayCount = width >= 600 ? 7 : 3;
  const dayCount = view === 'day' ? 1 : weekDayCount;

  const timeGrid = useMemo(
    () =>
      buildTimeGrid({
        start: anchorKey,
        dayCount,
        timeZone: homeTimeZone,
        events: store.events,
      }),
    [anchorKey, dayCount, store.events],
  );

  const monthGrid = useMemo(() => {
    const [year, month] = civilParts(anchorKey);
    return buildMonthGrid({
      year,
      month,
      timeZone: homeTimeZone,
      events: store.events,
      weekStartsOn: WEEK_STARTS_ON,
    });
  }, [anchorKey, store.events]);

  const todayColumn = timeGrid.columns.find((column) => column.key === todayKey);
  const nowMinute = todayColumn ? (minute - todayColumn.startMs) / 60_000 : undefined;

  return (
    <View style={[styles.screen, { backgroundColor: colour.background }]}>
      <View
        style={[
          styles.board,
          { borderBottomColor: colour.borderStrong, paddingTop: insets.top + spacing.sm },
        ]}
      >
        <View style={styles.titleRow}>
          <View style={styles.titleText}>
            <Text variant="title" numeric numberOfLines={1}>
              {rangeLabel(view, timeGrid.columns, anchorKey)}
            </Text>
            <Text variant="caption" tone="muted" caps numberOfLines={1}>
              {homeTimeZone}
            </Text>
          </View>
          {/* New sits with the title, not with the pager. The pager answers "where am I
              looking"; this is the one thing on the board that *makes* something, and the
              distinction is worth a row of its own. It is also the only placement that fits:
              a fifth control in the pager overflows a 390dp phone, which then widens the board
              and pushes the third day of a narrow week off screen. */}
          <Button label="New" onPress={openNewEvent} />
        </View>

        <View style={styles.controlRow}>
          <View style={styles.switcher}>
            <Segmented
              label="Calendar view"
              options={VIEW_OPTIONS}
              value={view}
              onChange={(option) => {
                setAnchorKey(snapTo(option, anchorKey));
                setView(option);
              }}
            />
          </View>
          <View style={styles.pager}>
            <Button label="Prev" variant="quiet" onPress={() => setAnchorKey(step(-1))} />
            <Button
              label="Today"
              variant="primary"
              disabled={isShowingToday(view, timeGrid.columns, anchorKey, todayKey)}
              onPress={() => setAnchorKey(snapTo(view, todayKey))}
            />
            <Button label="Next" variant="quiet" onPress={() => setAnchorKey(step(1))} />
            <ThemeSwitch />
          </View>
        </View>
      </View>

      {view === 'month' ? (
        <MonthView grid={monthGrid} todayKey={todayKey} onSelectDay={openDay} />
      ) : (
        <TimeGridView
          grid={timeGrid}
          todayKey={todayKey}
          nowMinute={nowMinute}
          onSelectSlot={openSlot}
          onSelectEvents={openEvents}
        />
      )}

      <EventEditor
        draft={draft}
        onChange={setDraft}
        onSave={saveDraft}
        onDismiss={() => setDraft(null)}
        onDelete={
          draft?.id === null || draft === null ? undefined : () => deleteDraft(draft.id as string)
        }
        timeZone={homeTimeZone}
        bottomInset={insets.bottom}
      />

      <EventPicker
        events={ambiguous}
        onSelect={(event) => {
          setAmbiguous([]);
          openEvents([event]);
        }}
        onDismiss={() => setAmbiguous([])}
        timeZone={homeTimeZone}
        bottomInset={insets.bottom}
      />
    </View>
  );

  /**
   * A date in the month view: open that day.
   *
   * The day rather than the week around it. The gesture is "what is in this day", and the week
   * view would answer a different question — it snaps the anchor to the week start, and under
   * 600dp its span is three days, so the date that was actually tapped could end up off screen.
   */
  function openDay(day: MonthDayCell) {
    setAnchorKey(day.key);
    setView('day');
  }

  /** A touch on open grid: a new event in the quarter-hour under the finger. */
  function openSlot(column: TimeGridColumn, startMinute: number) {
    setDraft(draftAtSlot(column.startMs, startMinute, calendarColours.personal));
  }

  /**
   * A touch that found events. One opens it; more than one asks, because consecutive
   * quarter-hour blocks have overlapping touch targets and guessing between them would open the
   * wrong event without ever saying so.
   */
  function openEvents(events: readonly GridEvent[]) {
    const first = events[0];
    if (first === undefined) return;
    if (events.length > 1) {
      setAmbiguous(events);
      return;
    }
    const stored = store.find(first.id);
    setDraft(draftFromEvent(first, stored?.location, stored?.notes));
  }

  /** The New button has no time under the finger, so it starts the working day it can see. */
  function openNewEvent() {
    const column = timeGrid.columns.find((it) => it.key === todayKey) ?? timeGrid.columns[0];
    if (column === undefined) return;
    setDraft(draftAtSlot(column.startMs, NEW_EVENT_MINUTE, calendarColours.personal));
  }

  function saveDraft() {
    if (draft === null) return;
    store.save(draft);
    setDraft(null);
  }

  function deleteDraft(id: string) {
    store.remove(id);
    setDraft(null);
  }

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

/**
 * Where an event created from the New button starts: 09:00 local.
 *
 * The grid's own opening anchor, so a new event lands where the board already looks rather than
 * at whatever minute the clock happens to read. FR-15's working-hours setting replaces it.
 */
const NEW_EVENT_MINUTE = 9 * 60;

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
  screen: { flex: 1 },
  board: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: 2,
    gap: spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleText: { flexShrink: 1, gap: 2 },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  switcher: { flexGrow: 1, flexBasis: 220, maxWidth: 320 },
  // `flexShrink: 1` is what makes the wrap above it work. React Native defaults a flex item to
  // `flexShrink: 0`, so without this the pager sizes to its four controls laid in a line and
  // simply overflows the board — its own `flexWrap` never engages, because nothing ever asks it
  // to be narrower. On a 320dp screen that put the appearance control off the right edge.
  pager: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, flexShrink: 1 },
});
