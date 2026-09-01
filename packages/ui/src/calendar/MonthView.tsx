import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { colour, radius, spacing, typography } from '../tokens';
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
 * A static month. It renders what `buildMonthGrid` decided and makes no time-zone decisions of
 * its own; paging, gestures and the event editor arrive in P2.
 */
export function MonthView({ grid, todayKey, maxEventsPerCell = 3, locale }: MonthViewProps) {
  const weekdayLabels = useMemo(
    () => weekdayNames(grid.weekStartsOn, locale),
    [grid.weekStartsOn, locale],
  );

  return (
    <View style={styles.container}>
      <View style={styles.weekdayRow}>
        {weekdayLabels.map((label) => (
          <View key={label} style={styles.weekdayCell}>
            <Text variant="caption" tone="muted">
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
  const shown = day.events.slice(0, maxEvents);
  const hidden = day.events.length - shown.length;

  return (
    <View
      style={[styles.day, day.inDisplayedMonth ? null : styles.dayOutside]}
      accessibilityLabel={cellLabel(day, isToday)}
    >
      <View style={styles.dayHeader}>
        <Text variant="label" tone={day.inDisplayedMonth ? 'default' : 'muted'}>
          {day.day}
        </Text>
        {isToday ? (
          <Text variant="caption" tone="accent">
            Today
          </Text>
        ) : null}
      </View>

      {shown.map((event) => (
        <View key={event.id} style={styles.chip}>
          <View style={[styles.chipDot, { backgroundColor: event.colour }]} />
          <Text variant="caption" numberOfLines={1} style={styles.chipLabel}>
            {event.title}
          </Text>
        </View>
      ))}

      {hidden > 0 ? (
        <Text variant="caption" tone="muted">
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
  weekdayRow: { flexDirection: 'row', paddingBottom: spacing.xs },
  weekdayCell: { flex: 1, alignItems: 'center' },
  week: { flex: 1, flexDirection: 'row' },
  day: {
    flex: 1,
    minWidth: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colour.border,
    backgroundColor: colour.surface,
    padding: spacing.xs,
    gap: 2,
  },
  dayOutside: { backgroundColor: colour.surfaceMuted },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs / 2,
    borderRadius: radius.sm,
    paddingHorizontal: 2,
  },
  chipDot: { width: 6, height: 6, borderRadius: 3 },
  chipLabel: { flexShrink: 1, lineHeight: typography.caption.lineHeight },
});
