import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { useColour, useTheme } from '../theme';
import { blend, inkFor, radius, spacing, typography } from '../tokens';
import { isoWeekNumber, mondayIndex } from './month-grid';
import { OverlayMark } from './OverlayMark';
import { overlayDayLabel, overlayDayTitle } from './overlays';
import type { OverlayDay } from './overlays';
import { TaskChip } from './TaskChip';
import type { MonthDayCell, MonthGrid } from './month-grid';

/**
 * How much of a day a cell is allowed to show.
 *
 * `compact` fits the whole month on one screen and collapses the rest of a busy day into a
 * "+N more" line. `full` is FR-4's named requirement — a month that scrolls rather than
 * truncating, which SSD §4 records as one of the six recurring complaints about competitors.
 */
export type MonthDensity = 'compact' | 'full';

export interface MonthViewProps {
  grid: MonthGrid;
  /** `YYYY-MM-DD` in the viewer's zone. Rendered with a label, never colour alone (NFR-6). */
  todayKey?: string;
  /**
   * `compact` (the default) fits the month on one screen; `full` shows every event and scrolls.
   *
   * The mode is the view's, not the cell's: a month where some rows scrolled and others did not
   * would be six little lists rather than a month.
   */
  density?: MonthDensity;
  /**
   * A leading gutter of ISO week numbers (FR-15).
   *
   * Off by default, because a week number is a reading a person either counts in or does not,
   * and the ones who do not should not pay a column for it. The month is the only view that
   * gets one: its rows *are* weeks, where the year's 20dp cells have no room and the board
   * header already carries the range and the zone.
   */
  showWeekNumbers?: boolean;
  /** The day whose list is shown under a compact month: printed solid in key ink. */
  selectedKey?: string;
  /** BCP 47 tag for the weekday header. Defaults to the platform locale. */
  locale?: string;
  /**
   * A date was tapped. The whole cell is the target — a chip is one caption line inside a cell
   * barely taller than the 44dp minimum, so giving each chip its own band is the target conflict
   * `time-grid-hit.ts` exists to avoid, with none of the room that file has to solve it. The
   * cell opens the day; the day view is where an event is reached.
   */
  onSelectDay?: (day: MonthDayCell) => void;
}

/**
 * A static month, set as a board: tracked uppercase weekday labels over a ruled grid, day
 * numbers in tabular figures so the columns hold their place, and today on the poster tint.
 *
 * It renders what `buildMonthGrid` decided and makes no time-zone decisions of its own. Cells
 * are pressable when `onSelectDay` is given and inert when it is not, so the view stays usable
 * as a static month.
 */
export function MonthView({
  grid,
  todayKey,
  density = 'compact',
  showWeekNumbers = false,
  selectedKey,
  locale,
  onSelectDay,
}: MonthViewProps) {
  const colour = useColour();
  const { fontScale } = useWindowDimensions();
  const weekdayLabels = useMemo(
    () => weekdayNames(grid.weekStartsOn, locale),
    [grid.weekStartsOn, locale],
  );
  // What a reader hears for a day: `Thursday 1 October`, never its key, `2026-10-01` (#731).
  const spoken = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const full = density === 'full';

  // Which cell of a row carries its week number: the row's Monday, wherever the week start
  // happens to have put it.
  const monday = mondayIndex(grid.weekStartsOn);

  // A compact month divides the height it has between six rows; a full one is measured by its
  // contents and given a scroll to hold them. The rows are built once either way, because the
  // only difference between the two months is how tall a week is allowed to be.
  // A compact month prints only the weeks that hold its days, as the comp does: a sixth row of
  // the next month's dates only pushes the day list down.
  const shownWeeks = full
    ? grid.weeks
    : grid.weeks.filter((week) => week.some((day) => day.inDisplayedMonth));
  const weeks = shownWeeks.map((week) => (
    <View
      key={week[0]!.key}
      style={
        full ? styles.weekFull : [styles.weekDots, { height: WEEK_FURNITURE + disc(fontScale) }]
      }
    >
      {showWeekNumbers ? <WeekNumber day={week[monday]!} /> : null}
      {week.map((day) =>
        full ? (
          <DayCell
            key={day.key}
            day={day}
            date={spoken.format(Date.UTC(day.year, day.month - 1, day.day))}
            isToday={day.key === todayKey}
            maxEvents={Number.POSITIVE_INFINITY}
            onPress={onSelectDay === undefined ? undefined : () => onSelectDay(day)}
          />
        ) : (
          <DotCell
            key={day.key}
            day={day}
            date={spoken.format(Date.UTC(day.year, day.month - 1, day.day))}
            isToday={day.key === todayKey}
            isSelected={day.key === selectedKey}
            isPast={todayKey !== undefined && day.key < todayKey}
            overdue={
              todayKey !== undefined && day.key < todayKey && day.tasks.some((task) => !task.done)
            }
            onPress={onSelectDay === undefined ? undefined : () => onSelectDay(day)}
          />
        ),
      )}
    </View>
  ));

  return (
    <View style={styles.container}>
      <View style={[styles.weekdayRow, { borderBottomColor: colour.borderStrong }]}>
        {/* The gutter's own head. `WK` names the column the way every other label in this world
            names a thing — and it has to be named, or a second run of numbers beside the dates
            is just an unexplained one. */}
        {showWeekNumbers ? (
          <View style={styles.gutter}>
            <Text variant="caption" tone="muted" caps numberOfLines={1}>
              Wk
            </Text>
          </View>
        ) : null}
        {weekdayLabels.map((label) => (
          <View key={label} style={styles.weekdayCell}>
            <Text
              variant="caption"
              tone="faint"
              caps
              numberOfLines={1}
              maxScale={MAX_SCALE}
              style={styles.weekday}
            >
              {label}
            </Text>
          </View>
        ))}
      </View>

      {full ? (
        <ScrollView contentContainerStyle={styles.scroll}>{weeks}</ScrollView>
      ) : (
        <View style={styles.dotGrid}>{weeks}</View>
      )}
    </View>
  );
}

