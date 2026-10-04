import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing, typography } from '../tokens';
import type { Palette } from '../tokens';
import { clampToColumn, hitColumn, slotStartMinute } from './time-grid-hit';
import { clockFormat } from './clock';
import { SLOT_MINUTES } from './event-draft';
import type { GridEvent } from './month-grid';
import type { GestureResponderEvent, ViewStyle } from 'react-native';
import { tagged } from './tags';
import { slackIntervals } from './time-grid';
import { OVERLAY_ROD, OverlayMark } from './OverlayMark';
import { TaskChip, TaskCount, tasksSpoken } from './TaskChip';
import type { GridTask } from './tasks';
import type { TimeGrid, TimeGridColumn, TimeGridHourRow, TimeGridPlacement } from './time-grid';
import type { ColumnLanes } from './time-grid-hit';

/**
 * Minutes of local day per dp. One hour is `HOUR_HEIGHT` tall on every column.
 *
 * 72 is chosen against the quarter-hour, which is the slot a booking day is cut into: a 15-minute
 * event is then exactly 18dp, which is one line of caption text plus its border and padding. A
 * denser grid clips the label of every slot on a 40-appointment day; a looser one wastes the
 * screen. FR-15's density control moves this later — it is not a free number now.
 */
const HOUR_HEIGHT = 72;
const MINUTE_HEIGHT = HOUR_HEIGHT / 60;
/**
 * Wide enough for the widest thing in it — **and that is no longer the clock**.
 *
 * It was 56, then 60, both sized against a bold `12:00 AM`, and there is no such reading any
 * more: `clock.ts` sets every time in this product from `00:00` to `23:59`, five glyphs whose
 * bold reading is around 32dp. On that measure alone the gutter could come back to 44 and give
 * 16dp to the columns, which is worth having on a 320dp week where a column is 37dp wide.
 *
 * It stays at 60 because the gutter has a **second** tenant that outgrew the first: `ALL-DAY`,
 * set in tracked caps in the band above the grid, is about 52dp at the caption size. Narrowing
 * to the clock truncates it to `ALL-…`, which is the one label in the gutter that names a whole
 * row rather than a single line. The world's rule is unchanged — size the gutter against the
 * heaviest thing in it — the heaviest thing simply changed, and the number happens not to.
 */
export const GUTTER_WIDTH = 60;
/**
 * The band's gutter label, with a zero-width space after the hyphen. iOS breaks there on its own;
 * Android's line breaker does not, and set `ALL-D` / `AY` at 1.3× until the break was named.
 */
const ALL_DAY_LABEL = 'All-\u200Bday';
/**
 * A five-minute event is 6dp of real estate, so blocks have a floor: one line of caption text
 * inside its border and padding. It is exactly a quarter-hour at `HOUR_HEIGHT`, so a run of
 * quarter-hour slots tiles against its neighbours instead of overlapping them.
 */
const MIN_BLOCK_HEIGHT = typography.caption.lineHeight + 4;
/** What a block's own chrome takes from its height: the 3dp top edge and 1dp padding each end. */
const BLOCK_CHROME = 5;
/** Minutes either side of the current-time reading in which an hour label would overlap it. */
const HOUR_LABEL_CLEARANCE = 20;
/** Where the view opens when the current time is not on screen (FR-15 makes this a setting). */
const WORKING_DAY_START_MINUTE = 8 * 60;
/** Lead-in above the anchor, so the current time does not sit flush against the top edge. */
const ANCHOR_LEAD_MINUTES = 30;
/** Hours between the heavier rails. The board stays countable in blocks without being read. */
const RULE_BLOCK_HOURS = 6;
/** The node where the now cord anchors into the gutter, and the collar around today's date. */
const NODE = 8;
/**
 * The shortest gap between two appointments that is drawn as cord.
 *
 * Below this the line is shorter than the nodes at its ends and reads as a smudge rather than as
 * a member — and a fifteen-minute turnaround is not the free time anybody is looking for.
 */
const MIN_SLACK_MINUTES = 30;
/** The disc at each end of a cord, where it anchors to the appointment it holds. */
const SLACK_NODE = 4;
/** How present the cord is against the bench. It states the structure; it does not compete. */
const SLACK_ALPHA = 0.45;
/** Below this column width an event block has room for its title or its times, not both. */
const RANGE_MIN_WIDTH = 96;
/** Columns at or below which the today cell has room for the word as well as the collar. */
const TODAY_LABEL_MAX_COLUMNS = 3;
/** The cord down today's leading edge, where every other column carries a hairline. */
const TODAY_EDGE = 2;
/**
 * The minimum touch target PRODUCT.md commits to, expressed on the grid's own minute scale.
 *
 * A quarter-hour is 18dp here, so a block cannot be its own target without drawing 15 minutes as
 * though they were 37. The block keeps its true height and the *target* grows instead — see
 * `time-grid-hit.ts`, which owns the resolution and the ambiguity it creates.
 */
