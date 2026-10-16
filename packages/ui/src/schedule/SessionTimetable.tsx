import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { civilDayNumber, civilKey, civilAt } from '@kairos/core';
import { Button } from '../components/Button';
import { Segmented } from '../components/Segmented';
import { Text } from '../components/Text';
import { buildAgenda } from '../calendar/agenda';
import { clockFormat } from '../calendar/clock';
import type { GridEvent, WeekStart } from '../calendar/month-grid';
import { buildTimeGrid, startOfWeekKey } from '../calendar/time-grid';
import { TimeGridView } from '../calendar/TimeGridView';
import { useColour } from '../theme';
import { MIN_TARGET, spacing } from '../tokens';
import { headingLevel } from '../components/heading-level';

/** One placed session of a solved Schedule Job (#364), named. */
export interface TimetableSession {
  id: string;
  name: string;
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
  room?: string;
  /** How many come. */
  people: number;
  /**
   * Who is invited but can't come (#489), already worded: `Dan`, `Dan and Eve`, `4 people`. It is
   * drawn as its own line on the row, so it is read rather than counted.
   */
  absent?: string;
}

export interface SessionTimetableProps {
  sessions: readonly TimetableSession[];
  /** The job's zone. Every time here is read in it, not the viewer's. */
  timeZone: string;
  /** `YYYY-MM-DD`: the first and last day a session falls on, from `spanOf`. */
  firstDay: string;
  lastDay: string;
  weekStartsOn: WeekStart;
  locale?: string;
}

type Mode = 'list' | 'week';

const MODES = [
  { value: 'list', label: 'List' },
  { value: 'week', label: 'Week' },
] as const;

/**
 * The week grid's own height. It scrolls inside the result's list, so it is a window on the day
 * rather than the whole of it: ten hours at the grid's scale, opening on the working day.
 */
const WEEK_HEIGHT = 560;

function dayNumberOf(key: string): number {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return civilDayNumber(year, month, day);
}

function keyOf(dayNumber: number): string {
  const { year, month, day } = civilAt(dayNumber);
  return civilKey(year, month, day);
}