/**
 * One row's week number, in the gutter beside it.
 *
 * It sits **outside** the ruled grid — no border, no ground of its own — because it is a reading
 * about the row rather than a cell of it, and a bordered eighth column would make the month
 * eight days wide at a glance. Muted caption in tabular figures, the same treatment the hour
 * rail takes on the board: a rail is read when it is looked for and recedes when it is not.
 *
 * The number is drawn from the row's Monday whichever day the row starts on, which is what
 * `mondayIndex` is for, and its accessible name says the word the digits leave out.
 */
function WeekNumber({ day }: { day: MonthDayCell }) {
  const week = isoWeekNumber(day.year, day.month, day.day);

  return (
    <View style={styles.gutter}>
      <Text variant="caption" tone="muted" numeric accessibilityLabel={'Week ' + week}>
        {week}
      </Text>
    </View>
  );
}

interface DayCellProps {
  day: MonthDayCell;
  /** The day as a reader hears it: `Thursday 1 October`. */
  date: string;
  isToday: boolean;
  maxEvents: number;
  onPress?: () => void;
}

/**
 * One day of the grid, and the whole of it is the target.
 *
 * Pressed is stated as the board header's own device — a 2dp `borderStrong` rule — rather than
 * as a change of ground. The cell already has three grounds (`surface`, `surfaceMuted` outside
 * the month, `today`), and the recessed one has nowhere left to recede to, so a ground swap
 * would need a pressed value for each. The rule is one treatment that reads identically over all
 * three, leaves today's tint and its red number where they are, and is the depth device
 * DESIGN.md already commits to. It is drawn as an inset overlay rather than on the cell's own
 * border so the day number does not shift 2dp under the finger.
 */
