import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { instantToZoned } from '@kairos/core';
import { Button, MonthView, Text, buildMonthGrid, colour, spacing } from '@kairos/ui';
import { fixtureEvents, homeTimeZone } from '../src/fixtures/calendar';

/**
 * The static month view (P1). It renders fixture data in the user's home zone; the data layer,
 * paging gestures and the event editor arrive in P2.
 */
export default function CalendarScreen() {
  const today = useMemo(() => instantToZoned(Date.now(), homeTimeZone), []);
  const [month, setMonth] = useState({ year: today.year, month: today.month });

  const grid = useMemo(
    () =>
      buildMonthGrid({
        year: month.year,
        month: month.month,
        timeZone: homeTimeZone,
        events: fixtureEvents,
        weekStartsOn: 1,
      }),
    [month],
  );

  const todayKey = dayKey(today.year, today.month, today.day);
  const isCurrentMonth = month.year === today.year && month.month === today.month;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text variant="title">{monthLabel(month.year, month.month)}</Text>
          {/* The zone is always on screen: a calendar that hides it is a calendar that lies. */}
          <Text variant="caption" tone="muted">
            {homeTimeZone}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button label="←" variant="quiet" onPress={() => setMonth(step(month, -1))} />
          <Button
            label="Today"
            variant="quiet"
            disabled={isCurrentMonth}
            onPress={() => setMonth({ year: today.year, month: today.month })}
          />
          <Button label="→" variant="quiet" onPress={() => setMonth(step(month, 1))} />
        </View>
      </View>

      <MonthView grid={grid} todayKey={todayKey} />
    </View>
  );
}

function step(current: { year: number; month: number }, delta: number) {
  const zeroBased = current.month - 1 + delta;
  return {
    year: current.year + Math.floor(zeroBased / 12),
    month: (((zeroBased % 12) + 12) % 12) + 1,
  };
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

function monthLabel(year: number, month: number): string {
  // Civil fields only — formatted in UTC so the label cannot drift by a day.
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colour.background, padding: spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  headerText: { flexShrink: 1 },
  headerActions: { flexDirection: 'row', gap: spacing.xs },
});
