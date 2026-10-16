import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { MIN_TARGET, blend, inkFor, inks, radius, spacing } from '../tokens';
import type { Blend, Palette } from '../tokens';
import { clampToColumn, hitColumn, slotStartMinute } from './time-grid-hit';
import { clockFormat } from './clock';
import { SLOT_MINUTES } from './event-draft';
import type { GridEvent } from './month-grid';
import type { GestureResponderEvent, TextStyle } from 'react-native';
import { tagged } from './tags';
import { OverlayMark } from './OverlayMark';
import { ChoiceMark } from '../components/ChoiceMark';
import { TaskChip, TaskCount, tasksSpoken } from './TaskChip';
import type { GridTask } from './tasks';
import type { TimeGrid, TimeGridColumn, TimeGridPlacement } from './time-grid';
import { notFreeInColumn } from './free-time';
import { overlapsWith } from './agenda';
import type { ColumnNotFree, NotFreeTime } from './free-time';
import type { ColumnLanes } from './time-grid-hit';

/**
 * Dp per hour of local day. One hour is `HOUR_HEIGHT` tall on every column.
 *
 * 43, read off the Overprint comp (#507), which fits a working day from 08:30 to 20:30 between
 * the band and the tabs of a 390 × 844 phone. A quarter-hour is then about 11dp, so a short
 * event is drawn at `MIN_BLOCK_HEIGHT` and its touch target grows to the floor instead (The
 * Target Is Not The Drawing Rule, `time-grid-hit.ts`).
 */
const HOUR_HEIGHT = 43;
const MINUTE_HEIGHT = HOUR_HEIGHT / 60;
/**
 * Wide enough for its widest tenant, the now reading's 36dp pill, plus its edge. The hour labels
 * are two digits (`09`), the comp's, so the clock no longer sizes the gutter.
 */
export const GUTTER_WIDTH = 38;
/** The now reading's pill, in the gutter. */
const NOW_PILL_WIDTH = 36;
const NOW_PILL_HEIGHT = 16;
/**
 * The most the board's furniture — day names, dates, hour readings — grows with Text Size (#533).
 * It sits in boxes the layout sizes, a seventh of a phone or the 38dp gutter, and past this it was
 * cut to `1…`. Events and tasks are content and follow Text Size in full.
 */
const CHROME_MAX_SCALE = 1.4;
/** The now pill's own cap: it is as wide as the gutter at 1x, so it has the least room to grow. */
const PILL_MAX_SCALE = 1.2;
/** The now line's weight. */
const NOW_LINE = 2.5;
/** An event's solid edge: its calendar's ink at full strength, the drum's registration mark. */
const BLOCK_EDGE = 3;
/** One line of an event's title at the comp's 10.5dp type. */
const BLOCK_LINE = 12;
/** The shortest block drawn: its edge, its padding and one title line. */
const MIN_BLOCK_HEIGHT = BLOCK_EDGE + 3 + BLOCK_LINE;
/** What a block's own chrome takes from its height: the edge and the top padding. */
const BLOCK_CHROME = BLOCK_EDGE + 3;
/** Taller than this, a block has room for its start time under the title, as in the comp. */
const TIME_MIN_HEIGHT = 36;
/**
 * Blocks sit 1.5dp in from a column's edges. With overlays the trailing edge is theirs, a lane
 * each; with none it is not kept for them: the 6.5dp the comp left there read as a reserved lane
 * and took a tenth of a week column from the title (#671).
 */
const BLOCK_LEAD = 1.5;
/**
 * The rule down a day's leading edge. What sits in the day is set in from the rule, not from the
 * column's edge under it: from the edge, a block had 0.5dp of paper after the rule and 1.5dp before
 * the next, and read as off-centre in its day (#702).
 */
const DAY_RULE = 1;
/**
 * How far each clashing event is offset from the one before it, as a share of the column. They
 * overprint rather than sit side by side, so both stay as wide as a title needs and the overlap
 * shows through both inks. Never so far that a fourth would be squeezed below 40% of the column.
 */
const CLASH_OFFSET = 0.32;
const CLASH_MIN_WIDTH = 0.4;
/**
 * The block's tint of its ink on each stock: one solid, calm fill (owner, 2026-10-07, #529), where
 * the comps laid a halftone that read as a pattern of lines on a phone.
 */
const SCREEN = {
  light: { flat: 0.3 },
  dark: { flat: 0.32 },
} as const;
/** How much of its ink an event that has ended keeps: graphite, at half strength. */
const PAST_STRENGTH = 0.5;
/** Where the working day starts when the caller does not say (FR-15 makes it a setting). */
const WORKING_DAY_START_MINUTE = 9 * 60;
/** How long after the working day starts the board still opens on its start rather than on now. */
const WORKING_DAY_SPAN_MINUTES = 9 * 60;
/** Lead-in above the anchor, so the current time does not sit flush against the top edge. */
const ANCHOR_LEAD_MINUTES = 30;
/** Below this column width an event block has room for its title or its times, not both. */
const RANGE_MIN_WIDTH = 96;
/**
 * The minimum touch target PRODUCT.md commits to, expressed on the grid's own minute scale.
 *
 * A quarter-hour is 11dp here, so a block cannot be its own target without drawing 15 minutes as
 * though they were an hour. The block keeps its true height and the *target* grows instead — see
 * `time-grid-hit.ts`, which owns the resolution and the ambiguity it creates.
 */
const MIN_TOUCH_MINUTES = MIN_TARGET / MINUTE_HEIGHT;
const MIN_BLOCK_MINUTES = MIN_BLOCK_HEIGHT / MINUTE_HEIGHT;
/**
 * An overlay's lessons (D-3, #470) are printed as a 3dp rod at the column's trailing edge, in the
 * overlay's ink at half strength. The person's own events are screens with an edge; an overlay's
 * are rods, so the two differ in shape before they differ in colour (NFR-6).
 */
const TRACK_ROD = 3;
/** A lane with no room for titles: the rod and a hair either side. */
const TRACK_LANE = 8;
/** All the lanes together take at most this share of a column: the person's own keep the most. */
const TRACKS_SHARE = 0.4;
/** A timed task's mark: the band chip's 18dp line (#531), at 1x. It grows with the chip's line. */
const TASK_MARK = 18;
/** The task chip's line, which the mark holds with 2dp of air either side. */
const TASK_LINE = 14;
/** Makes the band's 18dp task count up to the 44dp target on every side. */
const HIT_SLOP = { top: 13, bottom: 13, left: 8, right: 8 };
/**
 * A column at least this wide, at 1x, reads its date-only tasks in words (`3 tasks`); a narrower
 * one, a week's on a phone, the number alone after the square, as an event's count does (#631).
 */
const COUNT_WORDS_WIDTH = 60;
/** A lane wide enough to title its rods is at least this wide, and never wider than the next. */
const TRACK_TITLED_MIN = 56;
const TRACK_TITLED_MAX = 96;
/** How far past a lane's edges a touch on open grid is taken as maybe meaning one of its rods. */
const TRACK_REACH = spacing.sm;
/** The shortest rod drawn: a five-minute lesson is still a rod, not a dot. */
const MIN_ROD_HEIGHT = TRACK_ROD * 2;
/**
 * Time that isn't free (#471) is key ink at this strength: fainter than an event's 0.3 tint on
 * either stock, so the two are never mistaken, and dark enough that the free paper between reads.
 */
