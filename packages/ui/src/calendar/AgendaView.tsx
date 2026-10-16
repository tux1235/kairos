import { useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { spacing } from '../tokens';
import { openingDay, overlapsWith } from './agenda';
import { clockFormat } from './clock';
import { EventRow } from './EventRow';
import { overlayDayLabel } from './overlays';
import type { OverlayDay } from './overlays';
import { TaskRow } from './TaskRow';
import type { AgendaDay } from './agenda';
import type { SearchableEvent } from './search';
import type { GridTask } from './tasks';
import { headingLevel } from '../components/heading-level';

export interface AgendaViewProps {
  /** Already bucketed and ordered by `buildAgenda`. This view draws them; it does not sort. */
  days: readonly AgendaDay<SearchableEvent>[];
  /** `YYYY-MM-DD` in the viewer's zone. Today's head is printed in the spot pink. */
  todayKey?: string;
  /** The viewer's IANA zone. Every clock reading on this screen is rendered in it. */
  timeZone: string;
  locale?: string;
  onSelect: (event: SearchableEvent) => void;
  /** A task's row was pressed: open the task sheet (#467). */
  onSelectTask?: (task: GridTask) => void;
  /** A task's checkbox was pressed: tick it done, or open it again. */
  onToggleTask?: (task: GridTask) => void;
  /**
   * A head's overlay summary holding several events was pressed (#470): open that day, where its
   * lane names each one. A summary holding one event opens it, through `onSelect`.
   */
  onSelectDay?: (key: string) => void;
  /** An event's calendar, by name, for its row's detail line: `Family`. */
  calendarOf?: (event: SearchableEvent) => string | undefined;
  /** What an empty day under its head says, where a day can be empty (the month's day list). */
  emptyDay?: string;
  /** Inside another scroller (the month): the list is drawn as it is, not given its own. */
  embedded?: boolean;
  /**
   * `YYYY-MM-DD`: open scrolled to this day, or the first after it with something on it, with
   * the days before it a scroll up away (#654). Read once, when the list is first laid out.
   */
  openOn?: string;
}

/**
 * The agenda (FR-4): the month as a list, and, one day at a time, the list under the month grid.
 * Both are the Month comp's day list (#507).
 *
 * **The row is search's row**, the same `EventRow`. A day's head is its date, heavy, with its
 * overlays summed up on the right (`Gimnazija · 7 events · 08:00–13:50`) rather than as rows of
 * somebody else's schedule among the person's own. Today's head is printed in the spot pink at
 * large size, and its name says today (NFR-6).
 *
 * **A day's tasks take their place among its events by time** (#467), as `TaskRow`s with their
 * own checkbox: the all-day ones first, then a timed one where its time falls, after an event that
 * starts with it. **An event's own tasks are its row's count**, as the comp lists events alone; they
 * are ticked in the event, or on the Tasks tab. A row whose event overlaps another of the person's
 * own says which, with a `clash` badge (FR-2).
 */
export function AgendaView({
  days,
  todayKey,
  timeZone,
  locale,
  onSelect,
  onSelectTask,
  onToggleTask,
  onSelectDay,
  calendarOf,
  emptyDay,
  embedded = false,
  openOn,
}: AgendaViewProps) {
  const scroller = useRef<ScrollView>(null);
  const opened = useRef(false);
  // The events' own zone is the viewer's and `EventRow` reads instants, so the clock is zoned and
  // the head is not: a head is written from civil fields formatted in UTC, which keeps a date
  // from drifting by a day at either end.
  const clock = useMemo(() => clockFormat(locale, timeZone), [locale, timeZone]);
  const headLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
    [locale],
  );

  if (days.length === 0) {
    return (
      <View style={styles.empty}>
        <Text variant="body" tone="muted">
          Nothing this month.
        </Text>
        <Text variant="caption" tone="muted">
          Page to another month, or press New.
        </Text>
      </View>
    );
  }

  const opening = embedded ? undefined : openingDay(days, openOn);

  const list = days.map((day) => {
    const overlaps = overlapsWith(day.events);
    const isToday = day.key === todayKey;
    const nothing = day.events.length + day.tasks.length + day.overlays.length === 0;
    return (
      <View
        key={day.key}
        style={styles.day}
        onLayout={
          day.key === opening
            ? (layout) => {
                if (opened.current) return;
                opened.current = true;
                scroller.current?.scrollTo({ y: layout.nativeEvent.layout.y, animated: false });
              }
            : undefined
        }
      >
        <View
          accessibilityRole="header"
          {...headingLevel(2)}
          accessibilityLabel={headLabel.format(utcDate(day)) + (isToday ? ', today' : '')}
          style={styles.head}
        >
          <Text
            variant="title"
            tone={isToday ? 'accent' : 'default'}
            numberOfLines={1}
            style={styles.headName}
          >
            {headLabel.format(utcDate(day))}
          </Text>
          {day.overlays.map((overlay) => (
            <OverlaySummary
              key={overlay.overlay.id}
              day={overlay}
              clock={clock}
              onPress={() => {
                const only = overlay.events.length === 1 ? overlay.events[0] : undefined;
                if (only !== undefined) onSelect(only);
                else onSelectDay?.(day.key);
              }}
            />
          ))}
        </View>

        {nothing && emptyDay !== undefined ? (
          <Text variant="body" tone="muted" style={styles.nothing}>
            {emptyDay}
          </Text>
        ) : null}

        {byTime(day).map((item) =>
          item.kind === 'task' ? (
            <TaskRow
              key={'task-' + item.task.id}
              task={item.task}
              time={item.task.allDay ? undefined : clock.format(new Date(item.task.dueMs!))}
              onToggle={() => onToggleTask?.(item.task)}
              onPress={() => onSelectTask?.(item.task)}
            />
          ) : (
            <EventRow
              key={item.event.id}
              event={item.event}
              time={item.event.allDay ? 'All-day' : clock.format(new Date(item.event.startMs))}
              until={item.event.allDay ? undefined : clock.format(new Date(item.event.endMs))}
              calendar={calendarOf?.(item.event)}
              overlaps={overlaps.get(item.event.id)}
              onPress={() => onSelect(item.event)}
            />
          ),
        )}
      </View>
    );
  });

  if (embedded) return <View style={styles.list}>{list}</View>;
  return (
    <ScrollView
      ref={scroller}
      contentContainerStyle={styles.list}
      onContentSizeChange={
        opening === 'end'
          ? () => {
              if (opened.current) return;
              opened.current = true;
              scroller.current?.scrollToEnd({ animated: false });
            }
          : undefined
      }
    >
      {list}
    </ScrollView>
  );
}

