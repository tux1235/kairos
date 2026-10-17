import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { instantToZoned } from '@kairos/core';
import {
  Button,
  Chevron,
  ClearDoneSheet,
  clockFormat,
  eventTaskLabel,
  groupTasks,
  MIN_TARGET,
  spacing,
  taskDayKey,
  taskDueLabel,
  NewTaskGroupSheet,
  TaskGroupSheet,
  TaskRow,
  Text,
  useColour,
  useMinuteTick,
  headingLevel,
} from '@kairos/ui';
import type { TextTone } from '@kairos/ui';
import { useHomeTimeZone } from '../../src/home-time-zone';
import { useNotices } from '../../src/notices';
import { SettingsPage } from '../../src/settings-page';
import { useTaskEditor } from '../../src/task-editor';
import { useTaskStore } from '../../src/task-store';
import type { StoredTask } from '../../src/task-store';
import { useTabTutorial } from '../../src/tutorials';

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
 * are always kept here, under `Done`, whatever the board's Done tasks setting says. `Clear`, at the
 * end of Done's head, deletes them all once a sheet that names how many is confirmed (#535).
 *
 * **The person's own groups come first** (#537, ADR-028; owner, 2026-10-08), in their order, each
 * with the date heads' look and a plain `Edit` ending it, as `Clear` ends Done's. A task in a group
 * is listed there and nowhere else, its own line saying when it is due, and red when overdue; the
 * date groups below hold the tasks in none. A group with nothing open keeps its head and says so,
 * so it can still be renamed or deleted. `Edit` opens `TaskGroupSheet`.
 */