const NOT_FREE_SCREEN = { light: 0.07, dark: 0.1 } as const;
/** A piece shorter than this has no room for its name: the 9.5dp line and a hair either side. */
const NOT_FREE_LABEL_MIN = 14;

export interface TimeGridViewProps {
  grid: TimeGrid;
  /** `YYYY-MM-DD` in the viewer's zone. Marked with a label, never colour alone (NFR-6). */
  todayKey?: string;
  /**
   * Minutes since local midnight of the current time, when it falls inside `todayKey`'s column.
   * Drives the now line, which events are past, and where the view opens.
   */
  nowMinute?: number;
  /** BCP 47 tag for headers and clock labels. Defaults to the platform locale. */
  locale?: string;
  /** Minutes after midnight the working day starts (FR-15): where the board opens. */
  workingStartMinute?: number;
  /**
   * A touch landed on open grid: the quarter-hour under the finger, ready to become an event.
   */
  onSelectSlot?: (column: TimeGridColumn, startMinute: number) => void;
  /**
   * A touch landed on one or more events, nearest first.
   *
   * More than one is not a failure of the hit test — it is the honest answer where consecutive
   * quarter-hour blocks have overlapping touch targets, and the caller resolves it by asking
   * rather than by guessing.
   */
  onSelectEvents?: (events: GridEvent[]) => void;
  /**
   * A column's header was pressed: open that day on its own. Offered only where it means
   * something: a single-column grid **is** the day view, so its header is left inert.
   */
  onSelectDay?: (column: TimeGridColumn) => void;
  /** A task on the board was pressed: open the task sheet (#467). */
  onSelectTask?: (task: GridTask) => void;
  /** A day's task count in the band was pressed: open that day's date-only tasks (#631). */
  onSelectDayTasks?: (column: TimeGridColumn) => void;
  /**
   * The free-time layer (D-4, #471), when it is on: the time that isn't free for a reason other
   * than an event, screened in faint key ink and named where the column has room.
   */
  notFree?: readonly NotFreeTime[];
  /**
   * The radar's trips there is no time for (D-5, #471), by the board id of the event they can't
   * reach: that block's edge prints in `danger` and its time line says so.
   */
  warnings?: ReadonlyMap<string, string>;
}

/**
 * The day and week views (FR-4), printed as the Overprint comp draws them (#507).
 *
 * The days are named over a band of what is due and what lasts all day, closed by the key
 * plate's 2dp rule. Under it the hours are hairlines and nothing else: no column rules, no
 * boxes. Each event is a flat tint of its calendar's ink with a solid top edge,
 * blended into the stock, so two that clash overprint and show through each other. An overlay's
 * lessons are rods at the trailing edge. Now is a pink line, solid across today and faint across
 * the rest, read in a pill in the gutter. Whatever has ended is printed in grey.
 *
 * It renders what the grid decided and makes no time decisions of its own. Everything is
 * positioned on the grid's own minute scale, so a DST day is genuinely shorter or longer than
 * its neighbours, and the area below a short day is drawn as out-of-day rather than left as
 * empty grid the user could mistake for free time. Hour labels come from the first column;
 * across a DST boundary the later columns carry their own hour lines.
 */
