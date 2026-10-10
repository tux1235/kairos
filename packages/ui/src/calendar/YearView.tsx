import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';
import type { YearDayCell, YearGrid, YearMonth } from './year-grid';

/** Today's ring: the month's 30dp ring at the 20dp a cell has at 320dp. */
export const YEAR_RING = 20;
export const YEAR_RING_BORDER = 1.5;
/**
 * The most a date grows with Text Size. Two tabular figures at 11dp are 13.9dp with their
 * tracking, and the ring has 17 inside it: at 1.15x they are 16, a point to spare (#585). At
 * 1.2x, with a point of margin each side, they needed 18.7, and the iPhone cut them to `1…`.
 */
export const YEAR_DATE_MAX_SCALE = 1.15;

export interface YearViewProps {
  grid: YearGrid;
  /** `YYYY-MM-DD` in the viewer's zone. The day carries the ring; its month carries the name. */
  todayKey?: string;
  locale?: string;
  /** A month was pressed. The month view is where a day becomes reachable. */
  onSelectMonth?: (month: number) => void;
}

/**
 * The year (FR-4): twelve mini-months, two across, scrolling.
 *
 * **Two columns, not three.** Three is the conventional phone year view and it does not survive
 * measurement here: at 320dp three columns leave a cell about 13dp wide, and two tabular digits
 * at caption size need about 12 before today's ring is drawn round them. A year view whose
 * dates are illegible has kept the convention and lost the reading. Two columns give a 20dp cell
 * at 320dp and 25dp at 390dp, and the trade is that four months are on screen instead of six —
 * on a surface that is scrolled anyway.
 *
 * **A month is the target; a day is not.** A 20dp cell is less than half the 44dp floor, so
 * pressing one could only ever be a guess. Pressing a month opens that month, where the cell *is*
 * the target and every day is reachable. This is the same rule the month view states about its
 * own chips, applied one level up.
 *
 * **Two marks, so they never compete.** A day with anything on it carries a hairline beneath its
 * number; today is pink inside a pink ring — the month's ring, scaled to the cell (#507). Only
 * today's own month has its name in pink, so the spot colour is spent once per screen. Both marks
 * are shapes, so both survive a monochrome bench and a colour-blind reader (NFR-6).
 *
 * The year says *whether* a day is spoken for, never how much. That is the honest limit of a cell
 * this size, and the month view one press away is where the amount lives.
 */
export function YearView({ grid, todayKey, locale, onSelectMonth }: YearViewProps) {
  const monthNames = useMemo(() => monthLabels(grid.year, locale), [grid.year, locale]);

  return (
    <ScrollView contentContainerStyle={styles.year}>
      {grid.months.map((month) => (
        <MiniMonth
          key={month.month}
          month={month}
          name={monthNames[month.month - 1] ?? ''}
          todayKey={todayKey}
          onPress={onSelectMonth === undefined ? undefined : () => onSelectMonth(month.month)}
        />
      ))}
    </ScrollView>
  );
}

interface MiniMonthProps {
  month: YearMonth;
  name: string;
  todayKey?: string;
  onPress?: () => void;
}

function MiniMonth({ month, name, todayKey, onPress }: MiniMonthProps) {
  const colour = useColour();
  const days = month.weeks.flat();
  // Today's own month only: the month before also draws today's week, in blank cells.
  const isCurrent =
    todayKey !== undefined && days.some((day) => day.inDisplayedMonth && day.key === todayKey);
  const busy = days.filter((day) => day.inDisplayedMonth && day.hasEvents).length;

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={monthLabel(name, isCurrent, busy)}
      disabled={onPress === undefined}
      onPress={onPress}
      style={styles.month}
    >
      {({ pressed }) => (
        <>
          <Text
            variant="label"
            tone={isCurrent ? 'accent' : 'muted'}
            caps
            numberOfLines={1}
            style={styles.monthName}
          >
            {name}
          </Text>

          {month.weeks.map((week) => (
            <View key={week[0]!.key} style={styles.week}>
              {week.map((day) => (
                <DayMark key={day.key} day={day} isToday={day.key === todayKey} />
              ))}
            </View>
          ))}

          {pressed ? <View style={[styles.pressed, { borderColor: colour.borderStrong }]} /> : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * One day: a number, a rule beneath it if anything is on it, and the ring round it if it is
 * today. A day outside the drawn month is left blank rather than repeated — it already has a
 * cell of its own in the month next to this one, and a date shown twice in one year is a date
 * a reader has to work out.
 */
function DayMark({ day, isToday }: { day: YearDayCell; isToday: boolean }) {
  const colour = useColour();

  if (!day.inDisplayedMonth) return <View style={styles.day} />;

  return (
    <View style={styles.day}>
      <View
        testID={isToday ? 'year-ring' : undefined}
        style={[styles.ring, isToday && { borderColor: colour.accent }]}
      >
        <View
          style={[
            styles.number,
            day.hasEvents && { borderBottomWidth: 1, borderBottomColor: colour.borderStrong },
          ]}
        >
          {/* Two figures fill the ring at the cap, and past it were cut to `1…` (#533, #585). */}
          <Text
            variant="caption"
            tone={isToday ? 'accent' : 'default'}
            numeric
            numberOfLines={1}
            maxScale={YEAR_DATE_MAX_SCALE}
          >
            {day.day}
          </Text>
        </View>
      </View>
    </View>
  );
}

function monthLabel(name: string, isCurrent: boolean, busy: number): string {
  const days =
    busy === 0 ? 'nothing on' : busy === 1 ? '1 day with events' : `${busy} days with events`;
  return [name, isCurrent ? 'this month' : null, days].filter(Boolean).join(', ');
}

/** The twelve month names in the viewer's locale. Formatted in UTC so none can drift a day. */
function monthLabels(year: number, locale?: string): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, index) =>
    formatter.format(new Date(Date.UTC(year, index, 1))),
  );
}

const styles = StyleSheet.create({
  year: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: spacing.md,
    gap: spacing.md,
  },
  // Two across, whatever the width. `flexBasis: 45%` leaves the gap its room without arithmetic
  // and holds the pair together as the OS font scale grows the rows inside it.
  month: { flexBasis: '45%', flexGrow: 1, gap: 2 },
  monthName: { paddingBottom: spacing.xs },
  week: { flexDirection: 'row' },
  // Square-ish and equal, so the seven columns line up down all six rows.
  day: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // Today's ring, held on every day and transparent on all but today, so no date shifts on the
  // one day of the year that has it.
  ring: {
    width: YEAR_RING,
    height: YEAR_RING,
    borderRadius: radius.pill,
    borderWidth: YEAR_RING_BORDER,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The rule that says *something is on this day*, drawn under the number rather than around it:
  // the world divides by rules, and a ring at this size would close up into a blob. As wide as
  // the figures and no wider: a point either side was what pushed them out of the ring (#585).
  number: { alignItems: 'center' },
  // The board's own press, laid over the whole month — which is the target.
  pressed: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    pointerEvents: 'none',
  },
});
