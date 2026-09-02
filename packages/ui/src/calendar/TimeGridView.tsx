import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { useReducedMotion } from '../motion';
import { radius, spacing, typography } from '../tokens';
import type { Palette } from '../tokens';
import { clampToColumn, hitTest, slotStartMinute } from './time-grid-hit';
import { SLOT_MINUTES } from './event-draft';
import type { GridEvent } from './month-grid';
import type { GestureResponderEvent } from 'react-native';
import type { TimeGrid, TimeGridColumn, TimeGridHourRow, TimeGridPlacement } from './time-grid';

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
 * Wide enough for the widest clock reading **at the weight it is actually drawn in**.
 *
 * The first value, 56, was sized against the hour labels — regular weight, no padding, 46.8dp
 * for "12:00 AM" — and the now reading does not look like that. It is bold, because it is the
 * one time on the board the user asked for, and it carries 2dp of horizontal padding so its
 * ground covers the hour rail it sits across. Measured in Chrome at the caption size that is
 * 51.2 + 4 = 55.2dp against a 52dp opening, so the reading hung 3dp off the left edge of the
 * screen at *every* viewport width, and had since it was written. 60 = 4 (`right`) + 52 + 4.
 *
 * Locale-dependent, and knowingly so: a 24-hour locale is narrower, and a locale that writes
 * "12:00 a.m." is wider. This holds the format Kairos ships against today.
 */
export const GUTTER_WIDTH = 60;
/**
 * A five-minute event is 6dp of real estate, so blocks have a floor: one line of caption text
 * inside its border and padding. It is exactly a quarter-hour at `HOUR_HEIGHT`, so a run of
 * quarter-hour slots tiles against its neighbours instead of overlapping them.
 */
const MIN_BLOCK_HEIGHT = typography.caption.lineHeight + 4;
/** Minutes either side of the current-time reading in which an hour label would overlap it. */
const HOUR_LABEL_CLEARANCE = 20;
/** Where the view opens when the current time is not on screen (FR-15 makes this a setting). */
const WORKING_DAY_START_MINUTE = 8 * 60;
/** Lead-in above the anchor, so the current time does not sit flush against the top edge. */
const ANCHOR_LEAD_MINUTES = 30;
/** Hours between the heavier rails. The board stays countable in blocks without being read. */
const RULE_BLOCK_HOURS = 6;
/** The Hilfiker sweep: a revolution in 58.5s, then a wait at the top for the minute to arrive. */
const SWEEP_MS = 58_500;
const SWEEP_PAUSE_MS = 1_500;
/**
 * The minimum touch target PRODUCT.md commits to, expressed on the grid's own minute scale.
 *
 * A quarter-hour is 18dp here, so a block cannot be its own target without drawing 15 minutes as
 * though they were 37. The block keeps its true height and the *target* grows instead — see
 * `time-grid-hit.ts`, which owns the resolution and the ambiguity it creates.
 */
const MIN_TOUCH_MINUTES = 44 / MINUTE_HEIGHT;
const MIN_BLOCK_MINUTES = MIN_BLOCK_HEIGHT / MINUTE_HEIGHT;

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
}

