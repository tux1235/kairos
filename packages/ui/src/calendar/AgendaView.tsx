import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { clockFormat } from './clock';
import { EventRow } from './EventRow';
import { TaskRow } from './TaskRow';
import type { AgendaDay } from './agenda';
import type { SearchableEvent } from './search';
import type { GridTask } from './tasks';

export interface AgendaViewProps {
  /** Already bucketed and ordered by `buildAgenda`. This view draws them; it does not sort. */
  days: readonly AgendaDay<SearchableEvent>[];
  /** `YYYY-MM-DD` in the viewer's zone. Today's head carries the cord, never colour alone. */
  todayKey?: string;
  /** The viewer's IANA zone. Every clock reading on this screen is rendered in it. */
  timeZone: string;
  locale?: string;
  onSelect: (event: SearchableEvent) => void;
  /** A task's row was pressed: open the task sheet (#467). */
  onSelectTask?: (task: GridTask) => void;
  /** A task's checkbox was pressed: tick it done, or open it again. */
  onToggleTask?: (task: GridTask) => void;
}

/**
 * The agenda (FR-4): the month as a list, not as a grid.
 *
 * **The row is search's row** — the same `EventRow` component, not a second one that looks like
 * it. A list of events is one object in this product, and two implementations of it would drift
 * into two answers on two screens one tap apart.
 *
 * **A day with nothing on it is not drawn**, which `buildAgenda` has already decided. That is the
 * whole difference between this and the grid views beside it: a grid draws time and lets
 * emptiness show, and a list draws events. A run of dated heads with nothing under them would be
 * the calendar padding itself out.
 *
 * **The head carries the date and the count**, the count in tabular figures at the far end — the
 * search screen's own group head, because it is the same object doing the same job. It is what
 * answers "how much of this day is spoken for" without reading the rows.
 *
 * **Today's head carries the cord**, the 3dp accent line the board puts down today's column and
 * the picker puts beside the live view. Shape rather than tint: a head either has the cord or has
 * not, and that difference survives a monochrome bench and a colour-blind reader (NFR-6).
 *
 * **A day's tasks come before its events** (#467), as `TaskRow`s with their 44dp checkbox, and
 * the head's count is both. A day with only tasks due on it is drawn. **An event's own tasks are
 * under its row**, stepped in, with the same checkbox.
 *
 * The row shows when an event *starts* and not how long it runs. Under a dated head the question
 * a scan is asking is "what, and when" — the duration is one tap away in the editor, and a second
 * tabular reading on every row would cost the title the width it needs at 320dp.
 */
export function AgendaView({
  days,
  todayKey,
  timeZone,
  locale,
  onSelect,
  onSelectTask,
  onToggleTask,
}: AgendaViewProps) {
  const colour = useColour();
  // The events' own zone is the viewer's, and `EventRow` reads instants — so the clock is zoned
  // and the head is not. A head is written from civil fields formatted in UTC, the board
  // header's own trick, which is what keeps a date from drifting by a day at either end.
  const clock = useMemo(() => clockFormat(locale, timeZone), [locale, timeZone]);
  const headLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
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

  return (
    <ScrollView contentContainerStyle={styles.list}>
      {days.map((day) => (
        <View key={day.key}>
          <View accessibilityRole="header" style={styles.head}>
            <View
              testID={day.key === todayKey ? 'agenda-cord' : undefined}
              style={[styles.cord, day.key === todayKey && { backgroundColor: colour.accent }]}
            />
            <Text
              variant="label"
              tone={day.key === todayKey ? 'accent' : 'muted'}
              caps
              numberOfLines={1}
              style={styles.headName}
            >
              {headLabel.format(utcDate(day))}
            </Text>
            <Text variant="label" tone="muted" numeric>
              {String(day.tasks.length + day.events.length)}
            </Text>
          </View>

          {day.tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              time={task.allDay ? undefined : clock.format(new Date(task.dueMs!))}
              onToggle={() => onToggleTask?.(task)}
              onPress={() => onSelectTask?.(task)}
            />
          ))}

          {day.events.map((event) => (
            <View key={event.id}>
              <EventRow
                event={event}
                time={event.allDay ? 'All-day' : clock.format(new Date(event.startMs))}
                onPress={() => onSelect(event)}
              />
              {/* The event's own tasks (#467), under it and stepped in, so they read as its.
                  No time: they are due when the event above them starts. */}
              {event.tasks === undefined || event.tasks.length === 0 ? null : (
                <View style={styles.eventTasks}>
                  {event.tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      onToggle={() => onToggleTask?.(task)}
                      onPress={() => onSelectTask?.(task)}
                    />
                  ))}
                </View>
              )}
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

/** A day's civil fields as an instant, for the formatter that takes one. No zone is involved. */
function utcDate(day: AgendaDay<SearchableEvent>): Date {
  return new Date(Date.UTC(day.year, day.month - 1, day.day));
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
  // More space above a head than below it, so a head belongs to what follows it.
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  // Every head keeps the same left margin by way of the cord's own transparent width, so the
  // list does not step in and out as today passes.
  cord: { width: 3, alignSelf: 'stretch', minHeight: 14, backgroundColor: 'transparent' },
  headName: { flexShrink: 1, flexGrow: 1 },
  // One step in from the event's row, so its tasks hang from it.
  eventTasks: { paddingLeft: spacing.md },
  empty: { padding: spacing.md, paddingTop: spacing.xl, gap: spacing.xs },
});