function people(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

/**
 * A solved job's sessions as a timetable (#364, owner through Impeccable `shape`, 2026-09-30):
 * **List** or **Week**, one `Segmented` over both.
 *
 * **List is the agenda's construction** — a dated head per day with its count, a hairline row per
 * session, and no head for a day with nothing on it. A row is a session, not an event: its time is
 * the whole range, since an exam is read by when it ends as much as when it starts, and its muted
 * line says the room and how many sit it. **Rows are not targets**: there is nothing to open yet,
 * and a row that invites a press and answers with silence is worse than a plain one.
 *
 * **Week is the board's own grid**, one week at a time across the job's days, each session a member
 * titled with its name alone: seven columns leave a phone ~45dp each, and a room after the name
 * only breaks the name. The room is the list's to say. Sessions in the same hours stand side by
 * side, by the board's overlap geometry. A session has no calendar, so its top edge is the carbon
 * rod, not a hue. The arrows are drawn only for a job that runs into a second week.
 */
export function SessionTimetable({
  sessions,
  timeZone,
  firstDay,
  lastDay,
  weekStartsOn,
  locale,
}: SessionTimetableProps) {
  const colour = useColour();
  const [mode, setMode] = useState<Mode>('list');
  const firstWeek = startOfWeekKey(firstDay, weekStartsOn);
  const lastWeek = startOfWeekKey(lastDay, weekStartsOn);
  const [week, setWeek] = useState(firstWeek);

  const clock = useMemo(() => clockFormat(locale, timeZone), [locale, timeZone]);
  const dayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const shortDay = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const civil = (key: string) => new Date(`${key}T00:00:00Z`);

  const events = useMemo(
    () =>
      sessions.map((session): GridEvent & { session: TimetableSession } => ({
        id: session.id,
        title: session.name,
        startMs: session.startMs,
        endMs: session.endMs,
        allDay: false,
        colour: colour.borderStrong,
        session,
      })),
    [sessions, colour.borderStrong],
  );

  const days = useMemo(
    () =>
      buildAgenda({
        from: firstDay,
        dayCount: dayNumberOf(lastDay) - dayNumberOf(firstDay) + 1,
        timeZone,
        events,
      }),
    [events, firstDay, lastDay, timeZone],
  );

  const grid = useMemo(
    () => buildTimeGrid({ start: week, dayCount: 7, timeZone, events }),
    [events, week, timeZone],
  );

  const weekEnd = keyOf(dayNumberOf(week) + 6);
  const weekLabel = `${shortDay.format(civil(week))} – ${shortDay.format(civil(weekEnd))}`;

  return (
    <View>
      <View style={styles.modes}>
        <Segmented label="Timetable" options={MODES} value={mode} onChange={setMode} />
      </View>

      {mode === 'list' ? (
        days.map((day) => (
          <View key={day.key}>
            <View accessibilityRole="header" {...headingLevel(3)} style={styles.head}>
              <Text variant="label" tone="muted" caps numberOfLines={1} style={styles.headName}>
                {dayLabel.format(civil(day.key))}
              </Text>
              <Text variant="label" tone="muted" numeric>
                {String(day.events.length)}
              </Text>
            </View>
            {day.events.map(({ session }) => {
              const time = `${clock.format(new Date(session.startMs))}–${clock.format(new Date(session.endMs))}`;
              const detail = [session.room, people(session.people)].filter(Boolean).join(' · ');
              return (
                <View
                  key={session.id}
                  accessible
                  accessibilityLabel={[
                    session.name,
                    time,
                    detail,
                    ...(session.absent === undefined ? [] : [`${session.absent} can’t come`]),
                  ].join(', ')}
                  style={[styles.row, { borderBottomColor: colour.border }]}
                >
                  <View style={styles.text}>
                    <Text variant="body">{session.name}</Text>
                    <Text variant="caption" tone="muted">
                      {detail}
                    </Text>
                    {/* In ink, under the muted line: the one thing on the row to act on. */}
                    {session.absent === undefined ? null : (
                      <Text variant="caption">{`${session.absent} can’t come`}</Text>
                    )}
                  </View>
                  <Text variant="body" numeric style={styles.time}>
                    {time}
                  </Text>
                </View>
              );
            })}
          </View>
        ))
      ) : (
        <View>
          <View style={styles.pager}>
            {firstWeek === lastWeek ? null : (
              <Button
                label="Previous week"
                icon="previous"
                variant="quiet"
                disabled={week <= firstWeek}
                onPress={() => setWeek(keyOf(dayNumberOf(week) - 7))}
              />
            )}
            <Text variant="body" numeric style={styles.weekLabel} accessibilityLiveRegion="polite">
              {weekLabel}
            </Text>
            {firstWeek === lastWeek ? null : (
              <Button
                label="Next week"
                icon="next"
                variant="quiet"
                disabled={week >= lastWeek}
                onPress={() => setWeek(keyOf(dayNumberOf(week) + 7))}
              />
            )}
          </View>
          <View style={styles.week}>
            <TimeGridView grid={grid} locale={locale} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  modes: { paddingTop: spacing.sm, paddingBottom: spacing.xs },
  // More space above a head than below it, so a head belongs to the rows that follow it.
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  headName: { flexShrink: 1, flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    paddingVertical: spacing.sm,
    minHeight: MIN_TARGET,
  },
  text: { flex: 1, gap: 2 },
  // The range never yields to the name: a timetable whose times are cut has stopped being one.
  time: { flexShrink: 0 },
  // The floor whether or not the arrows are drawn, so the grid starts at the same place.
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TARGET,
    marginVertical: spacing.sm,
  },
  weekLabel: { flex: 1, textAlign: 'center' },
  week: { height: WEEK_HEIGHT },
});
