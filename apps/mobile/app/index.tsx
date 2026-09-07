import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { instantToZoned } from '@kairos/core';
import {
  Button,
  EventEditor,
  EventPicker,
  MonthView,
  Segmented,
  Text,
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
import { useCalendarStore } from '../src/calendar-store';

type View3 = 'day' | 'week' | 'month';

const VIEW_OPTIONS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const satisfies readonly { value: View3; label: string }[];

/**
 * The calendar screen (P2, FR-4): day, week and month over the same fixture data, set as a
 * a standing structure.
 *
 * The header is the board header — the range in tabular figures, the zone as a tracked label
 * beneath it, one heavy rule closing it off. A calendar that hides which zone it is drawing is a
 * calendar that lies, so the zone is never off screen. Paging moves by whole units of whatever
 * is showing. Every surface on the board is now a target: the grid opens the editor, and a date
 * in the month view opens that day.
 */
export default function CalendarScreen() {
  const colour = useColour();
  const store = useCalendarStore();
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
  // re-deriving it each time would pin the week to one Monday and make paging a no-op.
  const [anchorKey, setAnchorKey] = useState(() => snapTo('week', todayKey));
  // The editor is open exactly when there is a draft; the picker is open exactly when a touch
  // was ambiguous. Two nullable values rather than a mode enum, because they cannot both be
  // meaningful at once and each carries the data its own sheet needs.
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [ambiguous, setAmbiguous] = useState<readonly GridEvent[]>([]);

  // A week is seven days on every screen. The earlier build dropped to three below 600dp to keep
  // columns wide, and the cost was that the one view whose job is "where does this week have
  // room" could not show a week — a person looking for Saturday had to page to find it. Narrow
  // columns are the honest trade: the day view is one tap away for anything that needs reading.
  const dayCount = view === 'day' ? 1 : DAYS_IN_WEEK;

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

  // Nothing is drawn until the device's copy of the calendar is in. This is the gate the store
  // documents, not a loading state: an empty board followed by events appearing would be a
  // designed moment and this is not one — it is the bench, for the frame it takes to read.
  if (!store.ready) {
    return <View style={[styles.screen, { backgroundColor: colour.background }]} />;
  }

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
          {/* Search and New sit with the title, not with the pager. The pager answers "where am
              I looking"; these two leave that question — one makes an event, the other goes
              looking for one — and the distinction is worth a row of its own. It is also the row
              that had the room: the control row is Segmented plus three pager members and a
              fifth does not fit at 390dp, which is the measurement that put New here in the
              first place.

              Search is the word and not a glyph. Kairos has no icon set, and a destination is
              never carried by a drawn mark — the pager's two chevrons are direction rather than
              destination, and they are the exception that fixes the rule. */}
          <View style={styles.titleActions}>
            <Button label="Search" variant="quiet" onPress={() => router.push('/search')} />
            <Button label="New" onPress={openNewEvent} />
          </View>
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
            <Button
              label={pagerLabel(view, -1)}
              icon="previous"
              variant="quiet"
              onPress={() => setAnchorKey(step(-1))}
            />
            <Button
              label="Today"
              variant="primary"
              disabled={isShowingToday(view, timeGrid.columns, anchorKey, todayKey)}
              onPress={() => setAnchorKey(snapTo(view, todayKey))}
            />
            <Button
              label={pagerLabel(view, 1)}
              icon="next"
              variant="quiet"
              onPress={() => setAnchorKey(step(1))}
            />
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
   * view would answer a different question — it snaps the anchor to the week start and draws the
   * tapped date as one of seven narrow columns, which is not what a person who tapped a date
   * asked to see.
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

/**
 * What the two arrows are called.
 *
 * They are drawn rather than written, so this is the only name they have — and a name that says
 * only "next" leaves a reader to work out next *what*, on the one control whose answer changes
 * with the view beside it. It names the unit `step` actually moves by, which is also the sentence
 * that keeps the two honest: if the pager ever pages by something else, this reads wrong.
 */
function pagerLabel(view: View3, direction: -1 | 1): string {
  const unit = view === 'month' ? 'month' : view === 'week' ? 'week' : 'day';
  return `${direction === 1 ? 'Next' : 'Previous'} ${unit}`;
}

/** Entering the week view lands on a week start; the other two views take the day as given. */
function snapTo(view: View3, key: string): string {
  return view === 'week' ? startOfWeekKey(key, WEEK_STARTS_ON) : key;
}

/** 0 = Sunday, 1 = Monday, matching `buildMonthGrid`. FR-15 makes it a setting. */
const WEEK_STARTS_ON = 1;

/** The week view shows a whole week, at every width. */
const DAYS_IN_WEEK = 7;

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
 * What the header says the user is looking at. The range is named by its dates rather than by
 * the word "week": the dates are what the columns below are, and a person checking which week
 * they have paged to reads them off the header rather than counting columns.
 */
function rangeLabel(view: View3, columns: readonly { key: string }[], anchorKey: string): string {
  if (view === 'month') return format(anchorKey, { month: 'long', year: 'numeric' });
  const first = columns[0]?.key ?? anchorKey;
  const last = columns[columns.length - 1]?.key ?? first;
  if (first === last) return format(first, { weekday: 'long', day: 'numeric', month: 'long' });

  // `Intl` knows how to write a date range in the viewer's language — "Sep 7 – 13, 2026" in
  // en-US, "7–13 Sept 2026" in en-GB — including which parts to drop when both ends share them.
  // Composing it by hand produced "7 – Sep 13, 2026": a bare number followed by a real date,
  // which is how nobody writes a week.
  const span = { day: 'numeric', month: 'short', year: 'numeric' } as const;
  const formatter = new Intl.DateTimeFormat(undefined, { ...span, timeZone: 'UTC' });

  // `formatRange` is ES2021 and every browser has it; Hermes ships a partial `Intl`, so on a
  // release Android build it may not be there. The fallback is the old composition with the
  // month on the *first* date, which is at least the right way round.
  if (typeof formatter.formatRange === 'function') {
    return formatter.formatRange(utcDate(first), utcDate(last));
  }
  return format(first, { day: 'numeric', month: 'short' }) + ' – ' + format(last, span);
}

/** Civil fields formatted in UTC, so the label cannot drift by a day. */
function format(key: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(utcDate(key));
}

/** A civil date as an instant, for the formatters that take one. No zone is involved. */
function utcDate(key: string): Date {
  const [year, month, day] = civilParts(key);
  return new Date(Date.UTC(year, month - 1, day));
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
    // Two controls now share this row with the date. On a narrow phone they take a line of
    // their own rather than shrinking the reading the whole board is named by.
    flexWrap: 'wrap',
  },
  // A minimum wide enough for the longest range reading this row shows. Below it the row wraps
  // instead of ellipsizing: `SEPTEMBER 2026` truncated to `SEPTEM…` is a board that cannot say
  // where it is, which is worse than a second line.
  titleText: { flexShrink: 1, flexGrow: 1, flexBasis: 168, gap: 2 },
  // The controls stay whole and stay together: they are the row's fixed member, and the
  // reading is what yields.
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0 },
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