function DayCell({ day, date, isToday, maxEvents, onPress }: DayCellProps) {
  const colour = useColour();
  const { fontScale } = useWindowDimensions();
  // The height the cell has for its lines, once measured. A compact month divides the screen
  // between six rows, so on a phone a cell holds fewer lines than `maxEvents` plus `+N more`;
  // drawing them anyway clipped the last line and the `+N more` with it, and whatever was counted
  // there vanished without trace (#467's finish review). Unmeasured — the first frame, or a test
  // with no layout — it is the cap alone.
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const compact = Number.isFinite(maxEvents);
  // Events first in a cell (owner, 2026-10-03, #467): a booking is what a month is read for, and a
  // day with three things due must not push its bookings behind the `+N more`. Tasks count like
  // events. Open tasks before done ones, so a scarce line goes to what is still to do. An overlay
  // is one line however much it holds that day, and comes last (#470): it is somebody else's
  // schedule, and a school's seven lessons must not push the person's own day behind `+N more`.
  const items = [
    ...day.events.map((event) => ({ kind: 'event' as const, event })),
    ...[...day.tasks.filter((task) => !task.done), ...day.tasks.filter((task) => task.done)].map(
      (task) => ({ kind: 'task' as const, task }),
    ),
    ...day.overlays.map((overlay) => ({ kind: 'overlay' as const, overlay })),
  ];
  const lineHeight = typography.caption.lineHeight * fontScale + LINE_GAP;
  const lines =
    compact && room !== null ? Math.floor((room.height + LINE_GAP) / lineHeight) : maxEvents + 1;
  const shown = items.slice(0, shownInCell(items.length, maxEvents, lines));
  const hidden = items.length - shown.length;
  // Where `+N more` does not fit on one line the count stands alone, so the line that says what
  // is hidden never ends in an ellipsis of its own. The cell's name says the counts in words.
  const countFits = room === null || room.width >= COUNT_MIN_WIDTH * fontScale;

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={cellLabel(day, date, isToday)}
      // The key for tests and tooling: the name a reader hears moves with the locale.
      testID={`day:${day.key}`}
      disabled={onPress === undefined}
      onPress={onPress}
      style={[
        styles.day,
        { borderColor: colour.border, backgroundColor: colour.surface },
        !day.inDisplayedMonth && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      {({ pressed }) => (
        <>
          <View style={styles.dayHeader}>
            {/* The same node collar the week board puts around today, so one device means today
                everywhere rather than one per view — and, like the week board's seven columns, a
                month cell is a seventh of the screen with no room beside it for the word, which
                clipped to "TODA…" when it was tried. The shape carries today, and the cell's
                accessible name says it. */}
            <View
              testID={isToday ? 'today-collar' : undefined}
              style={[styles.collar, isToday && { borderColor: colour.accent }]}
            >
              <Text
                variant="label"
                tone={isToday ? 'accent' : day.inDisplayedMonth ? 'default' : 'muted'}
                numeric
                // One line (#342): at 1.3× on Android, paging months left some dates measured a
                // hair narrow, and the second digit wrapped out of sight — 22 read as 2.
                numberOfLines={1}
              >
                {day.day}
              </Text>
            </View>
          </View>

          <View
            style={compact ? styles.lines : styles.linesFull}
            onLayout={compact ? (event) => setRoom(event.nativeEvent.layout) : undefined}
          >
            {shown.map((item) =>
              item.kind === 'task' ? (
                <TaskChip key={'t' + item.task.id} task={item.task} />
              ) : item.kind === 'overlay' ? (
                <OverlayLine key={'o' + item.overlay.overlay.id} day={item.overlay} />
              ) : (
                <View
                  key={'e' + item.event.id}
                  style={[styles.chip, { borderLeftColor: item.event.colour }]}
                >
                  <Text variant="caption" numberOfLines={1} style={styles.chipLabel}>
                    {item.event.title}
                  </Text>
                </View>
              ),
            )}

            {/* One line, counted as one: in a 37dp cell `more` wrapped under the number and the
                line the count was given became two. */}
            {hidden > 0 ? (
              <Text variant="caption" tone="muted" numeric numberOfLines={1}>
                {countFits ? `+${hidden} more` : `+${hidden}`}
              </Text>
            ) : null}
          </View>

          {pressed ? (
            <View style={[styles.pressRule, { borderColor: colour.borderStrong }]} />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * One overlay's day in a cell (#470): its rod, then the event's title where it has one thing that
 * day and the overlay's name and count where it has several — `Christmas Day`, `Gimnazija 7`.
 *
 * The count never yields to the name: a cell is a seventh of the screen, and `Gimn… 7` still says
 * how much of the day the school holds, where `Gimnazija…` would say nothing.
 */
interface DotCellProps {
  day: MonthDayCell;
  /** The day as a reader hears it: `Thursday 1 October`. */
  date: string;
  isToday: boolean;
  isSelected: boolean;
  /** A day before today: printed in grey, its dots dimmed. */
  isPast: boolean;
  /** An open task on it was due before today. */
  overdue: boolean;
  onPress?: () => void;
}

/** The most dots a cell prints. A day with more is still a day with a lot on, and says so. */
const MAX_DOTS = 5;

/**
 * A compact month's day, as the Month comp prints it (#507): the date in a 30dp disc, a row of up
 * to five overprinted dots in its events' inks, a small square in the corner when something is
 * still to do (red when it is late), and an overlay's day as a short bar along the bottom.
 *
 * Today's date is pink inside a pink ring; the selected day is printed solid in key ink. A day
 * outside the month or already past is grey, its dots dimmed. Every state is also in the cell's
 * name (NFR-6), and the whole cell is the target.
 */
function DotCell({ day, date, isToday, isSelected, isPast, overdue, onPress }: DotCellProps) {
  const { colour, scheme } = useTheme();
  const size = disc(useWindowDimensions().fontScale);
  const grey = !day.inDisplayedMonth || isPast;
  const open = day.tasks.some((task) => !task.done);
  const bar = day.inDisplayedMonth ? day.overlays[0] : undefined;

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={
        cellLabel(day, date, isToday) +
        (isSelected ? ', selected' : '') +
        (overdue ? ', overdue' : '')
      }
      testID={`day:${day.key}`}
      disabled={onPress === undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.dotCell,
        { borderBottomColor: colour.border },
        pressed && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      <View
        testID={isToday ? 'today-ring' : isSelected ? 'selected-day' : undefined}
        style={[
          styles.disc,
          { width: size, height: size },
          isSelected && { backgroundColor: colour.field },
          isToday && { borderColor: colour.accent },
        ]}
      >
        <Text
          variant="title"
          numeric
          numberOfLines={1}
          maxScale={MAX_SCALE}
          style={[
            styles.date,
            !day.inDisplayedMonth && styles.dateOut,
            {
              color: isSelected
                ? colour.onField
                : isToday
                  ? colour.accent
                  : grey
                    ? colour.textFaint
                    : colour.text,
            },
          ]}
        >
          {day.day}
        </Text>
      </View>
      <View style={styles.dots}>
        {day.events.slice(0, MAX_DOTS).map((event, index) => (
          <View
            key={event.id}
            testID="cell-dot"
            style={[
              styles.dot,
              index > 0 && styles.dotOverlap,
              {
                // A day gone by keeps its inks, only dimmed (#529): graphite on every past day
                // read as a month with no colour in it.
                backgroundColor: inkFor(event.colour, scheme),
                opacity: grey ? 0.45 : 1,
                mixBlendMode: blend[scheme],
              },
            ]}
          />
        ))}
      </View>
      {open ? (
        <View
          testID="cell-task"
          style={[styles.taskMark, { borderColor: overdue ? colour.danger : colour.text }]}
        />
      ) : null}
      {bar === undefined ? null : (
        <View
          style={[
            styles.overlayBar,
            {
              backgroundColor: inkFor(bar.overlay.colour, scheme),
              mixBlendMode: blend[scheme],
            },
          ]}
        />
      )}
    </Pressable>
  );
}

/**
 * The most the month's furniture — weekday names and the dates in their discs — grows with Text
 * Size (#533). Past it a two-digit date no longer fits a seventh of a phone, and was cut to `1…`.
 */
const MAX_SCALE = 1.4;

// A compact week's height less its disc: the cell's 5dp top, the dots under the disc and the
// task mark under those.
const WEEK_FURNITURE = 24;

/** The date's disc: its 22dp line at the capped scale, rounded up, and 4dp of air each side. */
function disc(fontScale: number): number {
  return Math.ceil(22 * Math.min(fontScale, MAX_SCALE)) + 8;
}

function OverlayLine({ day }: { day: OverlayDay }) {
  const count = day.events.length;
  return (
    <View style={styles.overlay}>
      <OverlayMark colour={day.overlay.colour} />
      <Text variant="caption" numberOfLines={1} style={styles.chipLabel}>
        {overlayDayTitle(day)}
      </Text>
      {count > 1 ? (
        <Text variant="caption" tone="muted" numeric numberOfLines={1} style={styles.overlayCount}>
          {String(count)}
        </Text>
      ) : null}
    </View>
  );
}

function cellLabel(day: MonthDayCell, date: string, isToday: boolean): string {
  const count = day.events.length;
  const events = count === 1 ? '1 event' : count + ' events';
  const due = day.tasks.length;
  const tasks = due === 0 ? null : due === 1 ? '1 task' : due + ' tasks';
  return [date, isToday ? 'today' : null, events, tasks, ...day.overlays.map(overlayDayLabel)]
    .filter(Boolean)
    .join(', ');
}

/** Short weekday names in the viewer's locale, rotated to the configured week start. */
function weekdayNames(weekStartsOn: number, locale?: string): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  // 2026-03-01 is a Sunday, which makes the offsets below read as weekday numbers.
  const sunday = Date.UTC(2026, 2, 1);
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(sunday + ((index + weekStartsOn) % 7) * 86_400_000)),
  );
}

/**
 * How many of a cell's items are drawn, given at most `cap` of them and room for `lines` lines.
 *
 * All of them when they fit; otherwise as many as leave a line for `+N more`, so what is not
 * drawn is always counted where it can be seen (FR-4, Principle 3). On a desktop a compact cell
 * has room for `cap` and the `+N more` under them; on a phone it may have room for three lines
 * in all, and then two items and the count is the honest reading.
 */
export function shownInCell(total: number, cap: number, lines: number): number {
  if (total <= Math.min(cap, lines)) return total;
  return Math.max(0, Math.min(cap, lines - 1));
}

/** The width `+99 more` takes in caption type, with a little air: below it the count stands alone. */
const COUNT_MIN_WIDTH = 50;

/** The gap between a cell's lines, which is the cell's own `gap`. */
const LINE_GAP = 2;

const styles = StyleSheet.create({
  // A compact cell's lines take what the date leaves, and are measured to decide how many fit.
  // `overflow: hidden` is the backstop for a font scale the estimate under-reads, never the plan.
  lines: { flex: 1, minHeight: 0, gap: LINE_GAP, overflow: 'hidden' },
  linesFull: { gap: LINE_GAP },
  // Sized from the type it holds, so the OS font scale grows the collar instead of clipping it.
  collar: {
    minWidth: typography.label.lineHeight + spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  container: {},
  // The comp's weekday names: 10dp heavy caps over the key plate's rule.
  weekdayRow: {
    flexDirection: 'row',
    paddingTop: 10,
    paddingBottom: spacing.xs,
    paddingHorizontal: 10,
    borderBottomWidth: 2,
  },
  weekday: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  dotGrid: { paddingHorizontal: 10, paddingTop: 2 },
  // Its height is `WEEK_FURNITURE` and the disc, set where the week is drawn: 54 at 1x.
  weekDots: { flexDirection: 'row' },
  dotCell: { flex: 1, minWidth: 0, alignItems: 'center', paddingTop: 5, borderBottomWidth: 1 },
  // 30 across at 1x; sized from Text Size where it is drawn (#533).
  disc: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    // Held on every day, transparent on all but today, so no date shifts when it is marked.
    borderWidth: 2.5,
    borderColor: 'transparent',
  },
  date: { fontSize: 17, lineHeight: 22, letterSpacing: -0.4 },
  // Faint and in the lighter cut, where a past day is faint at full weight: never faded, which took
  // it to 2.8:1 on black stock (#732).
  dateOut: { fontWeight: '500' },
  dots: { flexDirection: 'row', marginTop: 3, height: 8 },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  dotOverlap: { marginLeft: -2 },
  taskMark: { position: 'absolute', top: 6, right: 5, width: 7, height: 7, borderWidth: 1.5 },
  overlayBar: {
    position: 'absolute',
    bottom: 3,
    left: 8,
    right: 8,
    height: 3,
    opacity: 0.6,
  },
  // Sized for two tabular caption digits with air either side, and fixed rather than flexed:
  // the seven day columns divide what is left, so they stay equal to each other whether or not
  // the gutter is showing. `paddingTop` puts the number on the day numbers' own line.
  gutter: {
    width: 26,
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  weekdayCell: { flex: 1, alignItems: 'center' },
  /**
   * A full week is as tall as its busiest day, and never shorter than this — a clear week that
   * collapsed to a strip of date numbers would stop reading as a month.
   *
   * It is a *complete* style rather than an override laid over `week`, and that is not tidiness.
   * Merged, the two set `flex` twice; `react-native-web` compiles each `flex` shorthand into its
   * own atomic class and the losing one kept `flex-basis: 0`, so every row measured 88dp whatever
   * was in it. The chips a busy day could not fit were still painted — outside the grid, below
   * the last week, over the tab bar. Two styles, one chosen, and there is nothing to resolve.
   */
  weekFull: { flexDirection: 'row', minHeight: 88 },
  scroll: { paddingBottom: spacing.lg },
  day: {
    flex: 1,
    minWidth: 0,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs,
    gap: 2,
  },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // The header's rule, turned into a press. Absolute so it costs the cell's contents no room.
  pressRule: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    pointerEvents: 'none',
  },
  // The calendar's colour states itself as a rule down the leading edge rather than as a dot:
  // the same edge the time grid puts on the top of a block, turned for a list.
  chip: { borderLeftWidth: 3, paddingLeft: spacing.xs / 2, borderRadius: 1 },
  chipLabel: { flexShrink: 1, lineHeight: typography.caption.lineHeight },
  // The rod stands where an event's edge does, one step clear of the words (#470).
  overlay: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs / 2 },
  overlayCount: { flexShrink: 0, lineHeight: typography.caption.lineHeight },
});