const MIN_TOUCH_MINUTES = MIN_TARGET / MINUTE_HEIGHT;
const MIN_BLOCK_MINUTES = MIN_BLOCK_HEIGHT / MINUTE_HEIGHT;
/**
 * An overlay's mark (D-3, #470): a rod in its colour, rounded at both ends. The person's own events
 * are tinted plates with a top edge; an overlay's are rods, so the two are told apart by shape and
 * never by colour alone (NFR-6). A rod has nothing set on it, which is the one place a calendar
 * colour may fill a shape (The Borrowed Colour Rule's swatch).
 */
const TRACK_ROD = OVERLAY_ROD;
/** A lane with no room for titles: the rod and a hair either side. */
const TRACK_LANE = 8;
/** All the lanes together take at most this share of a column: the person's own keep the most. */
const TRACKS_SHARE = 0.4;
/** A lane wide enough to title its rods is at least this wide, and never wider than the next. */
const TRACK_TITLED_MIN = 56;
const TRACK_TITLED_MAX = 96;
/** How far past a lane's edges a touch on open grid is taken as maybe meaning one of its rods. */
const TRACK_REACH = spacing.sm;
/** The shortest rod drawn: a five-minute lesson is still a rod, not a dot. */
const MIN_ROD_HEIGHT = TRACK_ROD * 2;

export interface TimeGridViewProps {
  grid: TimeGrid;
  /** `YYYY-MM-DD` in the viewer's zone. Marked with a label, never colour alone (NFR-6). */
  todayKey?: string;
  /**
   * Minutes since local midnight of the current time, when it falls inside `todayKey`'s column.
   * Drives the now rail, the sweep, and where the view opens.
   */
  nowMinute?: number;
  /** BCP 47 tag for headers and clock labels. Defaults to the platform locale. */
  locale?: string;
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
   * A column's header was pressed: open that day on its own.
   *
   * The month view already teaches that pressing a date opens it (The Cell Is The Target Rule),
   * and a week whose headers ignored that taught the opposite one screen later — the
   * inconsistency the device pass of 2026-09-09 found. Offered only where it means something:
   * a single-column grid **is** the day view, so its header is left inert rather than made a
   * target that does nothing.
   */
  onSelectDay?: (column: TimeGridColumn) => void;
  /** A task chip in the all-day band was pressed: open the task sheet (#467). */
  onSelectTask?: (task: GridTask) => void;
}

/**
 * The day and week views (FR-4): the drawn half of `buildTimeGrid`, as a standing structure.
 *
 * It renders what the grid decided and makes no time decisions of its own. Everything is
 * positioned on the grid's own minute scale, so a DST day is genuinely shorter or longer than
 * its neighbours rather than being stretched to match them — the area below a short day is
 * drawn as out-of-day rather than left as empty grid the user could mistake for free time.
 *
 * Hour labels in the gutter come from the first column. Across a DST boundary the later columns
 * carry their own hour rails, which is why the rails are drawn per column and not once behind
 * all of them.
 */
