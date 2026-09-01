import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing, typography } from '../tokens';
import type { MonthDayCell, MonthGrid } from './month-grid';

export interface MonthViewProps {
  grid: MonthGrid;
  /** `YYYY-MM-DD` in the viewer's zone. Rendered with a label, never colour alone (NFR-6). */
  todayKey?: string;
  /** Chips a cell shows before it collapses the rest into a "+N more" line. */
  maxEventsPerCell?: number;
  /** BCP 47 tag for the weekday header. Defaults to the platform locale. */
  locale?: string;
}

/**
 * A static month, set as a board: tracked uppercase weekday labels over a ruled grid, day
 * numbers in tabular figures so the columns hold their place, and today on the poster tint.
 *
 * It renders what `buildMonthGrid` decided and makes no time-zone decisions of its own; paging,
 * gestures and the event editor arrive in P2.
 */
export function MonthView({ grid, todayKey, maxEventsPerCell = 3, locale }: MonthViewProps) {
  const colour = useColour();
  const weekdayLabels = useMemo(
    () => weekdayNames(grid.weekStartsOn, locale),
    [grid.weekStartsOn, locale],
  );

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

      {grid.weeks.map((week) => (
        <View key={week[0]!.key} style={styles.week}>
          {week.map((day) => (
            <DayCell
              key={day.key}
              day={day}
              isToday={day.key === todayKey}
              maxEvents={maxEventsPerCell}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

interface DayCellProps {
  day: MonthDayCell;
  isToday: boolean;
  maxEvents: number;
}

function DayCell({ day, isToday, maxEvents }: DayCellProps) {
  const colour = useColour();
  const shown = day.events.slice(0, maxEvents);
  const hidden = day.events.length - shown.length;

  return (
    <View
      style={[
        styles.day,
        { borderColor: colour.border, backgroundColor: colour.surface },
        !day.inDisplayedMonth && { backgroundColor: colour.surfaceMuted },
        isToday && { backgroundColor: colour.today },
      ]}
      accessibilityLabel={cellLabel(day, isToday)}
    >
      <View style={styles.dayHeader}>
        <Text
          variant="label"
          tone={isToday ? 'accent' : day.inDisplayedMonth ? 'default' : 'muted'}
          numeric
        >
          {day.day}
        </Text>
        {isToday ? (
          <Text variant="caption" tone="accent" caps>
            Today
          </Text>
        ) : null}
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
    </View>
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
  container: { flex: 1 },
  weekdayRow: { flexDirection: 'row', paddingBottom: spacing.xs, borderBottomWidth: 2 },
  weekdayCell: { flex: 1, alignItems: 'center' },
  week: { flex: 1, flexDirection: 'row' },
  day: {
    flex: 1,
    minWidth: 0,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs,
    gap: 2,
  },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // The calendar's colour states itself as a rule down the leading edge rather than as a dot:
  // the same edge the time grid puts on the top of a block, turned for a list.
  chip: { borderLeftWidth: 3, paddingLeft: spacing.xs / 2, borderRadius: 1 },
  chipLabel: { flexShrink: 1, lineHeight: typography.caption.lineHeight },
});