export function TimeGridView({
  grid,
  todayKey,
  nowMinute,
  locale,
  workingStartMinute = WORKING_DAY_START_MINUTE,
  onSelectDay,
  onSelectSlot,
  onSelectEvents,
  onSelectTask,
  onSelectDayTasks,
  notFree,
  warnings,
}: TimeGridViewProps) {
  const { colour, scheme } = useTheme();
  const ink = blend[scheme];
  const scroller = useRef<ScrollView>(null);
  // Every column is the same width, so one measurement serves all of them. It is needed to turn
  // a touch's x into a lane: overlapping events are drawn side by side, and a touch in one lane
  // cannot have meant an event in another.
  const [columnWidth, setColumnWidth] = useState(0);
  // One title line at the OS font scale: how many lines a block has room for (#467).
  const { fontScale } = useWindowDimensions();
  const lineHeight = BLOCK_LINE * fontScale;
  // The furniture's boxes grow with their capped type (#533), so nothing in them is cut.
  const pillHeight = NOW_PILL_HEIGHT * Math.min(fontScale, PILL_MAX_SCALE);
  const labelHalf = HOUR_LABEL_HALF * Math.min(fontScale, CHROME_MAX_SCALE);
  const markHeight = Math.max(TASK_MARK, TASK_LINE * fontScale + 4);
  const columns = grid.columns;
  const lanes = trackLanes(columnWidth, grid.tracks.length);
  const bodyMinutes = Math.max(...columns.map((column) => column.lengthMinutes));
  // A task due at a time is a mark on the grid at that time (#531), and is counted in the band as
  // well, with the day's date-only ones (owner, 2026-10-14, #672): any task opens the band.
  const hasAllDay = columns.some((column) => column.allDay.length > 0 || column.tasks.length > 0);

  const clock = useMemo(() => clockFormat(locale, grid.timeZone), [locale, grid.timeZone]);
  // The day a band count is for, in its spoken name: `Tue 6 Oct, 3 tasks`.
  const dayName = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: grid.timeZone,
      }),
    [locale, grid.timeZone],
  );

  const anchorMinute = initialScrollMinute(nowMinute, workingStartMinute);
  const todayColumn = columns.find((column) => column.key === todayKey);
  const nowMs =
    todayColumn && nowMinute !== undefined ? todayColumn.startMs + nowMinute * 60_000 : undefined;
  // An hour label the current-time pill would be drawn through gives way: the reading is the one
  // the user asked for. Only an actual overlap, so 11 still prints under 10:40, as in the comp.
  const clearOfNow = (offsetMinute: number): boolean =>
    nowMinute === undefined ||
    Math.abs(offsetMinute - nowMinute) * MINUTE_HEIGHT >= pillHeight / 2 + labelHalf;
  // The pill's own clock reading, from the column it sits in — never `Date.now()`, which would
  // disagree with the line by however long the screen has been open.
  const nowLabel = nowMs === undefined ? undefined : clock.format(new Date(nowMs));
  /** Whether an event in this column has ended: every one before today, today's up to now. */
  const isPast = (column: TimeGridColumn, endMs: number): boolean =>
    todayKey !== undefined &&
    (column.key < todayKey || (column.key === todayKey && nowMs !== undefined && endMs <= nowMs));

  useEffect(() => {
    // jsdom has no scroll implementation, and the component tests run there (NFR-1's device
    // pass is where scrolling is actually verified). Positioning is best-effort by design.
    scroller.current?.scrollTo({ y: anchorMinute * MINUTE_HEIGHT, animated: false });
  }, [anchorMinute]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.gutter} />
        {columns.map((column) => (
          <ColumnHeader
            key={column.key}
            column={column}
            isToday={column.key === todayKey}
            isPast={todayKey !== undefined && column.key < todayKey}
            locale={locale}
            onPress={
              onSelectDay === undefined || columns.length <= 1
                ? undefined
                : () => onSelectDay(column)
            }
          />
        ))}
      </View>

      {/* What is due and what lasts all day, closed by the key plate's rule. With nothing in it
          the rule closes the day names instead, so the board is always closed at the same place. */}
      <View
        style={[
          styles.allDayRow,
          hasAllDay && styles.allDayRowFull,
          { borderBottomColor: colour.borderStrong },
        ]}
      >
        <View style={styles.gutter} />
        {hasAllDay
          ? columns.map((column, index) => (
              <View
                key={column.key}
                style={[styles.allDayCell, index > 0 && { paddingLeft: 2 + DAY_RULE }]}
              >
                {index > 0 ? <DayRule colour={colour.border} /> : null}
                {column.allDay.map((event) => (
                  <AllDayChip
                    key={event.id}
                    event={event}
                    colour={colour}
                    scheme={scheme}
                    onPress={
                      onSelectEvents === undefined ? undefined : () => onSelectEvents([event])
                    }
                  />
                ))}
                {/* A day's bookings first, then everything due on it (#467, #672): one line, a
                    count even for one, that opens the day's tasks (owner, 2026-10-11, #631). */}
                {column.tasks.length === 0 ? null : (
                  <BandTasks
                    tasks={column.tasks}
                    reading={bandTaskReading(column.tasks.length, columnWidth, fontScale)}
                    day={dayName.format(new Date(column.startMs))}
                    onPress={
                      onSelectDayTasks === undefined ? undefined : () => onSelectDayTasks(column)
                    }
                  />
                )}
              </View>
            ))
          : null}
      </View>

      {/* No scroll indicator: on the web target a classic scrollbar is laid *inside* the
          scroller, which narrows the body by ~15dp while the header above it keeps the full
          width — seven columns then sit out of step with the seven dates naming them. */}
      <ScrollView
        ref={scroller}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        // A solved job's week (#364) stands inside the result's own list. Android hands a
        // vertical drag to the outer list unless the inner one asks for it; alone on the board
        // there is no outer list, and this changes nothing.
        nestedScrollEnabled
      >
        <View
          testID="time-grid-body"
          style={[styles.body, { height: bodyMinutes * MINUTE_HEIGHT }]}
        >
          <View style={styles.gutter}>
            {(columns[0]?.hours ?? [])
              .filter((row) => clearOfNow(row.offsetMinute))
              .map((row) => (
                <Text
                  key={row.offsetMinute}
                  variant="caption"
                  tone="faint"
                  numeric
                  numberOfLines={1}
                  maxScale={CHROME_MAX_SCALE}
                  style={[styles.hourLabel, { top: labelTop(row.offsetMinute, labelHalf) }]}
                >
                  {hourReading(row.hour)}
                </Text>
              ))}
            {nowLabel === undefined ? null : (
              <View
                aria-hidden
                testID="now-pill"
                style={[
                  styles.nowPill,
                  {
                    top: (nowMinute as number) * MINUTE_HEIGHT - pillHeight / 2,
                    height: pillHeight,
                    borderRadius: pillHeight / 2,
                    backgroundColor: colour.accent,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  numeric
                  numberOfLines={1}
                  maxScale={PILL_MAX_SCALE}
                  // Small type on pink is key ink (onAccent), never the stock's light ink (#732).
                  style={[styles.nowPillText, { color: colour.onAccent }]}
                >
                  {nowLabel}
                </Text>
              </View>
            )}
          </View>

          {columns.map((column, index) => {
            const isToday = column.key === todayKey;
            const day = columns.length > 1 ? headerLabel(column, locale, false) : undefined;
            const clashes = overlapsWith(column.timed.map((placement) => placement.event));
            return (
              // `accessible={false}` keeps the column from collapsing into a single
              // screen-reader node: the blocks inside it are the things worth reaching, and each
              // one is its own button. This Pressable exists for *pointer* geometry only —
              // resolving a touch that landed near a block, or on open grid. `tabIndex={-1}` is
              // the same for a keyboard: react-native-web ignores `accessible`, and each column
              // was a nameless Tab stop (#728).
              <Pressable
                key={column.key}
                accessible={false}
                tabIndex={-1}
                onLayout={(event) => setColumnWidth(event.nativeEvent.layout.width)}
                onPress={(event) => {
                  const point = pressPoint(event);
                  if (point === null) return;
                  const minute = point.y / MINUTE_HEIGHT;
                  // `Number.isFinite` first, and not as belt and braces: `NaN` fails *both*
                  // comparisons below, so a range check alone reports an unusable value as
                  // being in range and lets it travel. This one did, as far as `new Date(NaN)`
                  // in the editor, which threw `RangeError: Invalid time value` — six functions
                  // and one component away from the pointer that produced it.
                  if (!Number.isFinite(minute) || minute < 0 || minute > column.lengthMinutes) {
                    return;
                  }

                  const hits = hitColumn(
                    column,
                    minute,
                    point.x,
                    columnLanes(lanes, grid.tracks.length),
                    { minBlockMinutes: MIN_BLOCK_MINUTES, minTouchMinutes: MIN_TOUCH_MINUTES },
                  );

                  if (hits.length > 0) {
                    onSelectEvents?.(hits.map((hit) => hit.event));
                    return;
                  }
                  onSelectSlot?.(
                    column,
                    clampToColumn(column, slotStartMinute(minute, SLOT_MINUTES), SLOT_MINUTES),
                  );
                }}
                style={styles.column}
              >
                {/* A rule between days on a board of several (owner, 2026-10-07, #529): the
                    hours alone left a week's columns running into each other. */}
                {index > 0 ? <DayRule colour={colour.border} /> : null}
                {column.hours.map((row) => (
                  <View
                    key={row.offsetMinute}
                    style={[
                      styles.hourLine,
                      { top: row.offsetMinute * MINUTE_HEIGHT, backgroundColor: colour.border },
                    ]}
                  />
                ))}

                {column.lengthMinutes < bodyMinutes ? (
                  <View
                    testID="outside-day"
                    style={[
                      styles.outsideDay,
                      {
                        top: column.lengthMinutes * MINUTE_HEIGHT,
                        backgroundColor: colour.surfaceMuted,
                      },
                    ]}
                  />
                ) : null}

                {/* The free-time layer (#471), under everything the person has booked: what is
                    left as bare paper is the time that is genuinely free. */}
                {notFree === undefined
                  ? null
                  : notFreeInColumn(column, notFree).map((it) => (
                      <NotFreeScreen
                        key={it.piece.startMs}
                        piece={it}
                        clock={clock}
                        colour={colour}
                        scheme={scheme}
                        labelled={lanes.ownWidth >= RANGE_MIN_WIDTH}
                      />
                    ))}

                {/* One lane per overlay at the trailing edge, in the same place in every column,
                    so a track reads down the week as one thing. Under the person's own events,
                    which may print over a rod but never under one. */}
                {column.tracks.map((placements, index) => (
                  <View
                    key={grid.tracks[index]?.id ?? index}
                    style={[
                      styles.lane,
                      {
                        width: lanes.lane,
                        right: lanes.lane * (grid.tracks.length - 1 - index),
                      },
                    ]}
                  >
                    {placements.map((placement) => (
                      <TrackRod
                        key={placement.event.id}
                        placement={placement}
                        clock={clock}
                        colour={colour}
                        scheme={scheme}
                        titled={lanes.titled}
                        lineHeight={lineHeight}
                        day={day}
                        onPress={
                          onSelectEvents === undefined
                            ? undefined
                            : () => onSelectEvents([placement.event])
                        }
                      />
                    ))}
                  </View>
                ))}

                {/* The person's own events, in what the lanes leave of the column (#470). */}
                <View
                  style={[
                    styles.own,
                    {
                      left: index > 0 ? DAY_RULE + BLOCK_LEAD : BLOCK_LEAD,
                      right: grid.tracks.length > 0 ? lanes.lane * grid.tracks.length : BLOCK_LEAD,
                    },
                  ]}
                >
                  {column.timed.map((placement) => (
                    <EventBlock
                      key={placement.event.id}
                      placement={placement}
                      clock={clock}
                      scheme={scheme}
                      past={isPast(column, placement.event.endMs)}
                      narrow={lanes.ownWidth > 0 && lanes.ownWidth < RANGE_MIN_WIDTH}
                      lineHeight={lineHeight}
                      warning={warnings?.get(placement.event.id)}
                      danger={colour.danger}
                      day={day}
                      clash={clashes.get(placement.event.id)}
                      onPress={
                        onSelectEvents === undefined
                          ? undefined
                          : () => onSelectEvents([placement.event])
                      }
                    />
                  ))}
                  {/* What is due at a time, at that time (owner, 2026-10-07, #531): the square
                      and the title on a scrap of stock, since a task is a point and takes no
                      room. On an event it is the square alone at the block's end, as an event
                      marks its own tasks (#497), so the event's title still reads. Its position
                      says the time; its name says the title and the time. */}
                  {taskMarks(column, markHeight).map(({ task, top, onBlock }) => (
                    <View
                      key={task.id}
                      testID="grid-task"
                      style={[
                        styles.gridTask,
                        onBlock ? { right: 0 } : { left: 0 },
                        { top, height: markHeight, backgroundColor: colour.background },
                      ]}
                    >
                      <TaskChip
                        task={task}
                        time={clock.format(new Date(task.dueMs!))}
                        showTime={false}
                        markOnly={onBlock}
                        onPress={onSelectTask === undefined ? undefined : () => onSelectTask(task)}
                      />
                    </View>
                  ))}
                </View>

                {nowMinute === undefined ? null : (
                  <NowLine
                    minute={nowMinute}
                    solid={isToday}
                    label={isToday ? nowLabel : undefined}
                    colour={colour}
                    ink={ink}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

/** The hairline down a day's leading edge, in the grid and the band, so the days read apart. */
/**
 * A column's tasks due at a time, and where each mark sits: its top centred on the due time, kept
 * inside the day, and pushed below the one before when two would print over each other. A mark
 * that lands on one of the person's events is `onBlock`: it would print over the event's title.
 */
function taskMarks(
  column: TimeGridColumn,
  mark: number,
): { task: GridTask; top: number; onBlock: boolean }[] {
  const last = column.lengthMinutes * MINUTE_HEIGHT - mark;
  let floor = 0;
  return column.tasks
    .filter((task) => !task.allDay && task.dueMs !== null)
    .map((task) => {
      const at = (((task.dueMs as number) - column.startMs) / 60_000) * MINUTE_HEIGHT;
      const top = Math.max(floor, Math.min(last, at - mark / 2));
      floor = top + mark;
      const onBlock = column.timed.some(
        (placement) =>
          placement.startMinute * MINUTE_HEIGHT < top + mark &&
          Math.max(
            placement.endMinute * MINUTE_HEIGHT,
            placement.startMinute * MINUTE_HEIGHT + MIN_BLOCK_HEIGHT,
          ) > top,
      );
      return { task, top, onBlock };
    });
}

/**
 * How the band reads a day's tasks (#631, #672): `1 task`, `3 tasks`, or the number alone in a
 * column too narrow for the words at this Text Size. A column not yet measured reads in words.
 */
export function bandTaskReading(count: number, columnWidth: number, fontScale: number): string {
  if (columnWidth > 0 && columnWidth < COUNT_WORDS_WIDTH * fontScale) return String(count);
  return `${count} ${count === 1 ? 'task' : 'tasks'}`;
}

interface BandTasksProps {
  tasks: readonly GridTask[];
  reading: string;
  /** The column's day, said first: in a week, the count is otherwise one of seven alike. */
  day: string;
  /** Opens the day's tasks. Without it the count is drawn and not a target. */
  onPress?: () => void;
}

/**
 * A day's tasks in the band (#631), timed ones too (#672): the square, ticked when every one is
 * done, and how many. A caption-sized button, with slop to make up the target.
 */
function BandTasks({ tasks, reading, day, onPress }: BandTasksProps) {
  const done = tasks.every((task) => task.done);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${day}, ${tasksSpoken(tasks)}`}
      disabled={onPress === undefined}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      style={styles.bandTasks}
    >
      <ChoiceMark kind="many" chosen={done} small />
      <Text
        variant="caption"
        tone={done ? 'faint' : 'default'}
        numeric
        numberOfLines={1}
        style={styles.bandTasksText}
      >
        {reading}
      </Text>
    </Pressable>
  );
}

function DayRule({ colour }: { colour: string }) {
  return (
    <View aria-hidden pointerEvents="none" style={[styles.dayRule, { backgroundColor: colour }]} />
  );
}

/**
 * Where a press landed inside the column, in dp from its top-left corner.
 *
 * React Native answers this with `locationX`/`locationY`, and `NativeTouchEvent` declares both
 * as plain `number`s — so TypeScript will never warn you that on the web target they do not
 * exist. `react-native-web` does not route `onPress` through the responder system that computes
 * them; its `PressResponder` calls `onPress` from the DOM **`click`** handler, and says so in
 * its own source: *"The event's `nativeEvent` is a `MouseEvent` not a `TouchEvent`."* A
 * `MouseEvent` has no `locationX`/`locationY`, so both are `undefined`, and `undefined` divided
 * by anything is `NaN`.
 *
 * So the native reading is used when it is real, and otherwise the point is measured the way
 * the responder system would have: the DOM event's viewport coordinates against the rect of the
 * element the handler is attached to. Capability detection rather than a `Platform` fork, so
 * there is one path to read and ADR-004's single component tree stays single.
 *
 * `null` means neither reading was available, which is not an error worth reporting — it is a
 * press whose position cannot be known, and a calendar that invents a time for it would be
 * worse than one that ignores it.
 */
function pressPoint(event: GestureResponderEvent): { x: number; y: number } | null {
  const native: Partial<{ locationX: number; locationY: number }> = event.nativeEvent;
  if (Number.isFinite(native.locationX) && Number.isFinite(native.locationY)) {
    return { x: native.locationX as number, y: native.locationY as number };
  }

  // The web fallback. `currentTarget` is typed as a native node handle, and on this target it
  // is the DOM element the press handler sits on — the column itself, never a child, because
  // `PressResponder` only fires on the first ancestor using it.
  // Through `unknown`: `NativeTouchEvent` shares no property with a DOM `MouseEvent`, which is
  // the type mismatch this whole function exists to bridge.
  const dom = event.nativeEvent as unknown as Partial<{ clientX: number; clientY: number }>;
  const target = event.currentTarget as unknown as Partial<Element>;
  if (
    typeof target?.getBoundingClientRect !== 'function' ||
    !Number.isFinite(dom.clientX) ||
    !Number.isFinite(dom.clientY)
  ) {
    return null;
  }
  const rect = target.getBoundingClientRect();
  return { x: (dom.clientX as number) - rect.left, y: (dom.clientY as number) - rect.top };
}

/** An hour in the gutter: two digits, the comp's `09`, on the One Clock Rule's 24 hours. */
function hourReading(hour: number): string {
  return String(hour).padStart(2, '0');
}

/** The hour label's half-height at 1x: a 10dp reading centred on its line. */
const HOUR_LABEL_HALF = 6;

/**
 * Where a gutter reading's box starts, in dp down the body.
 *
 * A reading is centred on the line it names, which for midnight would put half of it above the
 * top of the body — over the band, which is not the gutter's to draw on. The hour a day begins on
 * gives up its centring and sits flush instead.
 */
function labelTop(offsetMinute: number, half: number): number {
  return Math.max(0, offsetMinute * MINUTE_HEIGHT - half);
}

/**
 * Where the grid opens: half an hour before the working day starts, as the comp opens on 08:30,
 * so the whole working day is on screen with now inside it. Before the working day, or long
 * after it started, now would be off that screen, so the grid opens half an hour above now
 * instead, backed off to the whole hour **and half a label above it** so the first reading in
 * the gutter is whole rather than sliced by the band's rule. Never on midnight's empty night.
 */
export function initialScrollMinute(
  nowMinute?: number,
  workingStartMinute = WORKING_DAY_START_MINUTE,
): number {
  const inWorkingDay =
    nowMinute === undefined ||
    (nowMinute >= workingStartMinute && nowMinute <= workingStartMinute + WORKING_DAY_SPAN_MINUTES);
  if (inWorkingDay) return Math.max(0, workingStartMinute - ANCHOR_LEAD_MINUTES);
  const hour = Math.floor((nowMinute - ANCHOR_LEAD_MINUTES) / 60) * 60;
  return Math.max(0, hour - HOUR_LABEL_HALF / MINUTE_HEIGHT);
}

interface NowLineProps {
  minute: number;
  /** Today's column: the line at full strength. Every other column carries it faint. */
  solid: boolean;
  /** The reading, on today's line, for a screen reader. */
  label?: string;
  colour: Palette;
  ink: Blend;
}

/**
 * Now: a pink line across the board at the current minute, solid across today and faint across
 * the other days, so the eye finds the minute on any day it is reading. The pill in the gutter
 * carries the reading. It steps each minute and nothing else on the board moves.
 */
function NowLine({ minute, solid, label, colour, ink }: NowLineProps) {
  return (
    <View
      accessibilityLabel={label === undefined ? undefined : `Now, ${label}`}
      // On the web a label on a role-less box is ignored or misread (#730): the line is a mark.
      accessibilityRole={Platform.OS === 'web' && label !== undefined ? 'image' : undefined}
      aria-hidden={label === undefined}
      pointerEvents="none"
      style={[
        styles.nowLine,
        {
          top: minute * MINUTE_HEIGHT - NOW_LINE / 2,
          backgroundColor: colour.accent,
          opacity: solid ? 1 : 0.35,
          mixBlendMode: ink,
        },
      ]}
    />
  );
}

interface ColumnHeaderProps {
  column: TimeGridColumn;
  isToday: boolean;
  /** A day before today: its date in faint ink, as its events are printed in grey. */
  isPast: boolean;
  locale?: string;
  /** Opens this day. Absent on a grid that is already one day, where it would do nothing. */
  onPress?: () => void;
}

/**
 * A day, named over its column: the weekday in small caps over the date. Today's date is printed
 * in the spot pink and its weekday in key ink where the others are faint, and its accessible name
 * says `today`, so it is never carried by the pink alone (NFR-6). A day already gone has its date
 * in faint ink too, not faded: a fade took a past weekday to 2:1 on black stock (#732).
 */
function ColumnHeader({ column, isToday, isPast, locale, onPress }: ColumnHeaderProps) {
  const { colour } = useTheme();
  // Civil fields formatted in UTC: the weekday is already decided, and a zone here could only
  // move it by a day.
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(column.year, column.month - 1, column.day)),
  );

  const content = (
    <View style={styles.headerInner}>
      <Text
        variant="caption"
        tone={isToday ? 'default' : 'faint'}
        caps
        numberOfLines={1}
        maxScale={CHROME_MAX_SCALE}
        style={styles.headerWeekday}
      >
        {weekday}
      </Text>
      <Text
        variant="title"
        tone={isToday ? 'accent' : isPast ? 'faint' : 'default'}
        numeric
        numberOfLines={1}
        maxScale={CHROME_MAX_SCALE}
        testID={isToday ? 'today-date' : undefined}
        style={styles.headerDate}
      >
        {column.day}
      </Text>
    </View>
  );

  const name = headerLabel(column, locale, isToday);

  // Inert on a grid that is already one day. A target that does nothing is worse than no target:
  // it invites the press and then answers it with silence.
  if (onPress === undefined) {
    return (
      <View style={styles.headerCell} accessibilityLabel={name} testID={`day:${column.key}`}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      // The key for tests and tooling: the name a reader hears moves with the locale.
      testID={`day:${column.key}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.headerCell,
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      {content}
    </Pressable>
  );
}

interface EventBlockProps {
  placement: TimeGridPlacement;
  clock: Intl.DateTimeFormat;
  scheme: keyof typeof SCREEN;
  /**
   * It has ended: printed in grey at half strength, as the comp prints the day gone by. The half is
   * the ink's, not the type's: its words are in the second ink, at full strength (#732).
   */
  past: boolean;
  /** A column too narrow for a title and its tasks to both be listed. */
  narrow: boolean;
  /** One title line at the OS font scale. */
  lineHeight: number;
  /** A trip to it there is no time for (#471): said on its time line, its edge in `danger`. */
  warning?: string;
  danger: string;
  /** Its day, said on a board of several (#737). */
  day?: string;
  /** The title of the first of the person's own events it overlaps (#737). */
  clash?: string;
  onPress?: () => void;
}

/**
 * An event, printed as a block of its calendar's ink: one flat tint, with the ink solid along the
 * top edge, all blended into the stock. Key-ink type on top. Two that
 * clash are offset rather than shrunk side by side, so each keeps a readable width and the
 * overlap overprints.
 *
 * A block is a button when there is somewhere for it to lead. The direct hit is handled here
 * rather than by the column's geometry, because a touch that landed on the drawn block can only
 * have meant this event; the column's band is for touches that land *near* a short one. Each
 * block is its own labelled button, so a screen reader and a keyboard reach the events.
 */
function EventBlock({
  placement,
  clock,
  scheme,
  past,
  narrow,
  lineHeight,
  warning,
  danger,
  day,
  clash,
  onPress,
}: EventBlockProps) {
  const { event, startMinute, endMinute, continuesBefore } = placement;
  const height = Math.max(MIN_BLOCK_HEIGHT, (endMinute - startMinute) * MINUTE_HEIGHT);
  const { left, width } = clashGeometry(placement.column, placement.columnCount);
  const range = `${clock.format(new Date(event.startMs))} – ${clock.format(new Date(event.endMs))}`;
  const tasks = event.tasks ?? [];
  const layout = blockLayout(
    Math.floor((height - BLOCK_CHROME) / lineHeight),
    tasks.length,
    narrow,
  );
  const drum = past ? inks[scheme].graphite : inkFor(event.colour, scheme);
  const screen = SCREEN[scheme].flat * (past ? PAST_STRENGTH : 1);

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={[blockLabel(placement, range, day, clash), warning]
        .filter(Boolean)
        .join(', ')}
      disabled={onPress === undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.block,
        {
          top: startMinute * MINUTE_HEIGHT,
          height,
          left: `${left}%`,
          width: `${width}%`,
          mixBlendMode: blend[scheme],
        },
        // The event starts at its top edge, so that is where its ink is solid. A block clipped by
        // midnight loses the edge, which is how a continuing event reads as continuing.
        // A trip there is no time for prints the edge in danger; the words come with it below.
        continuesBefore
          ? null
          : {
              borderTopWidth: BLOCK_EDGE,
              borderTopColor:
                warning !== undefined ? danger : past ? tint(drum, PAST_STRENGTH) : drum,
            },
        // Pressed lays the screen a second time: the event's identity stated harder for a moment.
        pressed && { backgroundColor: tint(drum, screen) },
      ]}
    >
      <View aria-hidden style={[styles.screen, { backgroundColor: tint(drum, screen) }]} />
      {layout.inline ? (
        // No line beyond the title (#497): its tasks are marked at the line's end, the title
        // giving way. A narrow column has room only for the square, which still says open or done.
        <View style={styles.blockTitleLine}>
          <Text
            variant="caption"
            tone={past ? 'muted' : 'default'}
            numberOfLines={1}
            ellipsizeMode="clip"
            style={[styles.blockTitle, styles.clipped, styles.shrinks]}
          >
            {event.title}
          </Text>
          <TaskCount tasks={tasks} markOnly={narrow} />
        </View>
      ) : Platform.OS === 'web' ? (
        // The web target's line clamp always ends in an ellipsis, whatever `ellipsizeMode` says,
        // so there the box is cut to the lines' height instead.
        <Text
          variant="caption"
          tone={past ? 'muted' : 'default'}
          style={[
            styles.blockTitle,
            styles.clipped,
            { maxHeight: layout.titleLines * BLOCK_LINE, overflow: 'hidden' },
          ]}
        >
          {event.title}
        </Text>
      ) : (
        <TrimmedTitle
          title={event.title}
          lines={layout.titleLines}
          lineHeight={lineHeight}
          muted={past}
        />
      )}
      {/* The start, under the title, where the block is tall enough: the comp's `14:00`. The
          whole range is on the block's accessible name. */}
      {height > TIME_MIN_HEIGHT && (layout.range || layout.listed === 0) && !layout.inline ? (
        warning === undefined ? (
          <Text variant="caption" tone="muted" numeric numberOfLines={1} style={styles.blockTime}>
            {clock.format(new Date(event.startMs))}
          </Text>
        ) : (
          // Key ink on the ink, as every word on a block is; the danger is the edge above it.
          <Text variant="caption" numeric numberOfLines={2} style={styles.blockWarning}>
            {warning}
          </Text>
        )
      ) : null}
      {/* The event's own tasks (#467): listed where the block has the lines, the rest counted,
          and only the open count where it has one line to spare. Lines, never targets — the
          block is the target, and the editor it opens is where they are ticked. */}
      {tasks.slice(0, layout.listed).map((task) => (
        <TaskChip key={task.id} task={task} />
      ))}
      {layout.more > 0 ? (
        <Text variant="caption" tone="muted" numeric numberOfLines={1} style={styles.blockTime}>
          {`+${layout.more} more`}
        </Text>
      ) : null}
      {layout.count ? (
        <View style={styles.blockCount}>
          <TaskCount tasks={tasks} />
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Where a clashing event sits in its column, in percent of what the column gives its own events:
 * each one offset by `CLASH_OFFSET` from the last and all as wide as the offsets leave.
 */
function clashGeometry(index: number, count: number): { left: number; width: number } {
  if (count <= 1) return { left: 0, width: 100 };
  const offset = Math.min(CLASH_OFFSET, (1 - CLASH_MIN_WIDTH) / (count - 1));
  return { left: index * offset * 100, width: (1 - offset * (count - 1)) * 100 };
}

/** How a column is shared between the person's own events and the overlays' lanes (#470). */
export interface TrackLanes {
  /** What the person's own events have, in dp. 0 until the column has been measured. */
  ownWidth: number;
  /** One lane's width, in dp. */
  lane: number;
  /** Whether a lane is wide enough to title its rods. */
  titled: boolean;
}

/**
 * The lanes a column of `columnWidth` dp gives `count` overlays.
 *
 * All of them together take at most `TRACKS_SHARE` of it. Where that is wide enough for a title —
 * the day view, with one or two overlays — each lane is titled; anywhere narrower a lane is the
 * rod and a hair either side, and the day view one press away is where a lesson is read. A column
 * not yet measured gets untitled lanes, which is what every column but a day's gets anyway.
 */
export function trackLanes(columnWidth: number, count: number): TrackLanes {
  if (count === 0) return { ownWidth: columnWidth, lane: 0, titled: false };
  const titled = Math.min(TRACK_TITLED_MAX, Math.floor((columnWidth * TRACKS_SHARE) / count));
  const lane = titled >= TRACK_TITLED_MIN ? titled : TRACK_LANE;
  return {
    ownWidth: Math.max(0, columnWidth - lane * count),
    lane,
    titled: lane === titled,
  };
}

/** The same lanes as the hit test reads them: in dp from the column's leading edge. */
function columnLanes(lanes: TrackLanes, count: number): ColumnLanes {
  return {
    ownWidth: lanes.ownWidth,
    tracks: Array.from({ length: count }, (_, index) => ({
      from: lanes.ownWidth + index * lanes.lane,
      to: lanes.ownWidth + (index + 1) * lanes.lane,
    })),
    reach: TRACK_REACH,
  };
}

interface NotFreeScreenProps {
  piece: ColumnNotFree;
  clock: Intl.DateTimeFormat;
  colour: Palette;
  scheme: keyof typeof SCREEN;
  /** The column has room to name it: the day and 3-day views, not the week's narrow columns. */
  labelled: boolean;
}

/**
 * Time that isn't free (#471): a flat screen of key ink, fainter than any event, so the free time
 * left between is the bare paper. It names itself (`Travel to Office`) where there is room, at
 * the edge that meets the day: the morning's at its foot, by the working day's start, and every
 * other at its head. It is no target: a touch goes through it to the grid, which starts an event
 * there, and the editor then says what the time is.
 */
function NotFreeScreen({ piece, clock, colour, scheme, labelled }: NotFreeScreenProps) {
  const height = (piece.endMinute - piece.startMinute) * MINUTE_HEIGHT;
  const range = `${clock.format(new Date(piece.piece.startMs))} – ${clock.format(new Date(piece.piece.endMs))}`;
  return (
    <View
      accessible
      accessibilityLabel={`${piece.piece.label}, ${range}, not free`}
      testID="not-free"
      style={[
        styles.notFree,
        piece.fromDayStart ? styles.notFreeFoot : null,
        {
          top: piece.startMinute * MINUTE_HEIGHT,
          height,
          backgroundColor: tint(colour.text, NOT_FREE_SCREEN[scheme]),
        },
      ]}
    >
      {labelled && height >= NOT_FREE_LABEL_MIN ? (
        <Text
          variant="caption"
          tone="muted"
          numberOfLines={1}
          ellipsizeMode="clip"
          style={[styles.notFreeLabel, styles.clipped]}
        >
          {piece.piece.label}
        </Text>
      ) : null}
    </View>
  );
}

interface TrackRodProps {
  placement: TimeGridPlacement;
  clock: Intl.DateTimeFormat;
  colour: Palette;
  scheme: keyof typeof SCREEN;
  titled: boolean;
  /** One title line at the OS font scale. */
  lineHeight: number;
  /** Its day, said on a board of several (#737). */
  day?: string;
  onPress?: () => void;
}

/**
 * One of an overlay's events, in its lane: a rod in the overlay's ink at half strength, and its
 * title beside it where the lane is wide enough (D-3, #470). A run of lessons reads down the week
 * as a broken rule, one dash per lesson.
 *
 * It is a button like a block, for the same reason: a touch on the drawn rod can only have meant
 * it, and a screen reader reaches each lesson by name — the overlay's, then the event's.
 */
function TrackRod({
  placement,
  clock,
  colour,
  scheme,
  titled,
  lineHeight,
  day,
  onPress,
}: TrackRodProps) {
  const { event, startMinute, endMinute } = placement;
  const height = Math.max(MIN_ROD_HEIGHT, (endMinute - startMinute) * MINUTE_HEIGHT);
  const width = 100 / placement.columnCount;
  const range = `${clock.format(new Date(event.startMs))} – ${clock.format(new Date(event.endMs))}`;

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={`${event.overlay?.name ?? ''}: ${blockLabel(placement, range, day)}`}
      disabled={onPress === undefined}
      onPress={onPress}
      testID="track-rod"
      style={({ pressed }) => [
        styles.trackSlot,
        titled ? styles.trackSlotTitled : styles.trackSlotBare,
        {
          top: startMinute * MINUTE_HEIGHT + 0.5,
          height: height - 1,
          left: `${placement.column * width}%`,
          width: `${width}%`,
        },
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      <View
        style={[
          styles.rod,
          { backgroundColor: inkFor(event.colour, scheme), mixBlendMode: blend[scheme] },
        ]}
      />
      {titled ? (
        <Text
          variant="caption"
          numberOfLines={Math.max(1, Math.floor(height / lineHeight))}
          style={styles.trackTitle}
        >
          {event.title}
        </Text>
      ) : null}
    </Pressable>
  );
}

interface AllDayChipProps {
  event: GridEvent;
  colour: Palette;
  scheme: keyof typeof SCREEN;
  onPress?: () => void;
}

/**
 * An all-day event in the band above the grid — **a button, like every other event on the board**.
 *
 * Printed as a strip of its ink at 30%, blended into the stock, with its title in heavy key ink.
 * The chip is the target and the cell around it is not, because a cell can hold several all-day
 * events and there is nothing else in the band for it to open. That costs the chip the touch
 * floor: it is one line, and growing it would push the grid down on any day carrying two. It
 * takes no `hitSlop` either, since slop on stacked chips would silently resolve between them.
 */
function AllDayChip({ event, colour, scheme, onPress }: AllDayChipProps) {
  const overlay = event.overlay;
  const drum = inkFor(event.colour, scheme);
  const name = [event.title, 'all day', tagged(event.tags), tasksSpoken(event.tasks)]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={overlay === undefined ? name : `${overlay.name}: ${name}`}
      disabled={onPress === undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.allDayChip,
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      {/* An overlay's (#470): no strip, the overlay's rod in front, so a holiday reads as
          somebody else's day rather than a booking. */}
      {overlay === undefined ? (
        <View
          aria-hidden
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tint(drum, 0.3), mixBlendMode: blend[scheme] },
          ]}
        />
      ) : (
        <OverlayMark colour={drum} />
      )}
      <Text
        variant="caption"
        numberOfLines={1}
        ellipsizeMode="clip"
        style={[styles.allDayTitle, styles.clipped]}
      >
        {event.title}
      </Text>
      {/* One line, so an all-day event's tasks are only ever counted (#467). */}
      {event.tasks === undefined || event.tasks.length === 0 ? null : (
        <TaskCount tasks={event.tasks} />
      )}
    </Pressable>
  );
}

/**
 * A block's title on a phone, broken only between its words (#650). Each word is set on its own,
 * so a word too wide for the block is trimmed at the block's edge and the next starts a line of
 * its own: the comp's `Chemis` over `lab`. Set as one text, a phone broke the word itself and
 * carried its end onto the next line (`Diplo` over `mski p`).
 */
function TrimmedTitle({
  title,
  lines,
  lineHeight,
  muted,
}: {
  title: string;
  lines: number;
  lineHeight: number;
  muted: boolean;
}) {
  return (
    <View style={[styles.words, { maxHeight: lines * lineHeight, columnGap: lineHeight / 4 }]}>
      {title
        .split(/\s+/)
        .filter((word) => word !== '')
        .map((word, index) => (
          <Text
            key={index}
            variant="caption"
            tone={muted ? 'muted' : 'default'}
            numberOfLines={1}
            ellipsizeMode="clip"
            style={styles.blockTitle}
          >
            {word}
          </Text>
        ))}
    </View>
  );
}

/** What a block draws: how many lines its title takes, and which of its tasks it lists or counts. */
export interface BlockLayout {
  titleLines: number;
  /** The time, under the title. */
  range: boolean;
  /** How many of the event's tasks are listed, one line each, in order. */
  listed: number;
  /** How many more there are than were listed: `+2 more`. */
  more: number;
  /** The open count instead of a list, where only one line is left. */
  count: boolean;
  /** The tasks marked at the end of the title's line, where there is no other (#497). */
  inline: boolean;
}

/**
 * What a block of `lines` title lines draws (#467). The title always comes first.
 *
 * - **A narrow column** has no room for a task's title: the event's tasks are its open count, on
 *   the title's second line or under a two-line title.
 * - **A wide one lists them**, which matters more than the time — the grid behind the block
 *   already says when it is. The time comes back once every task is listed; tasks that do not
 *   fit are counted on the last line, and a block with one line to spare counts them all.
 * - **A block with only the title's line**, narrow or wide, marks its tasks at that line's end
 *   (#497): a 30-minute event at a larger text size drew them nowhere at all.
 * - With no tasks, a block is what it was: the time under the title when there is a line for it,
 *   or a two-line title in a narrow column.
 */
export function blockLayout(lines: number, tasks: number, narrow: boolean): BlockLayout {
  const room = Math.max(1, lines);
  const none = { range: false, listed: 0, more: 0, count: false, inline: false };
  if (tasks > 0 && room === 1) return { ...none, titleLines: 1, inline: true };
  if (narrow) {
    if (tasks > 0) return { ...none, titleLines: room >= 3 ? 2 : 1, count: true };
    return { ...none, titleLines: room >= 2 ? 2 : 1 };
  }
  const below = room - 1;
  if (tasks === 0) return { ...none, titleLines: 1, range: below >= 1 };
  if (below >= tasks + 1) return { ...none, titleLines: 1, range: true, listed: tasks };
  if (below >= tasks) return { ...none, titleLines: 1, listed: tasks };
  if (below >= 2) return { ...none, titleLines: 1, listed: below - 1, more: tasks - below + 1 };
  return { ...none, titleLines: 1, count: below === 1 };
}

/** `Mon 14 September, today`: what the header prints, then the month, never its key (#731). */
function headerLabel(column: TimeGridColumn, locale: string | undefined, isToday: boolean): string {
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(column.year, column.month - 1, column.day)));
  return isToday ? date + ', today' : date;
}

/**
 * A block's name, in the agenda row's order (#737): its day on a board of several, where a
 * repeating event would otherwise read the same five times, and a clash, which the board only
 * draws as an overprint.
 */
function blockLabel(
  placement: TimeGridPlacement,
  range: string,
  day: string | undefined,
  clash?: string,
): string {
  return [
    placement.event.title,
    day,
    range,
    placement.continuesBefore ? 'continues from the previous day' : null,
    placement.continuesAfter ? 'continues into the next day' : null,
    tagged(placement.event.tags),
    clash === undefined ? null : `clashes with ${clash}`,
    tasksSpoken(placement.event.tasks),
  ]
    .filter(Boolean)
    .join(', ');
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** An ink at `alpha`, for a screen's flat tint. A colour that is not hex prints as grey. */
function tint(value: string, alpha: number): string {
  if (!HEX.test(value)) return `rgba(136, 137, 138, ${alpha})`;
  const hex = value.slice(1);
  const full = hex.length === 3 ? hex.replace(/./g, (char) => char + char) : hex;
  const int = Number.parseInt(full, 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: 'row', paddingBottom: spacing.xs },
  headerCell: { flex: 1, minWidth: 0 },
  headerInner: { alignItems: 'center' },
  // The comps' day names: 10dp heavy caps over a 19dp date.
  headerWeekday: { fontSize: 10, lineHeight: 12, fontWeight: '700', letterSpacing: 0.6 },
  headerDate: { fontSize: 19, lineHeight: 22, letterSpacing: -0.5, marginTop: 2 },
  gutter: { width: GUTTER_WIDTH },
  allDayRow: { flexDirection: 'row', borderBottomWidth: 2 },
  allDayRowFull: { paddingTop: spacing.xs, paddingBottom: 6 },
  allDayCell: { flex: 1, minWidth: 0, paddingHorizontal: 2, gap: 2 },
  // The task chip's line: its square, 3dp, then the count in its 9.5dp type at the count's weight.
  bandTasks: {
    minHeight: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  bandTasksText: { flexShrink: 1, fontSize: 9.5, lineHeight: 14, fontWeight: '800' },
  // A timed task's mark (#531): the band chip's line on a scrap of stock, as wide as it needs. Its
  // height is set where it is drawn, from Text Size (#533).
  gridTask: {
    position: 'absolute',
    maxWidth: '100%',
    paddingHorizontal: 2,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  allDayChip: {
    minHeight: 18,
    paddingHorizontal: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    overflow: 'hidden',
  },
  allDayTitle: { flexShrink: 1, fontSize: 9.5, lineHeight: 15, fontWeight: '800' },
  // The person's own events: the column less its lanes (#470).
  own: { position: 'absolute', top: 0, bottom: 0, pointerEvents: 'box-none' },
  lane: { position: 'absolute', top: 0, bottom: 0, pointerEvents: 'box-none' },
  // A rod's slot is its target and its ground when pressed; the rod is drawn inside it.
  trackSlot: { position: 'absolute', flexDirection: 'row' },
  trackSlotBare: { justifyContent: 'center' },
  trackSlotTitled: { gap: spacing.xs, paddingLeft: 2 },
  rod: { width: TRACK_ROD, alignSelf: 'stretch', opacity: 0.5 },
  trackTitle: { flexShrink: 1, fontSize: 10.5, lineHeight: BLOCK_LINE, fontWeight: '700' },
  scrollContent: { flexGrow: 1 },
  body: { flexDirection: 'row' },
  hourLabel: { position: 'absolute', left: 4, fontSize: 10, lineHeight: 12, fontWeight: '700' },
  nowPill: {
    position: 'absolute',
    left: 0,
    width: NOW_PILL_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nowPillText: { fontSize: 9.5, lineHeight: 12, fontWeight: '800' },
  column: { flex: 1, minWidth: 0 },
  hourLine: { position: 'absolute', left: 0, right: 0, height: 1 },
  dayRule: { position: 'absolute', top: 0, bottom: 0, left: 0, width: DAY_RULE },
  outsideDay: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  block: {
    position: 'absolute',
    overflow: 'hidden',
    paddingLeft: 4,
    paddingRight: 3,
    paddingTop: 3,
  },
  // A screen's two layers, drawn first so they sit behind the type.
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  // The comps' event type: a 10.5dp heavy title over a 9.5dp time.
  blockTitle: { fontSize: 10.5, lineHeight: BLOCK_LINE, fontWeight: '800', letterSpacing: -0.2 },
  blockTime: { fontSize: 9.5, lineHeight: BLOCK_LINE, fontWeight: '600' },
  blockCount: { marginTop: 2 },
  blockWarning: { fontSize: 9.5, lineHeight: BLOCK_LINE, fontWeight: '800' },
  // Under the events and the lanes, and never a target (#471).
  notFree: {
    position: 'absolute',
    left: 0,
    right: 0,
    pointerEvents: 'none',
    justifyContent: 'flex-start',
    paddingHorizontal: 4,
    paddingTop: 1,
    overflow: 'hidden',
  },
  notFreeFoot: { justifyContent: 'flex-end', paddingTop: 0, paddingBottom: 1 },
  notFreeLabel: { fontSize: 9.5, lineHeight: 12, fontWeight: '700' },
  // The title and its tasks' mark on one line (#497): the mark at the end, the title giving way.
  blockTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
  },
  shrinks: { flexShrink: 1 },
  words: { flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' },
  // A title wider than its block is cut at the block's edge, as a print is trimmed, rather than
  // broken mid-word or ellipsised: the comp's `Chemis` over `lab`. The web target takes the
  // words whole; a phone breaks a word that cannot fit a line by itself. A one-line title there
  // is set with an ellipsis unless told otherwise.
  clipped: Platform.select({
    web: { overflowWrap: 'normal', wordBreak: 'normal', textOverflow: 'clip' } as TextStyle,
    default: {},
  }),
  nowLine: { position: 'absolute', left: 0, right: 0, height: NOW_LINE },
});