export default function TasksScreen() {
  const colour = useColour();
  const store = useTaskStore();
  const editor = useTaskEditor();
  const timeZone = useHomeTimeZone();
  const [showDone, setShowDone] = useState(false);
  const [clearingDone, setClearingDone] = useState(false);
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [makingGroup, setMakingGroup] = useState(false);
  const { say } = useNotices();
  const insets = useSafeAreaInsets();
  // The Tasks tab's three slides (#609), once its tasks are in.
  const tutorial = useTabTutorial('tasks', store.ready);

  // Re-read on the minute, or a tab left open past midnight keeps yesterday's Today group (#666).
  const minute = useMinuteTick();
  const todayKey = useMemo(() => {
    const today = instantToZoned(minute, timeZone);
    return [today.year, today.month, today.day]
      .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
      .join('-');
  }, [minute, timeZone]);
  const groups = useMemo(
    () => groupTasks(store.tasks, todayKey, timeZone, store.groups),
    [store.tasks, todayKey, timeZone, store.groups],
  );
  const edited = store.groups.find((group) => group.id === editingGroup);
  const headFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
    [],
  );

  const clock = useMemo(() => clockFormat(undefined, timeZone), [timeZone]);

  // The open count, beside the masthead's name in the spot pink, as the Tasks comp has it.
  const open = store.tasks.filter((task) => !task.done).length;

  // Under Today the head already says the day, so the line keeps only the event and the time
  // (`Chemistry lab · 14:00`, `18:00`), as the Tasks comp prints it. In a group no head says the
  // day, so an event's task gives its event and the whole date (`Chemistry lab · Tue 6 Oct · 14:00`).
  const row = (task: StoredTask, overdue = false, today = false, grouped = false) => (
    <TaskRow
      key={task.id}
      task={task}
      detail={
        today
          ? task.eventTitle
          : task.eventTitle === undefined
            ? taskDueLabel(task, timeZone)
            : grouped
              ? `${task.eventTitle} · ${taskDueLabel(task, timeZone)}`
              : eventTaskLabel(task.eventTitle, task, timeZone)
      }
      time={
        today && !task.allDay && task.dueMs !== null
          ? clock.format(new Date(task.dueMs))
          : undefined
      }
      // An event's task wears its event's ink as a dot before the event's name.
      eventColour={task.eventTitle === undefined ? undefined : task.eventColour}
      overdue={overdue}
      onToggle={() => store.setDone(task.id, !task.done)}
      onPress={() => editor.open(task)}
    />
  );

  return (
    <SettingsPage
      title="Tasks"
      kicker={store.ready && open > 0 ? `${open} open` : undefined}
      // On a row of their own above the name whenever the name at full size, its count and the
      // pair don't fit side by side, as on the month: beside them, `Tasks` was squeezed (#627).
      actionsAbove
      action={
        // One pair, level on their centres: the words of `New group`, then the round `+`. A plus
        // in the first read as two pluses side by side (owner, 2026-10-11, #627).
        <View style={styles.actions}>
          {/* A group made on its own, before any task is in it (owner, 2026-10-10, #591). */}
          <Button
            label="New group"
            variant="quiet"
            disabled={!store.ready}
            onPress={() => setMakingGroup(true)}
          />
          <Button
            label="New task"
            icon="plus"
            large
            disabled={!store.ready}
            onPress={() => editor.open()}
          />
        </View>
      }
      sheets={
        <>
          {tutorial.sheet}
          {editor.sheet}
          <ClearDoneSheet
            visible={clearingDone}
            count={groups.done.length}
            onDismiss={() => setClearingDone(false)}
            onConfirm={() => {
              const count = groups.done.length;
              groups.done.forEach((task) => store.remove(task.id));
              setClearingDone(false);
              say(count === 1 ? 'Deleted 1 done task.' : `Deleted ${count} done tasks.`);
            }}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <NewTaskGroupSheet
            visible={makingGroup}
            onMake={(name) => store.addGroup(name)}
            onDismiss={() => setMakingGroup(false)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <TaskGroupSheet
            key={edited?.id}
            group={
              edited === undefined
                ? null
                : {
                    id: edited.id,
                    name: edited.name,
                    count: store.tasks.filter((task) => task.groupId === edited.id).length,
                  }
            }
            onRename={(id, name) => store.renameGroup(id, name)}
            onDelete={(id) => {
              const name = edited?.name;
              const count = store.tasks.filter((task) => task.groupId === id).length;
              store.removeGroup(id);
              setEditingGroup(null);
              if (name !== undefined) say(groupDeleted(name, count));
            }}
            onDismiss={() => setEditingGroup(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
        </>
      }
    >
      {!store.ready ? null : store.tasks.length === 0 && store.groups.length === 0 ? (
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
          {groups.named.map(({ group, tasks }) => (
            <View key={group.id}>
              {/* A date head's look, ended by `Edit` as Done's head is by `Clear`: the head is
                  a heading, and the one control on it is a word that says what it does. */}
              <View style={styles.doneRow}>
                <View
                  accessibilityRole="header"
                  {...headingLevel(2)}
                  style={[styles.head, styles.groupHead]}
                >
                  <Text variant="title" numberOfLines={1} style={styles.headName}>
                    {group.name}
                  </Text>
                  <Text variant="label" tone="faint" numeric style={styles.count}>
                    {String(tasks.length)}
                  </Text>
                </View>
                <View style={styles.doneClear}>
                  <Button
                    label="Edit"
                    accessibilityLabel={`Edit group ${group.name}`}
                    variant="plain"
                    onPress={() => setEditingGroup(group.id)}
                  />
                </View>
              </View>
              {tasks.length === 0 ? (
                <Text
                  variant="caption"
                  tone="muted"
                  style={[styles.nothingOpen, { borderTopColor: colour.border }]}
                >
                  Nothing open.
                </Text>
              ) : (
                tasks.map((task) => row(task, isOverdue(task, todayKey, timeZone), false, true))
              )}
            </View>
          ))}

          {groups.open.map((group) => {
            const head = groupHead(group.key, headFormat);
            return (
              <View key={group.key}>
                <View accessibilityRole="header" {...headingLevel(2)} style={styles.head}>
                  <Text variant="title" tone={head.tone} numberOfLines={1} style={styles.headName}>
                    {head.name}
                  </Text>
                  <Text variant="label" tone="faint" numeric style={styles.count}>
                    {String(group.tasks.length)}
                  </Text>
                </View>
                {group.tasks.map((task) =>
                  row(task, group.key === 'overdue', group.key === 'today'),
                )}
              </View>
            );
          })}

          {groups.done.length === 0 ? null : (
            <View>
              {/* The one head that is a control: it opens the done tasks under it. Collapsed
                  first, because what is left to do is what the tab is for. `Clear` sits beside it
                  rather than inside it, so neither press can be taken for the other. */}
              <View style={styles.doneRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Done, ${groups.done.length}`}
                  accessibilityState={{ expanded: showDone }}
                  aria-expanded={showDone}
                  onPress={() => setShowDone((shown) => !shown)}
                  style={[styles.head, styles.doneHead]}
                >
                  <Text variant="title" tone="muted" numberOfLines={1} style={styles.headName}>
                    Done
                  </Text>
                  <Text variant="label" tone="faint" numeric style={styles.count}>
                    {String(groups.done.length)}
                  </Text>
                  <Chevron direction={showDone ? 'up' : 'down'} ink={colour.textMuted} />
                </Pressable>
                <View style={styles.doneClear}>
                  <Button
                    label="Clear"
                    accessibilityLabel="Clear done tasks"
                    variant="plain"
                    onPress={() => setClearingDone(true)}
                  />
                </View>
              </View>
              {showDone ? groups.done.map((task) => row(task)) : null}
            </View>
          )}
        </>
      )}
    </SettingsPage>
  );
}

/** Whether an open task's day has passed: in a group, its own row says so, in red. */
function isOverdue(task: StoredTask, todayKey: string, timeZone: string): boolean {
  const day = taskDayKey(task, timeZone);
  return !task.done && day !== null && day < todayKey;
}

/**
 * What deleting a group says. Its tasks stay, out of any group; an empty group had none, so it
 * says only that it went, not that tasks are "still here" (#650).
 */
function groupDeleted(name: string, tasks: number): string {
  return tasks === 0 ? `Deleted ${name}.` : `Deleted ${name}. Its tasks are still here.`;
}

/** What a group's head says, and in which ink. */
function groupHead(key: string, format: Intl.DateTimeFormat): { name: string; tone: TextTone } {
  if (key === 'overdue') return { name: 'Overdue', tone: 'danger' };
  if (key === 'today') return { name: 'Today', tone: 'default' };
  if (key === 'none') return { name: 'No date', tone: 'default' };
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  // A civil date formatted in UTC, the agenda's own trick, so the head cannot drift by a day.
  return { name: format.format(new Date(Date.UTC(year, month - 1, day))), tone: 'default' };
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // The Tasks comp's group head: the day heavy at 21dp, its count small and faint beside it. More
  // space above it than below, so a head belongs to what follows.
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    paddingTop: 14,
    paddingBottom: spacing.xs,
  },
  // Done's head takes the row; `Clear` ends it, the word alone. Its 44dp target is moved down by
  // half the head's uneven padding, so the word sits level with `Done` without making the head
  // taller, and its word ends near the rows' right edge rather than 20dp short.
  doneRow: { flexDirection: 'row' },
  doneClear: { paddingTop: 5, marginBottom: -5, marginRight: -spacing.md },
  doneHead: { flex: 1, minHeight: MIN_TARGET, alignItems: 'center' },
  // A group's head takes the row beside its `Edit`, as Done's does beside `Clear`.
  groupHead: { flex: 1, minHeight: MIN_TARGET, alignItems: 'center' },
  // A group with nothing open says so in a row's own place, so its head is not left hanging.
  nothingOpen: { borderTopWidth: 1, paddingVertical: spacing.sm },
  headName: { flexShrink: 1, fontSize: 21, letterSpacing: -0.6 },
  count: { fontWeight: '800' },
  empty: { paddingTop: spacing.xl, gap: spacing.xs },
});
