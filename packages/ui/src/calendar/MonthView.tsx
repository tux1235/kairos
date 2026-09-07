import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { radius, spacing, typography } from '../tokens';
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
  /** Chips a cell shows before it collapses the rest into a "+N more" line. `full` ignores it. */
  maxEventsPerCell?: number;
  /**
   * `compact` (the default) fits the month on one screen; `full` shows every event and scrolls.
   *
   * The mode is the view's, not the cell's: a month where some rows scrolled and others did not
   * would be six little lists rather than a month.
   */
  density?: MonthDensity;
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
  maxEventsPerCell = 3,
  density = 'compact',
  locale,
  onSelectDay,
}: MonthViewProps) {
  const colour = useColour();
  const weekdayLabels = useMemo(
    () => weekdayNames(grid.weekStartsOn, locale),
    [grid.weekStartsOn, locale],
  );
  const full = density === 'full';

  // A compact month divides the height it has between six rows; a full one is measured by its
  // contents and given a scroll to hold them. The rows are built once either way, because the
  // only difference between the two months is how tall a week is allowed to be.
  const weeks = grid.weeks.map((week) => (
    <View key={week[0]!.key} style={full ? styles.weekFull : styles.week}>
      {week.map((day) => (
        <DayCell
          key={day.key}
          day={day}
          isToday={day.key === todayKey}
          maxEvents={full ? Number.POSITIVE_INFINITY : maxEventsPerCell}
          onPress={onSelectDay === undefined ? undefined : () => onSelectDay(day)}
        />
      ))}
    </View>
  ));

  return (
    <View style={styles.container}>
      <View style={[styles.weekdayRow, { borderBottomColor: colour.borderStrong }]}>
        {weekdayLabels.map((label) => (
          <View key={label} style={styles.weekdayCell}>
            <Text variant="caption" tone="muted" caps numberOfLines={1}>
              {label}
            </Text>
          </View>
        ))}
      </View>

      {full ? <ScrollView contentContainerStyle={styles.scroll}>{weeks}</ScrollView> : weeks}
    </View>
  );
}

interface DayCellProps {
  day: MonthDayCell;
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
function DayCell({ day, isToday, maxEvents, onPress }: DayCellProps) {
  const colour = useColour();
  const shown = day.events.slice(0, maxEvents);
  const hidden = day.events.length - shown.length;

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={cellLabel(day, isToday)}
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
              >
                {day.day}
              </Text>
            </View>
          </View>

          {shown.map((event) => (
            <View key={event.id} style={[styles.chip, { borderLeftColor: event.colour }]}>
              <Text variant="caption" numberOfLines={1} style={styles.chipLabel}>
                {event.title}
              </Text>
            </View>
          ))}

          {hidden > 0 ? (
            <Text variant="caption" tone="muted" numeric>
              +{hidden} more
            </Text>
          ) : null}

          {pressed ? (
            <View style={[styles.pressRule, { borderColor: colour.borderStrong }]} />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

function cellLabel(day: MonthDayCell, isToday: boolean): string {
  const count = day.events.length;
  const events = count === 1 ? '1 event' : count + ' events';
  return [day.key, isToday ? 'today' : null, events].filter(Boolean).join(', ');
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

const styles = StyleSheet.create({
  // Sized from the type it holds, so the OS font scale grows the collar instead of clipping it.
  collar: {
    minWidth: typography.label.lineHeight + spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  container: { flex: 1 },
  weekdayRow: { flexDirection: 'row', paddingBottom: spacing.xs, borderBottomWidth: 2 },
  weekdayCell: { flex: 1, alignItems: 'center' },
  week: { flex: 1, flexDirection: 'row' },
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
});
