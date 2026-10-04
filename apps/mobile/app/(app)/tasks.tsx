import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { instantToZoned } from '@kairos/core';
import {
  Button,
  Chevron,
  eventTaskLabel,
  groupTasks,
  MIN_TARGET,
  spacing,
  taskDueLabel,
  TaskRow,
  Text,
  useColour,
} from '@kairos/ui';
import type { TextTone } from '@kairos/ui';
import { useHomeTimeZone } from '../../src/home-time-zone';
import { SettingsPage } from '../../src/settings-page';
import { useTaskEditor } from '../../src/task-editor';
import { useTaskStore } from '../../src/task-store';
import type { StoredTask } from '../../src/task-store';

/**
 * The Tasks tab (#467, FR-14): everything due, and everything with no date, in one list.
 *
 * It stands in the Settings frame, its title closed by the 2dp rule, with the `+` plate at the
 * far end of the title's row — the board's `New`, the one loaded control on the screen. The list
 * reads in the order a person asks: **Overdue**, **Today**, one group per later date, **No date**,
 * then **Done** collapsed at the foot. Each head carries a tabular count, the agenda's head.
 *
 * Overdue is named in `danger` ink, the word carrying it as well as the ink; Today carries the
 * cord, as on the agenda. **An overdue task is moved here and nowhere else**: on the board it stays
 * on the day it was due.
 *
 * A row ticks from its own 44dp checkbox and opens the task sheet from the rest of it; its muted
 * line says when it is due, or, for an event's task, the event and when it starts (ADR-022). Done tasks
 * are always kept here, under `Done`, whatever the board's Done tasks setting says.
 */
export default function TasksScreen() {
  const colour = useColour();
  const store = useTaskStore();
  const editor = useTaskEditor();
  const timeZone = useHomeTimeZone();
  const [showDone, setShowDone] = useState(false);

  const todayKey = useMemo(() => {
    const today = instantToZoned(Date.now(), timeZone);
    return [today.year, today.month, today.day]
      .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
      .join('-');
  }, [timeZone]);
  const groups = useMemo(
    () => groupTasks(store.tasks, todayKey, timeZone),
    [store.tasks, todayKey, timeZone],
  );
  const headFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
    [],
  );

  const row = (task: StoredTask) => (
    <TaskRow
      key={task.id}
      task={task}
      detail={
        task.eventTitle === undefined
          ? taskDueLabel(task, timeZone)
          : eventTaskLabel(task.eventTitle, task, timeZone)
      }
      onToggle={() => store.setDone(task.id, !task.done)}
      onPress={() => editor.open(task)}
    />
  );

  return (
    <SettingsPage
      title="Tasks"
      action={
        <Button
          label="New task"
          icon="plus"
          large
          disabled={!store.ready}
          onPress={() => editor.open()}
        />
      }
      sheets={editor.sheet}
    >
      {!store.ready ? null : store.tasks.length === 0 ? (
        <View style={styles.empty}>
          <Text variant="body" tone="muted">
            Nothing to do yet.
          </Text>
          <Text variant="caption" tone="muted">
            Press + to add a task. Give it a date and it shows on the calendar too.
          </Text>
        </View>
      ) : (
        <>
          {groups.open.map((group) => {
            const head = groupHead(group.key, headFormat);
            return (
              <View key={group.key}>
                <View accessibilityRole="header" style={styles.head}>
                  <View
                    style={[
                      styles.cord,
                      group.key === 'today' && { backgroundColor: colour.accent },
                    ]}
                  />
                  <Text
                    variant="label"
                    tone={head.tone}
                    caps
                    numberOfLines={1}
                    style={styles.headName}
                  >
                    {head.name}
                  </Text>
                  <Text variant="label" tone="muted" numeric>
                    {String(group.tasks.length)}
                  </Text>
                </View>
                {group.tasks.map(row)}
              </View>
            );
          })}

          {groups.done.length === 0 ? null : (
            <View>
              {/* The one head that is a control: it opens the done tasks under it. Collapsed
                  first, because what is left to do is what the tab is for. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Done, ${groups.done.length}`}
                accessibilityState={{ expanded: showDone }}
                aria-expanded={showDone}
                onPress={() => setShowDone((shown) => !shown)}
                style={[styles.head, styles.doneHead]}
              >
                <View style={styles.cord} />
                <Text variant="label" tone="muted" caps numberOfLines={1} style={styles.headName}>
                  Done
                </Text>
                <Text variant="label" tone="muted" numeric>
                  {String(groups.done.length)}
                </Text>
                <Chevron direction={showDone ? 'up' : 'down'} ink={colour.textMuted} />
              </Pressable>
              {showDone ? groups.done.map(row) : null}
            </View>
          )}
        </>
      )}
    </SettingsPage>
  );
}

/** What a group's head says, and in which ink. */
function groupHead(key: string, format: Intl.DateTimeFormat): { name: string; tone: TextTone } {
  if (key === 'overdue') return { name: 'Overdue', tone: 'danger' };
  if (key === 'today') return { name: 'Today', tone: 'accent' };
  if (key === 'none') return { name: 'No date', tone: 'muted' };
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  // A civil date formatted in UTC, the agenda's own trick, so the head cannot drift by a day.
  return { name: format.format(new Date(Date.UTC(year, month - 1, day))), tone: 'muted' };
}

const styles = StyleSheet.create({
  // The agenda's head: more space above it than below, so a head belongs to what follows.
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  doneHead: { minHeight: MIN_TARGET },
  cord: { width: 3, alignSelf: 'stretch', minHeight: 14, backgroundColor: 'transparent' },
  headName: { flexShrink: 1, flexGrow: 1 },
  empty: { paddingTop: spacing.xl, gap: spacing.xs },
});
