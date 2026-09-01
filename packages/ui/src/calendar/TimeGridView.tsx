import { useEffect, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { colour, radius, spacing, typography } from '../tokens';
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
/** Wide enough for "12:00 AM" at the caption size without wrapping. */
const GUTTER_WIDTH = 56;
/**
 * A five-minute event is 6dp of real estate, so blocks have a floor: one line of caption text
 * inside its 1dp border and 1dp padding. It is exactly a quarter-hour at `HOUR_HEIGHT`, so a run
 * of quarter-hour slots tiles against its neighbours instead of overlapping them.
 */
const MIN_BLOCK_HEIGHT = typography.caption.lineHeight + 4;
/** Where the view opens when the current time is not on screen (FR-15 makes this a setting). */
const WORKING_DAY_START_MINUTE = 8 * 60;
/** Minutes either side of the current-time reading in which an hour label would overlap it. */
const HOUR_LABEL_CLEARANCE = 20;
/** Lead-in above the anchor, so the current time does not sit flush against the top edge. */
const ANCHOR_LEAD_MINUTES = 30;

export interface TimeGridViewProps {
  grid: TimeGrid;
  /** `YYYY-MM-DD` in the viewer's zone. Marked with a label, never colour alone (NFR-6). */
  todayKey?: string;
  /**
   * Minutes since local midnight of the current time, when it falls inside `todayKey`'s column.
   * Drives both the current-time line and where the view opens.
   */
  nowMinute?: number;
  /** BCP 47 tag for headers and clock labels. Defaults to the platform locale. */
  locale?: string;
}

/**
 * The day and week views (FR-4): the drawn half of `buildTimeGrid`.
 *
 * It renders what the grid decided and makes no time decisions of its own. Everything is
 * positioned on the grid's own minute scale, so a DST day is genuinely shorter or longer than
 * its neighbours rather than being stretched to match them — the area below a short day is
 * drawn as out-of-day rather than left as empty grid the user could mistake for free time.
 *
 * Hour labels in the gutter come from the first column. Across a DST boundary the later columns
 * carry their own hour lines, which is why the lines are drawn per column and not once behind
 * all of them.
 */
export function TimeGridView({ grid, todayKey, nowMinute, locale }: TimeGridViewProps) {
  const scroller = useRef<ScrollView>(null);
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
  // The line's own clock reading, from the column it sits in — never `Date.now()`, which would
  // disagree with the line by however long the screen has been open.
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
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.gutter} />
        {columns.map((column) => (
          <ColumnHeader
            key={column.key}
            column={column}
            isToday={column.key === todayKey}
            locale={locale}
          />
        ))}
      </View>

      {hasAllDay ? (
        <View style={styles.allDayRow}>
          <View style={[styles.gutter, styles.allDayGutter]}>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              All-day
            </Text>
          </View>
          {columns.map((column) => (
            <View key={column.key} style={styles.allDayCell}>
              {column.allDay.map((event) => (
                <View
                  key={event.id}
                  style={[styles.allDayChip, { backgroundColor: tint(event.colour, 0.14) }]}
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
                numberOfLines={1}
                style={[styles.hourLabel, { top: row.offsetMinute * MINUTE_HEIGHT }]}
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
                numberOfLines={1}
                style={[styles.nowLabel, { top: (nowMinute as number) * MINUTE_HEIGHT }]}
              >
                {nowLabel}
              </Text>
            )}
          </View>

          {columns.map((column) => (
            <View key={column.key} style={styles.column}>
              {column.hours.map((row) => (
                <View
                  key={row.offsetMinute}
                  style={[styles.hourLine, { top: row.offsetMinute * MINUTE_HEIGHT }]}
                />
              ))}

              {column.lengthMinutes < bodyMinutes ? (
                <View
                  testID="outside-day"
                  style={[styles.outsideDay, { top: column.lengthMinutes * MINUTE_HEIGHT }]}
                />
              ) : null}

              {column.timed.map((placement) => (
                <EventBlock key={placement.event.id} placement={placement} clock={clock} />
              ))}

              {column.key === todayKey && nowLabel !== undefined ? (
                <View
                  accessibilityLabel={`Now, ${nowLabel}`}
                  style={[styles.nowLine, { top: (nowMinute as number) * MINUTE_HEIGHT }]}
                />
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * Where the grid opens: on the current time when it is on screen, otherwise on the start of the
 * working day. Anchoring on midnight would open every view on empty night.
 */
export function initialScrollMinute(nowMinute?: number): number {
  return Math.max(0, (nowMinute ?? WORKING_DAY_START_MINUTE) - ANCHOR_LEAD_MINUTES);
}

interface ColumnHeaderProps {
  column: TimeGridColumn;
  isToday: boolean;
  locale?: string;
}

function ColumnHeader({ column, isToday, locale }: ColumnHeaderProps) {
  // Civil fields formatted in UTC: the weekday is already decided, and a zone here could only
  // move it by a day.
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(column.year, column.month - 1, column.day)),
  );

  return (
    <View style={styles.headerCell} accessibilityLabel={headerLabel(column, weekday, isToday)}>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {weekday}
      </Text>
      <Text variant="heading" tone={isToday ? 'accent' : 'default'} numberOfLines={1}>
        {column.day}
      </Text>
      {isToday ? (
        <Text variant="caption" tone="accent" numberOfLines={1}>
          Today
        </Text>
      ) : null}
    </View>
  );
}

interface EventBlockProps {
  placement: TimeGridPlacement;
  clock: Intl.DateTimeFormat;
}

function EventBlock({ placement, clock }: EventBlockProps) {
  const { event, startMinute, endMinute, continuesBefore, continuesAfter } = placement;
  const height = Math.max(MIN_BLOCK_HEIGHT, (endMinute - startMinute) * MINUTE_HEIGHT);
  const width = 100 / placement.columnCount;
  const range = `${clock.format(new Date(event.startMs))} – ${clock.format(new Date(event.endMs))}`;

  return (
    <View
      accessibilityLabel={blockLabel(placement, range)}
      style={[
        styles.block,
        {
          top: startMinute * MINUTE_HEIGHT,
          height,
          left: `${placement.column * width}%`,
          width: `${width}%`,
          backgroundColor: tint(event.colour, 0.14),
          borderColor: tint(event.colour, 0.5),
        },
        // A clipped edge is flat, so an event running into the next day reads as continuing
        // rather than as one that happens to start at midnight.
        continuesBefore && styles.blockOpenTop,
        continuesAfter && styles.blockOpenBottom,
      ]}
    >
      <Text variant="caption" numberOfLines={1} style={styles.blockTitle}>
        {event.title}
      </Text>
      {height >= MIN_BLOCK_HEIGHT * 2 ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {range}
        </Text>
      ) : null}
    </View>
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
 * text stays on the token foreground. Over a near-white surface any hue at these alphas leaves
 * the label far above the 4.5:1 NFR-6 floor, which a filled block in an arbitrary calendar
 * colour could not promise.
 */
function tint(value: string, alpha: number): string {
  if (!HEX.test(value)) return colour.surfaceMuted;
  const hex = value.slice(1);
  const full = hex.length === 3 ? hex.replace(/./g, (char) => char + char) : hex;
  const int = Number.parseInt(full, 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colour.background },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colour.border,
  },
  headerCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  gutter: { width: GUTTER_WIDTH },
  allDayRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colour.border,
    backgroundColor: colour.surface,
  },
  allDayGutter: { paddingVertical: spacing.xs, paddingRight: spacing.xs, alignItems: 'flex-end' },
  allDayCell: { flex: 1, minWidth: 0, padding: 2, gap: 2 },
  allDayChip: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
  scrollContent: { flexGrow: 1 },
  body: { flexDirection: 'row' },
  hourLabel: {
    position: 'absolute',
    right: spacing.xs,
    // Half a line up, so the label sits on its hour line rather than under it.
    marginTop: -typography.caption.lineHeight / 2,
  },
  nowLabel: {
    position: 'absolute',
    right: spacing.xs,
    marginTop: -typography.caption.lineHeight / 2,
    backgroundColor: colour.background,
    paddingHorizontal: 2,
  },
  column: {
    flex: 1,
    minWidth: 0,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colour.border,
  },
  hourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colour.border,
  },
  outsideDay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colour.surfaceMuted,
  },
  block: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
  blockOpenTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTopWidth: 0 },
  blockOpenBottom: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 },
  blockTitle: { fontWeight: typography.label.fontWeight },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: colour.accent,
  },
});