/**
 * The day and week views (FR-4): the drawn half of `buildTimeGrid`, as a departure board.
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
  onSelectSlot,
  onSelectEvents,
}: TimeGridViewProps) {
  const colour = useColour();
  const scroller = useRef<ScrollView>(null);
  // Every column is the same width, so one measurement serves all of them. It is needed to turn
  // a touch's x into a lane: overlapping events are drawn side by side, and a touch in one lane
  // cannot have meant an event in another.
  const [columnWidth, setColumnWidth] = useState(0);
  const columns = grid.columns;
  const bodyMinutes = Math.max(...columns.map((column) => column.lengthMinutes));
  const hasAllDay = columns.some((column) => column.allDay.length > 0);

  const clock = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: grid.timeZone,
      }),
    [locale, grid.timeZone],
  );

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
      {/* A departure board is a yellow plate with ink on it. The column headers are that plate:
          the field earns its place as a ground rather than surviving only as two button fills. */}
      <View
        style={[
          styles.headerRow,
          { borderBottomColor: colour.borderStrong, backgroundColor: colour.field },
        ]}
      >
        <View style={styles.gutter} />
        {columns.map((column) => (
          <ColumnHeader
            key={column.key}
            column={column}
            isToday={column.key === todayKey}
            colour={colour}
            locale={locale}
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
            <Text variant="caption" tone="muted" caps numberOfLines={1}>
              All-day
            </Text>
          </View>
          {columns.map((column) => (
            <View
              key={column.key}
              style={[
                styles.allDayCell,
                column.key === todayKey && { backgroundColor: colour.today },
              ]}
            >
              {column.allDay.map((event) => (
                <View
                  key={event.id}
                  style={[
                    styles.allDayChip,
                    {
                      backgroundColor: tint(event.colour, 0.16, colour),
                      borderLeftColor: event.colour,
                    },
                  ]}
                >
                  <Text variant="caption" numberOfLines={1}>
                    {event.title}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}

      <ScrollView ref={scroller} contentContainerStyle={styles.scrollContent}>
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

                  const hits = hitTest(
                    column,
                    minute,
                    columnWidth > 0 ? point.x / columnWidth : 0,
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
                style={[
                  styles.column,
                  { borderLeftColor: colour.border },
                  isToday && { backgroundColor: colour.today },
                ]}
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

                {column.timed.map((placement) => (
                  <EventBlock
                    key={placement.event.id}
                    placement={placement}
                    clock={clock}
                    colour={colour}
                    onPress={
                      onSelectEvents === undefined
                        ? undefined
                        : () => onSelectEvents([placement.event])
                    }
                  />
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
 */
export function initialScrollMinute(nowMinute?: number): number {
  return Math.max(0, (nowMinute ?? WORKING_DAY_START_MINUTE) - ANCHOR_LEAD_MINUTES);
}

interface NowRailProps {
  minute: number;
  label: string;
  colour: Palette;
}

/** Diameter of the sweep disc, and the travel it has to give back at the end of the rail. */
const SWEEP_DISC = 6;

/**
 * Now, as the station clock draws it: one red rail across the day, with a disc that sweeps its
 * width in 58.5 seconds and then **waits** for the minute to arrive.
 *
 * That pause is the whole character of the Hilfiker clock and the only continuous motion in
 * Kairos. Under Reduce Motion the disc is not drawn at all and the rail simply steps each
 * minute, which is the honest fallback: the information was always the rail.
 */
function NowRail({ minute, label, colour }: NowRailProps) {
  const reducedMotion = useReducedMotion();
  const sweep = useRef(new Animated.Value(0)).current;
  const [railWidth, setRailWidth] = useState(0);

  useEffect(() => {
    if (reducedMotion || railWidth === 0) return;

    const travel = Math.max(0, railWidth - SWEEP_DISC);
    let live = true;

    // One revolution, then the wait at the top, then the next. The wait *is* the Hilfiker clock,
    // so it happens at rest at the end of the rail — on screen, where it can be seen.
    const revolution = (from: number, duration: number) => {
      sweep.setValue(from);
      Animated.sequence([
        Animated.timing(sweep, {
          toValue: travel,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.delay(SWEEP_PAUSE_MS),
      ]).start(({ finished }) => {
        if (finished && live) revolution(0, SWEEP_MS);
      });
    };

    // Pick up mid-minute rather than restarting: the disc's position is a reading of the current
    // second, so it lands at the end of the rail when the minute actually turns.
    const elapsed = Math.min(Date.now() % 60_000, SWEEP_MS);
    revolution((elapsed / SWEEP_MS) * travel, SWEEP_MS - elapsed);

    return () => {
      live = false;
      sweep.stopAnimation();
    };
    // `minute` re-syncs the loop to the wall clock every time the rail steps.
  }, [reducedMotion, railWidth, minute, sweep]);

  return (
    <View
      accessibilityLabel={`Now, ${label}`}
      style={[styles.nowRail, { top: minute * MINUTE_HEIGHT }]}
      onLayout={(event) => setRailWidth(event.nativeEvent.layout.width)}
    >
      <View style={[styles.nowLine, { backgroundColor: colour.accent }]} />
      {reducedMotion || railWidth === 0 ? null : (
        <Animated.View
          aria-hidden
          style={[
            styles.sweep,
            { backgroundColor: colour.accent, transform: [{ translateX: sweep }] },
          ]}
        />
      )}
    </View>
  );
}

interface ColumnHeaderProps {
  column: TimeGridColumn;
  isToday: boolean;
  colour: Palette;
  locale?: string;
}

function ColumnHeader({ column, isToday, colour, locale }: ColumnHeaderProps) {
  // Civil fields formatted in UTC: the weekday is already decided, and a zone here could only
  // move it by a day.
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(column.year, column.month - 1, column.day)),
  );

  return (
    <View
      style={[
        styles.headerCell,
        { borderLeftColor: colour.onField },
        isToday && { backgroundColor: colour.fieldPressed },
      ]}
      accessibilityLabel={headerLabel(column, weekday, isToday)}
    >
      <Text variant="caption" tone="onFieldMuted" caps numberOfLines={1}>
        {weekday}
      </Text>
      <Text variant="heading" tone="onField" numeric numberOfLines={1}>
        {column.day}
      </Text>
      {isToday ? (
        <Text variant="caption" tone="onField" caps numberOfLines={1} style={styles.headerToday}>
          Today
        </Text>
      ) : null}
    </View>
  );
}

interface EventBlockProps {
  placement: TimeGridPlacement;
  clock: Intl.DateTimeFormat;
  colour: Palette;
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
function EventBlock({ placement, clock, colour, onPress }: EventBlockProps) {
  const { event, startMinute, endMinute, continuesBefore, continuesAfter } = placement;
  const height = Math.max(MIN_BLOCK_HEIGHT, (endMinute - startMinute) * MINUTE_HEIGHT);
  const width = 100 / placement.columnCount;
  const range = `${clock.format(new Date(event.startMs))} – ${clock.format(new Date(event.endMs))}`;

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
      <Text variant="caption" numberOfLines={1} style={styles.blockTitle}>
        {event.title}
      </Text>
      {height >= MIN_BLOCK_HEIGHT * 2 ? (
        <Text variant="caption" tone="muted" numeric numberOfLines={1}>
          {range}
        </Text>
      ) : null}
    </Pressable>
  );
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
  headerCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: spacing.xs,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  headerToday: { fontWeight: '700' },
  gutter: { width: GUTTER_WIDTH },
  allDayRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  allDayGutter: { paddingVertical: spacing.xs, paddingRight: spacing.xs, alignItems: 'flex-end' },
  allDayCell: { flex: 1, minWidth: 0, padding: 2, gap: 2 },
  allDayChip: {
    borderRadius: radius.sm,
    borderLeftWidth: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
  scrollContent: { flexGrow: 1 },
  body: { flexDirection: 'row' },
  hourLabel: { position: 'absolute', right: spacing.xs },
  nowLabel: { position: 'absolute', right: spacing.xs, paddingHorizontal: 2, fontWeight: '700' },
  column: { flex: 1, minWidth: 0, borderLeftWidth: StyleSheet.hairlineWidth },
  hourLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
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
  nowRail: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  nowLine: { height: 2 },
  sweep: {
    position: 'absolute',
    left: 0,
    top: -2,
    width: SWEEP_DISC,
    height: SWEEP_DISC,
    borderRadius: SWEEP_DISC / 2,
  },
});