export function TimeGridView({
  grid,
  todayKey,
  nowMinute,
  locale,
  onSelectDay,
  onSelectSlot,
  onSelectEvents,
  onSelectTask,
}: TimeGridViewProps) {
  const colour = useColour();
  const scroller = useRef<ScrollView>(null);
  // Every column is the same width, so one measurement serves all of them. It is needed to turn
  // a touch's x into a lane: overlapping events are drawn side by side, and a touch in one lane
  // cannot have meant an event in another.
  const [columnWidth, setColumnWidth] = useState(0);
  // One caption line at the OS font scale: how many lines a block has room for (#467).
  const { fontScale } = useWindowDimensions();
  const lineHeight = typography.caption.lineHeight * fontScale;
  const columns = grid.columns;
  const lanes = trackLanes(columnWidth, grid.tracks.length);
  const bodyMinutes = Math.max(...columns.map((column) => column.lengthMinutes));
  // A task is a point in time and never takes space on the grid, so every due task goes in the
  // band (#467): a day with only tasks on it still opens the band.
  const hasAllDay = columns.some((column) => column.allDay.length > 0 || column.tasks.length > 0);

  const clock = useMemo(() => clockFormat(locale, grid.timeZone), [locale, grid.timeZone]);

  const anchorMinute = initialScrollMinute(nowMinute);
  const todayColumn = columns.find((column) => column.key === todayKey);
  // An hour label this close to the current-time reading would be drawn through it; the
  // reading is the one the user asked for, so the hour it lands on gives way.
  const clearOfNow = (row: TimeGridHourRow): boolean =>
    nowMinute === undefined || Math.abs(row.offsetMinute - nowMinute) > HOUR_LABEL_CLEARANCE;
  // The rail's own clock reading, from the column it sits in — never `Date.now()`, which would
  // disagree with the rail by however long the screen has been open.
  const nowLabel =
    todayColumn && nowMinute !== undefined
      ? clock.format(new Date(todayColumn.startMs + nowMinute * 60_000))
      : undefined;

  useEffect(() => {
    // jsdom has no scroll implementation, and the component tests run there (NFR-1's device
    // pass is where scrolling is actually verified). Positioning is best-effort by design.
    scroller.current?.scrollTo({ y: anchorMinute * MINUTE_HEIGHT, animated: false });
  }, [anchorMinute]);

  return (
    <View style={[styles.container, { backgroundColor: colour.background }]}>
      {/* The bench the structure stands on: a raised surface closed by one rod. The days are
          named on it, and the only mark it carries is the collar around today. */}
      <View
        style={[
          styles.headerRow,
          { borderBottomColor: colour.borderStrong, backgroundColor: colour.surface },
        ]}
      >
        <View style={styles.gutter} />
        {columns.map((column) => (
          <ColumnHeader
            key={column.key}
            column={column}
            isToday={column.key === todayKey}
            withLabel={columns.length <= TODAY_LABEL_MAX_COLUMNS}
            colour={colour}
            locale={locale}
            onPress={
              onSelectDay === undefined || columns.length <= 1
                ? undefined
                : () => onSelectDay(column)
            }
          />
        ))}
      </View>

      {hasAllDay ? (
        <View
          style={[
            styles.allDayRow,
            { borderBottomColor: colour.border, backgroundColor: colour.surface },
          ]}
        >
          <View style={[styles.gutter, styles.allDayGutter]}>
            {/* Two lines, not one: under font scaling the word outgrows the gutter, and it breaks
                at its hyphen rather than truncating to `ALL-D…` or widening every column. */}
            <Text variant="caption" tone="muted" caps numberOfLines={2} style={styles.allDayLabel}>
              {ALL_DAY_LABEL}
            </Text>
          </View>
          {columns.map((column) => (
            <View
              key={column.key}
              style={[styles.allDayCell, leadingEdge(column.key === todayKey, colour)]}
            >
              {column.allDay.map((event) => (
                <AllDayChip
                  key={event.id}
                  event={event}
                  colour={colour}
                  onPress={onSelectEvents === undefined ? undefined : () => onSelectEvents([event])}
                />
              ))}
              {/* A day's bookings first, then what is due, as in a month cell (owner, 2026-10-03,
                  #467): date-only tasks, then timed ones with the time in front. A narrow column
                  leaves the time out, as a narrow block leaves out its range: at seven columns on
                  a phone `15:00` would take the whole chip and the title none of it. The time is
                  still in the chip's name and on the sheet it opens. */}
              {column.tasks.map((task) => (
                <TaskChip
                  key={task.id}
                  task={task}
                  time={task.allDay ? undefined : clock.format(new Date(task.dueMs!))}
                  showTime={columnWidth === 0 || columnWidth >= RANGE_MIN_WIDTH}
                  onPress={onSelectTask === undefined ? undefined : () => onSelectTask(task)}
                />
              ))}
            </View>
          ))}
        </View>
      ) : null}

      {/* No scroll indicator: on the web target a classic scrollbar is laid *inside* the
          scroller, which narrows the body by ~15dp while the header band above it keeps the full
          width — seven columns then sit a column-width out of step with the seven dates naming
          them. The grid is paged and anchored rather than browsed, so the bar was never carrying
          information. */}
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
            {(columns[0]?.hours ?? []).filter(clearOfNow).map((row) => (
              <Text
                key={row.offsetMinute}
                variant="caption"
                tone="muted"
                numeric
                numberOfLines={1}
                style={[styles.hourLabel, { top: labelTop(row.offsetMinute) }]}
              >
                {clock.format(
                  new Date((columns[0] as TimeGridColumn).startMs + row.offsetMinute * 60_000),
                )}
              </Text>
            ))}
            {nowLabel === undefined ? null : (
              <Text
                variant="caption"
                tone="accent"
                numeric
                numberOfLines={1}
                style={[
                  styles.nowLabel,
                  { top: labelTop(nowMinute as number), backgroundColor: colour.background },
                ]}
              >
                {nowLabel}
              </Text>
            )}
          </View>

          {columns.map((column) => {
            const isToday = column.key === todayKey;
            return (
              // `accessible={false}` keeps the column from collapsing into a single
              // screen-reader node: the blocks inside it are the things worth reaching, and each
              // one is its own button. This Pressable exists for *pointer* geometry only —
              // resolving a touch that landed near a block, or on open grid.
              <Pressable
                key={column.key}
                accessible={false}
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
                style={[styles.column, leadingEdge(isToday, colour)]}
              >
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

                {/* The person's own events, in what the lanes leave of the column (#470): an
                    overlay never narrows them, so a school day of seven lessons beside a week
                    of meetings costs the meetings a few dp rather than half their width. */}
                <View style={[styles.own, { right: lanes.lane * grid.tracks.length }]}>
                  {/* The cord: what holds two appointments apart. It is drawn before the blocks
                      so a member always sits over its own cord ends rather than under them. It
                      is the person's own free time, so an overlay's events never break it. */}
                  {slackIntervals(column.timed)
                    .filter((slack) => slack.endMinute - slack.startMinute >= MIN_SLACK_MINUTES)
                    .map((slack) => (
                      <SlackCord key={`slack-${slack.startMinute}`} slack={slack} colour={colour} />
                    ))}

                  {column.timed.map((placement) => (
                    <EventBlock
                      key={placement.event.id}
                      placement={placement}
                      clock={clock}
                      colour={colour}
                      narrow={lanes.ownWidth > 0 && lanes.ownWidth < RANGE_MIN_WIDTH}
                      lineHeight={lineHeight}
                      onPress={
                        onSelectEvents === undefined
                          ? undefined
                          : () => onSelectEvents([placement.event])
                      }
                    />
                  ))}
                </View>

                {/* One lane per overlay at the trailing edge, in the same place in every column,
                    so a track reads down the week as one thing. */}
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
                        titled={lanes.titled}
                        lineHeight={lineHeight}
                        onPress={
                          onSelectEvents === undefined
                            ? undefined
                            : () => onSelectEvents([placement.event])
                        }
                      />
                    ))}
                  </View>
                ))}

                {/* The block rules are drawn *after* the events, in their own token: on a
                    40-appointment day the fills cover every hairline, and a board you cannot
                    find an hour on is the state that most needed the hours. */}
                {column.hours
                  .filter((row) => row.hour % RULE_BLOCK_HOURS === 0)
                  .map((row) => (
                    <View
                      key={`rule-${row.offsetMinute}`}
                      pointerEvents="none"
                      style={[
                        styles.hourLine,
                        styles.hourLineStrong,
                        {
                          top: row.offsetMinute * MINUTE_HEIGHT,
                          backgroundColor: colour.borderStrong,
                        },
                      ]}
                    />
                  ))}

                {isToday && nowLabel !== undefined ? (
                  <NowRail minute={nowMinute as number} label={nowLabel} colour={colour} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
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

/**
 * The rule down a column's leading edge — **the same rule in all three bands**.
 *
 * The bench, the all-day band and the grid are three stacked rows of the same seven columns, and
 * a person reads them as one column each. They were not drawn that way: the header carried a
 * neutral hairline on every cell including today's, the all-day band carried nothing at all
 * except on today, and only the body drew today's 2dp cord. So the line down a day broke twice
 * on its way from the date to the grid, and today's broke by changing weight halfway.
 *
 * One function now answers "what rule does this column's leading edge carry", and all three
 * bands ask it. A column is a hairline in `border`; today is the cord, 2dp of `accent`, which is
 * what marks the day where a ground would have made it a field (`tokens.ts`, rule 2).
 */
function leadingEdge(isToday: boolean, colour: Palette): ViewStyle {
  return isToday
    ? { borderLeftWidth: TODAY_EDGE, borderLeftColor: colour.accent }
    : { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colour.border };
}

/**
 * Where a gutter reading's box starts, in dp down the body.
 *
 * A reading is centred on the rail it names, which for midnight would put half of it above the
 * top of the body — over the day headers, which is the one thing in the gutter that is not the
 * gutter's to draw on. The hour a day begins on gives up its centring and sits flush instead:
 * its rail is the edge of the day, and no label can straddle an edge.
 */
function labelTop(offsetMinute: number): number {
  return Math.max(0, offsetMinute * MINUTE_HEIGHT - typography.caption.lineHeight / 2);
}

/**
 * Where the grid opens: on the current time when it is on screen, otherwise on the start of the
 * working day. Anchoring on midnight would open every view on empty night.
 *
 * The offset is then backed off to the whole hour **and half a line above it**, so the first
 * reading in the gutter is whole rather than sliced by the header rule. A view that opens on a
 * half-cut hour is the same complaint as a midnight reading drawn over the day headers — it is
 * just further down the day — and the only frame a person is guaranteed to see is this one.
 */
export function initialScrollMinute(nowMinute?: number): number {
  const anchor = (nowMinute ?? WORKING_DAY_START_MINUTE) - ANCHOR_LEAD_MINUTES;
  const hour = Math.floor(anchor / 60) * 60;
  return Math.max(0, hour - typography.caption.lineHeight / 2 / MINUTE_HEIGHT);
}

interface NowRailProps {
  minute: number;
  label: string;
  colour: Palette;
}

/**
 * Now: the cord, drawn across the day at the current minute and anchored at a node.
 *
 * It is a line and not a field, which is the whole distinction between the two blues in this
 * system — a loaded member is a plate you press, and the cord is tension you read. The node is
 * where it anchors into the gutter, the same disc the today collar is cut from.
 *
 * There is **no continuous animation**, deliberately. The rail steps each minute and nothing
 * else on the board moves; this world's motion is the give a member has under load, and that
 * lives on the controls, where a press asked for it.
 */
function NowRail({ minute, label, colour }: NowRailProps) {
  return (
    <View
      accessibilityLabel={`Now, ${label}`}
      style={[styles.nowRail, { top: minute * MINUTE_HEIGHT }]}
    >
      <View style={[styles.nowNode, { backgroundColor: colour.accent }]} />
      <View style={[styles.nowLine, { backgroundColor: colour.accent }]} />
    </View>
  );
}

interface ColumnHeaderProps {
  column: TimeGridColumn;
  isToday: boolean;
  /** Whether the columns are wide enough for today to be named as well as collared. */
  withLabel: boolean;
  colour: Palette;
  locale?: string;
  /** Opens this day. Absent on a grid that is already one day, where it would do nothing. */
  onPress?: () => void;
}

/**
 * A day, named on the bench — and today, held in a **node collar**.
 *
 * The collar is a **ring**, not a filled disc: the cord loops through a collar, and a solid blue
 * chip would be a third fill in a world whose one rule is that the blue is never a ground — as
 * well as being the marker every stock calendar draws. It is a *shape* difference and not only a
 * colour one, which matters at seven columns on a 320dp phone, where a cell is barely 37dp wide
 * and the word TODAY set in tracked caps does not fit. So the ring carries today at every width,
 * the word is added back wherever there is room for it, and the accessible name says it in every
 * case — the three channels NFR-6 asks for, none of which is colour on its own.
 */
function ColumnHeader({ column, isToday, withLabel, colour, locale, onPress }: ColumnHeaderProps) {
  // Civil fields formatted in UTC: the weekday is already decided, and a zone here could only
  // move it by a day.
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(column.year, column.month - 1, column.day)),
  );

  /**
   * **The pressed ground is `surfaceMuted`, and the month view's inset rule is deliberately not
   * reused here.**
   *
   * `MonthView` states a press as a rule rather than a ground *because its cell already carries
   * three grounds* — `surface`, `surfaceMuted` and today's own treatment — so a pressed ground
   * would have needed a fourth and a fifth. This cell carries exactly one: the header band's
   * `surface`, and today has no ground at all (The No Tint Behind Today Rule). A second ground
   * is unambiguous here, and it is the same one an unchosen `AlertList` row already takes under
   * a finger, so it is an established treatment rather than a new one.
   *
   * An inset rule would also be the wrong mark on this cell. At seven columns on a 390dp phone
   * it is ~47dp wide and already carries today's 2dp accent cord down its leading edge and the
   * collar ring around its date; a box drawn inside that would collide with both, and boxes are
   * not how this world divides anything.
   */
  const content = (
    <>
      <Text variant="caption" tone="muted" caps numberOfLines={1}>
        {weekday}
      </Text>
      <View
        testID={isToday ? 'today-collar' : undefined}
        style={[styles.collar, isToday && { borderColor: colour.accent }]}
      >
        <Text variant="heading" tone={isToday ? 'accent' : 'default'} numeric numberOfLines={1}>
          {column.day}
        </Text>
      </View>
      {isToday && withLabel ? (
        <Text variant="caption" tone="accent" caps numberOfLines={1} style={styles.headerToday}>
          Today
        </Text>
      ) : null}
    </>
  );

  const name = headerLabel(column, weekday, isToday);

  // Inert on a grid that is already one day. A target that does nothing is worse than no target:
  // it invites the press and then answers it with silence.
  if (onPress === undefined) {
    return (
      <View style={[styles.headerCell, leadingEdge(isToday, colour)]} accessibilityLabel={name}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      style={({ pressed }) => [
        styles.headerCell,
        leadingEdge(isToday, colour),
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      {content}
    </Pressable>
  );
}

interface SlackCordProps {
  slack: { startMinute: number; endMinute: number };
  colour: Palette;
}

/**
 * The free time between two appointments, drawn as the member it is.
 *
 * This is the one idea the world is built on: a day is appointments held apart by the time
 * between them, so the gaps are structure rather than background. A calendar that draws only
 * what is booked has drawn the rods and left out what holds them up.
 *
 * It carries no reading of its own. Putting a duration on every gap is a different feature —
 * FR/D-4's true free time, which is a product surface with its own rules — and a board that
 * labels every empty stretch is a board nobody can scan.
 */
function SlackCord({ slack, colour }: SlackCordProps) {
  const top = slack.startMinute * MINUTE_HEIGHT;
  const height = (slack.endMinute - slack.startMinute) * MINUTE_HEIGHT;
  const ink = tint(colour.borderStrong, SLACK_ALPHA, colour);

  return (
    <View aria-hidden testID="slack-cord" style={[styles.slack, { top, height }]}>
      <View style={[styles.slackNode, { backgroundColor: ink }]} />
      <View style={[styles.slackLine, { backgroundColor: ink }]} />
      <View style={[styles.slackNode, { backgroundColor: ink }]} />
    </View>
  );
}

interface EventBlockProps {
  placement: TimeGridPlacement;
  clock: Intl.DateTimeFormat;
  colour: Palette;
  /** A column too narrow for a title and a time range to both be readable. */
  narrow: boolean;
  /** One caption line at the OS font scale. */
  lineHeight: number;
  onPress?: () => void;
}

/**
 * A block is a button when there is somewhere for it to lead.
 *
 * The direct hit is handled here rather than by the column's geometry, because a touch that
 * actually landed on the drawn block is never ambiguous — it can only have meant this event.
 * The column's 44dp band exists for the touches that land *near* a block, which is where a
 * quarter-hour needs help.
 *
 * This is also what makes the grid reachable without a pointer: each block is its own labelled
 * button, so a screen reader and a keyboard get the events themselves rather than one large
 * region whose geometry they cannot see.
 */
function EventBlock({ placement, clock, colour, narrow, lineHeight, onPress }: EventBlockProps) {
  const { event, startMinute, endMinute, continuesBefore, continuesAfter } = placement;
  const height = Math.max(MIN_BLOCK_HEIGHT, (endMinute - startMinute) * MINUTE_HEIGHT);
  const width = 100 / placement.columnCount;
  const range = `${clock.format(new Date(event.startMs))} – ${clock.format(new Date(event.endMs))}`;
  const tasks = event.tasks ?? [];
  const layout = blockLayout(
    Math.floor((height - BLOCK_CHROME) / lineHeight),
    tasks.length,
    narrow,
  );

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={blockLabel(placement, range)}
      disabled={onPress === undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.block,
        {
          top: startMinute * MINUTE_HEIGHT,
          height,
          left: `${placement.column * width}%`,
          width: `${width}%`,
          // Pressed deepens the same tint rather than introducing a colour: the block's identity
          // is its calendar, and a press is that identity stated harder for a moment.
          backgroundColor: tint(event.colour, pressed ? 0.3 : 0.16, colour),
        },
        // The event starts at its top edge, so that is where its calendar's colour is stated at
        // full strength. A block clipped by midnight loses the edge and the radius, which is how
        // a continuing event reads as continuing rather than as one that begins at 00:00.
        continuesBefore ? styles.blockOpenTop : { borderTopWidth: 3, borderTopColor: event.colour },
        continuesAfter && styles.blockOpenBottom,
      ]}
    >
      {/* A 43dp column fits about five characters, so on a seven-day week the title takes the
          second line rather than spending it on a time range that truncates to "03:00…". The
          range is on the block's accessible name either way, and the grid behind it is drawn on
          the minute the event actually starts. */}
      {layout.inline ? (
        // No line beyond the title (#497): its tasks are marked at the line's end, the title
        // giving way. A narrow column has room only for the square, which still says open or done.
        <View style={styles.blockTitleLine}>
          <Text variant="caption" numberOfLines={1} style={styles.blockTitleShrinks}>
            {event.title}
          </Text>
          <TaskCount tasks={tasks} markOnly={narrow} />
        </View>
      ) : (
        <Text variant="caption" numberOfLines={layout.titleLines} style={styles.blockTitle}>
          {event.title}
        </Text>
      )}
      {layout.range ? (
        <Text variant="caption" tone="muted" numeric numberOfLines={1}>
          {range}
        </Text>
      ) : null}
      {/* The event's own tasks (#467): listed where the block has the lines, the rest counted,
          and only the open count where it has one line to spare. Lines, never targets — the
          block is the target, and the editor it opens is where they are ticked. */}
      {tasks.slice(0, layout.listed).map((task) => (
        <TaskChip key={task.id} task={task} />
      ))}
      {layout.more > 0 ? (
        <Text variant="caption" tone="muted" numeric numberOfLines={1}>
          {`+${layout.more} more`}
        </Text>
      ) : null}
      {layout.count ? <TaskCount tasks={tasks} /> : null}
    </Pressable>
  );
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

interface TrackRodProps {
  placement: TimeGridPlacement;
  clock: Intl.DateTimeFormat;
  colour: Palette;
  titled: boolean;
  /** One caption line at the OS font scale. */
  lineHeight: number;
  onPress?: () => void;
}

/**
 * One of an overlay's events, in its lane: the rod, and its title beside it where the lane is
 * wide enough (D-3, #470).
 *
 * **A rod, not a plate.** The person's own events are tinted plates with a 3dp top edge; a rod is
 * rounded at both ends and carries no tint, so mine and theirs differ in shape before they differ
 * in colour, and in greyscale too (NFR-6). The title sits on the bench beside it in caption ink,
 * never on the colour. A rod cut by midnight loses its rounding at the cut, as a block loses its
 * edge.
 *
 * It is a button like a block, for the same reason: a touch on the drawn rod can only have meant
 * it, and a screen reader reaches each lesson by name — the overlay's, then the event's.
 */
function TrackRod({ placement, clock, colour, titled, lineHeight, onPress }: TrackRodProps) {
  const { event, startMinute, endMinute, continuesBefore, continuesAfter } = placement;
  const height = Math.max(MIN_ROD_HEIGHT, (endMinute - startMinute) * MINUTE_HEIGHT);
  const width = 100 / placement.columnCount;
  const range = `${clock.format(new Date(event.startMs))} – ${clock.format(new Date(event.endMs))}`;

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={`${event.overlay?.name ?? ''}: ${blockLabel(placement, range)}`}
      disabled={onPress === undefined}
      onPress={onPress}
      testID="track-rod"
      style={({ pressed }) => [
        styles.trackSlot,
        titled ? styles.trackSlotTitled : styles.trackSlotBare,
        {
          top: startMinute * MINUTE_HEIGHT,
          height,
          left: `${placement.column * width}%`,
          width: `${width}%`,
        },
        // Pressed is a ground behind the rod, the column header's own press: the rod is already
        // its colour at full strength and has nothing harder to say.
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      <View
        style={[
          styles.rod,
          { backgroundColor: event.colour },
          continuesBefore && styles.rodOpenTop,
          continuesAfter && styles.rodOpenBottom,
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
  onPress?: () => void;
}

/**
 * An all-day event in the band above the grid — **a button, like every other event on the board**.
 *
 * It was a plain `View`, so turning an event all-day moved it into the one place on the board it
 * could not be reached from: the block that opened the editor was gone and the chip that replaced
 * it took no touches, which made the All-day switch a one-way door out of the editor.
 *
 * The chip is the target and the cell around it is not — the reverse of the month view's rule
 * (`month-grid`'s cells open a day), because a cell here can hold several all-day events and
 * there is nothing else in the band for it to open. That costs the chip the 44dp floor: it is one
 * caption line, and growing it would push the grid a third of a screen down on any day carrying
 * two. It takes a comfortable 24dp instead and no `hitSlop`, since slop on stacked chips would
 * silently resolve between them — the ambiguity `time-grid-hit.ts` exists to *ask* about, in a
 * band with no room to ask.
 */
function AllDayChip({ event, colour, onPress }: AllDayChipProps) {
  const overlay = event.overlay;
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
        overlay === undefined
          ? {
              backgroundColor: tint(event.colour, pressed ? 0.3 : 0.16, colour),
              borderLeftColor: event.colour,
            }
          : // An overlay's (#470): no tint and a hairline ring, with the overlay's rod in front —
            // the track's own mark, so a holiday reads as somebody else's day, not a booking.
            [
              styles.allDayOverlay,
              { borderColor: colour.border },
              pressed && { backgroundColor: colour.surfaceMuted },
            ],
      ]}
    >
      {overlay === undefined ? null : <OverlayMark colour={event.colour} />}
      <Text variant="caption" numberOfLines={1} style={styles.allDayTitle}>
        {event.title}
      </Text>
      {/* One line, so an all-day event's tasks are only ever counted (#467). */}
      {event.tasks === undefined || event.tasks.length === 0 ? null : (
        <TaskCount tasks={event.tasks} />
      )}
    </Pressable>
  );
}

/** What a block draws: how many lines its title takes, and which of its tasks it lists or counts. */
export interface BlockLayout {
  titleLines: number;
  /** The time range, under the title. */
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
 * What a block of `lines` caption lines draws (#467). The title always comes first.
 *
 * - **A narrow column** has no room for a task's title: the event's tasks are its open count, on
 *   the title's second line or under a two-line title.
 * - **A wide one lists them**, which matters more than the range — the grid behind the block
 *   already says when it is. The range comes back once every task is listed; tasks that do not
 *   fit are counted on the last line, and a block with one line to spare counts them all.
 * - **A block with only the title's line**, narrow or wide, marks its tasks at that line's end
 *   (#497): a 30-minute event at a larger text size drew them nowhere at all.
 * - With no tasks, a block is what it was: the range under the title when there is a line for it,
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

function headerLabel(column: TimeGridColumn, weekday: string, isToday: boolean): string {
  return [column.key, weekday, isToday ? 'today' : null].filter(Boolean).join(', ');
}

function blockLabel(placement: TimeGridPlacement, range: string): string {
  return [
    placement.event.title,
    range,
    placement.continuesBefore ? 'continues from the previous day' : null,
    placement.continuesAfter ? 'continues into the next day' : null,
    tagged(placement.event.tags),
    tasksSpoken(placement.event.tasks),
  ]
    .filter(Boolean)
    .join(', ');
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * A calendar colour at low opacity, so an event block carries its calendar's identity while its
 * text stays on the token foreground. Over either board any hue at these alphas leaves the label
 * far above the 4.5:1 NFR-6 floor, which a filled block in an arbitrary calendar colour could
 * not promise — and it keeps the only saturated red on the board the one that means *now*.
 */
function tint(value: string, alpha: number, colour: Palette): string {
  if (!HEX.test(value)) return colour.surfaceMuted;
  const hex = value.slice(1);
  const full = hex.length === 3 ? hex.replace(/./g, (char) => char + char) : hex;
  const int = Number.parseInt(full, 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: 'row', borderBottomWidth: 2 },
  headerCell: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: spacing.xs },
  // The collar is sized from the type it holds rather than fixed, so it stays a collar and not a
  // clip when the OS font scale grows (PRODUCT.md commits to Dynamic Type).
  collar: {
    minWidth: typography.heading.lineHeight + spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    alignItems: 'center',
    // Held on every cell, transparent on all but today, so the date does not shift 2dp sideways
    // on the one day of the month that is marked.
    borderWidth: 2,
    borderColor: 'transparent',
  },

  headerToday: { fontWeight: '700' },
  gutter: { width: GUTTER_WIDTH },
  allDayRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  allDayGutter: { paddingVertical: spacing.xs, paddingRight: spacing.xs, alignItems: 'flex-end' },
  allDayLabel: { textAlign: 'right' },
  allDayCell: { flex: 1, minWidth: 0, padding: 2, gap: 2 },
  allDayChip: {
    borderRadius: radius.sm,
    borderLeftWidth: 1,
    paddingHorizontal: spacing.xs,
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  allDayTitle: { flexShrink: 1 },
  allDayOverlay: { borderWidth: StyleSheet.hairlineWidth, paddingLeft: spacing.xs / 2 },
  // The person's own events: the column less its lanes (#470).
  own: { position: 'absolute', top: 0, bottom: 0, left: 0, pointerEvents: 'box-none' },
  lane: { position: 'absolute', top: 0, bottom: 0, pointerEvents: 'box-none' },
  // A rod's slot is its target and its ground when pressed; the rod is drawn inside it.
  trackSlot: { position: 'absolute', flexDirection: 'row', borderRadius: radius.sm },
  trackSlotBare: { justifyContent: 'center' },
  trackSlotTitled: { gap: spacing.xs, paddingLeft: 2 },
  rod: { width: TRACK_ROD, borderRadius: radius.pill, alignSelf: 'stretch' },
  rodOpenTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  rodOpenBottom: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  trackTitle: { flexShrink: 1 },
  scrollContent: { flexGrow: 1 },
  body: { flexDirection: 'row' },
  hourLabel: { position: 'absolute', right: spacing.xs },
  nowLabel: { position: 'absolute', right: spacing.xs, paddingHorizontal: 2, fontWeight: '700' },
  column: { flex: 1, minWidth: 0 },
  hourLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  slack: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  slackNode: { width: SLACK_NODE, height: SLACK_NODE, borderRadius: SLACK_NODE / 2 },
  slackLine: { flex: 1, width: 1 },
  hourLineStrong: { height: 1 },
  outsideDay: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  // No all-round border: the leading edge is the only rule an event owns, and boxing every
  // block turned a booking day into a barcode.
  block: {
    position: 'absolute',
    overflow: 'hidden',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
  blockOpenTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTopWidth: 0 },
  blockOpenBottom: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  blockTitle: { fontWeight: typography.label.fontWeight },
  // The title and its tasks' mark on one line (#497): the mark at the end, the title giving way.
  blockTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
  },
  blockTitleShrinks: { fontWeight: typography.label.fontWeight, flexShrink: 1 },
  nowRail: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' },
  nowNode: { width: NODE, height: NODE, borderRadius: NODE / 2, marginLeft: -NODE / 2 },
  nowLine: { flex: 1, height: 2 },
});