interface OverlaySummaryProps {
  day: OverlayDay<SearchableEvent>;
  clock: Intl.DateTimeFormat;
  onPress: () => void;
}

/**
 * An overlay's day, summed up on the head's right: its name, how many of its events, and the span
 * they cover (the comp's `Gimnazija · 7 lessons · 08:00–13:50`). One event reads as its title.
 */
function OverlaySummary({ day, clock, onPress }: OverlaySummaryProps) {
  const timed = day.events.filter((event) => !event.allDay);
  const many = day.events.length > 1;
  const span =
    timed.length === 0
      ? 'All-day'
      : `${clock.format(new Date(Math.min(...timed.map((it) => it.startMs))))}–${clock.format(
          new Date(Math.max(...timed.map((it) => it.endMs))),
        )}`;
  const text = many
    ? `${day.overlay.name} · ${day.events.length} events · ${span}`
    : `${day.overlay.name} · ${(day.events[0] as SearchableEvent).title} · ${span}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${overlayDayLabel(day)}, ${span}`}
      onPress={onPress}
      style={styles.summary}
    >
      {({ pressed }) => (
        <Text
          variant="label"
          tone={pressed ? 'default' : 'muted'}
          numeric
          numberOfLines={1}
          style={styles.summaryText}
        >
          {text}
        </Text>
      )}
    </Pressable>
  );
}

type DayItem = { kind: 'task'; task: GridTask } | { kind: 'event'; event: SearchableEvent };

/**
 * A day's events and tasks as one timetable. Each list arrives in its own order; this merges them,
 * all-day before timed, and an event before a task due at the minute it starts.
 */
function byTime(day: AgendaDay<SearchableEvent>): DayItem[] {
  const at = (item: DayItem) =>
    item.kind === 'event'
      ? item.event.allDay
        ? -Infinity
        : item.event.startMs
      : item.task.allDay
        ? -Infinity
        : item.task.dueMs!;
  const items: DayItem[] = [
    ...day.events.map((event) => ({ kind: 'event' as const, event })),
    ...day.tasks.map((task) => ({ kind: 'task' as const, task })),
  ];
  // Stable, so equal readings keep events ahead of tasks and each list's own order.
  return items.sort((a, b) => (at(a) === at(b) ? 0 : at(a) < at(b) ? -1 : 1));
}

function utcDate(day: AgendaDay<SearchableEvent>): Date {
  return new Date(Date.UTC(day.year, day.month - 1, day.day));
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl + spacing.xl },
  day: { paddingBottom: spacing.xs },
  // More space above a head than below it, so a head belongs to what follows it.
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: 14,
    paddingBottom: 6,
  },
  headName: { flexShrink: 0 },
  summary: { flexShrink: 1, minHeight: 24, justifyContent: 'center' },
  summaryText: { fontSize: 12.5, textAlign: 'right' },
  nothing: { paddingVertical: spacing.sm },
  empty: { padding: spacing.md, paddingTop: spacing.xl, gap: spacing.xs },
});
