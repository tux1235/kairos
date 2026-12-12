import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { TextField } from '../components/TextField';
import { Text } from '../components/Text';
import { clockFormat } from './clock';
import { DateWheel, TimeWheel } from './DateTimeWheels';
import { Disclosure, PickerPlane } from './EventEditor';
import { TaskGroupList } from './TaskGroupList';
import {
  orderGroups,
  setTaskDate,
  setTaskDue,
  setTaskGroup,
  setTaskTime,
  setTaskTimed,
  taskDueDate,
  taskDueLabel,
  taskDueTime,
  taskNotes,
} from './tasks';
import type { NamedTaskGroup, TaskDraft } from './tasks';
import { MIN_TARGET, spacing } from '../tokens';

/** What the pop-up is setting (#657), and the name its reading and its wheel carry. */
type Plane = 'day' | 'time' | 'notes';
const PLANE_NAME: Record<Plane, string> = { day: 'Due date', time: 'Due time', notes: 'Notes' };

export interface TaskSheetProps {
  /** The task being edited, or `null` for no sheet. */
  draft: TaskDraft | null;
  onChange: (draft: TaskDraft) => void;
  /**
   * Save, with the draft to save: `draft` as it stands, or with a group typed and not yet made
   * put in it (#591).
   */
  onSave: (draft: TaskDraft) => void;
  onDismiss: () => void;
  /** Offered only for a task that exists. */
  onDelete?: () => void;
  /**
   * The person's task groups (#537). Given, the sheet has a Group row; left out, it has none, as
   * on a surface that has no groups to offer.
   */
  groups?: readonly NamedTaskGroup[];
  /** The viewer's IANA zone: the due's date and time are read and set in it. */
  timeZone: string;
  locale?: string;
  bottomInset?: number;
  topInset?: number;
}

/**
 * A task, on the editor's sheet (#467, FR-14): a title, and when it is due.
 *
 * **The rows are the editor's own**, because a task's due is a date and maybe a time, which the
 * event editor already sets: a `Due` switch, and once it is on, the date as a `Disclosure` over
 * the date wheel's pop-up and a `Time` switch. Left off, the task is due that date, all day;
 * turned on, it is due at a time, set on the time wheel's pop-up (#657). Turning Time on opens its wheel, since
 * the switch was the question "at what time?" and the wheel is the answer. Turning Due on opens
 * nothing (#590): it sets today, and the date wheel docked over the Time switch, so nobody found
 * the time. The Date row opens the date wheel.
 *
 * Save stays the one loaded member and is held back until there is a title: a task with no words
 * is nothing to tick off, and the server refuses an empty one. Delete is the ruled `danger`
 * button, on a task that exists. Ticking a task done is the row's checkbox, on the Tasks tab and
 * in the agenda, not this sheet's.
 *
 * **An event's task has no due of its own** (ADR-022): it is due when its occurrence starts, and
 * moves when the event does. So where the Due rows would be, the sheet says `With Chemistry lab`
 * and when that is, in ink rather than the cord, because nothing here changes it.
 *
 * **The Group row** (#537, ADR-028) reads the task's group, or `None`, and opens `TaskGroupList`
 * under itself: a choice list with a field to type a new group in, so it stays in the form.
 * An event's task can be in a group too; the two are independent.
 *
 * **The Notes row** (#762, owner through `shape`, 2026-10-19) is the event editor's Notes tile
 * (#697) as a row: up to three lines of the note, or a quiet `Add notes`, opening the `Notes`
 * pop-up's one multi-line field. What is typed is the draft's as it is typed, so Done, a tap
 * outside and Back all keep it; Save saves it with the rest. A shopping list stays a list.
 */
export function TaskSheet({
  draft,
  onChange,
  onSave,
  onDismiss,
  onDelete,
  groups,
  timeZone,
  locale,
  bottomInset,
  topInset,
}: TaskSheetProps) {
  const [showing, setShowing] = useState<Plane | null>(null);
  const [choosingGroup, setChoosingGroup] = useState(false);
  // A group's name typed in the Group list and not yet made: Save makes it (#591).
  const [typedGroup, setTypedGroup] = useState('');
  const clock = useMemo(() => clockFormat(locale, timeZone), [locale, timeZone]);
  const dayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone,
      }),
    [locale, timeZone],
  );

  if (draft === null) return null;

  const close = () => setShowing(null);
  const toggle = (plane: Plane) => setShowing((current) => (current === plane ? null : plane));
  const dismiss = () => {
    close();
    setChoosingGroup(false);
    setTypedGroup('');
    onDismiss();
  };
  // A group the store no longer has reads as none, as the Tasks tab files it (`groupTasks`).
  const group = groups?.find((it) => it.id === draft.groupId);
  const groupName = draft.newGroup ?? group?.name ?? 'None';
  const hasDue = draft.dueMs !== null;
  const timed = hasDue && !draft.allDay;
  const notes = taskNotes(draft.notes);

  return (
    <Sheet
      visible
      title={draft.id === null ? 'New task' : 'Edit task'}
      onDismiss={dismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      onPlaneClose={close}
      plane={
        showing === null || (showing !== 'notes' && !hasDue) ? undefined : (
          <PickerPlane title={PLANE_NAME[showing]} onDone={close}>
            {showing === 'notes' ? (
              <TextField
                label={PLANE_NAME.notes}
                value={draft.notes ?? ''}
                onChange={(notes) => onChange({ ...draft, notes })}
                placeholder="Add notes"
                multiline
                autoFocus
              />
            ) : showing === 'day' ? (
              <DateWheel
                label={PLANE_NAME.day}
                value={taskDueDate(draft, timeZone)}
                onChange={(date) => onChange(setTaskDate(draft, date, timeZone))}
                locale={locale}
              />
            ) : timed ? (
              <TimeWheel
                label={PLANE_NAME.time}
                value={taskDueTime(draft, timeZone)}
                onChange={(time) => onChange(setTaskTime(draft, time, timeZone))}
                locale={locale}
              />
            ) : null}
          </PickerPlane>
        )
      }
      footer={
        <>
          {onDelete === undefined ? null : (
            <View style={styles.deleteSlot}>
              <Button label="Delete" variant="danger" onPress={onDelete} />
            </View>
          )}
          <View style={styles.pair}>
            <Button label="Cancel" variant="quiet" onPress={dismiss} />
            <Button
              label="Save"
              disabled={draft.title.trim() === ''}
              onPress={() => {
                close();
                setChoosingGroup(false);
                setTypedGroup('');
                onSave(
                  typedGroup.trim() === ''
                    ? draft
                    : setTaskGroup(draft, { name: typedGroup }, groups ?? []),
                );
              }}
            />
          </View>
        </>
      }
    >
      <Field label="Title">
        <TextField
          label="Title"
          value={draft.title}
          onChange={(title) => onChange({ ...draft, title })}
          placeholder="What needs doing"
        />
      </Field>

      {groups === undefined ? null : (
        <>
          <Field label="Group">
            <Disclosure
              name="Group"
              value={groupName}
              open={choosingGroup}
              onPress={() => setChoosingGroup((open) => !open)}
            />
          </Field>
          {choosingGroup ? (
            <View style={styles.groups}>
              <TaskGroupList
                label="Group"
                groups={orderGroups(groups)}
                groupId={group?.id ?? null}
                newGroup={draft.newGroup ?? null}
                onChange={(choice) => onChange(setTaskGroup(draft, choice, groups))}
                onTyped={setTypedGroup}
              />
            </View>
          ) : null}
        </>
      )}

      {draft.event !== undefined ? (
        <Field label="Due">
          <View accessible style={styles.with}>
            <Text variant="body" numberOfLines={2}>
              With {draft.event}
            </Text>
            <Text variant="caption" tone="muted" numeric numberOfLines={1}>
              {taskDueLabel(draft, timeZone, locale)}
            </Text>
          </View>
        </Field>
      ) : (
        <>
          <Field label="Due">
            <Switch
              label="Due"
              value={hasDue}
              onChange={(on) => {
                onChange(setTaskDue(draft, on, timeZone, Date.now()));
                // No wheel opens: docked, it covered the Time switch below, and nobody found
                // that a task can be due at a time (#590). Today is set; Date opens the wheel.
                setShowing(null);
              }}
            />
          </Field>

          {hasDue ? (
            <>
              <Field label="Date">
                <Disclosure
                  name={PLANE_NAME.day}
                  value={dayLabel.format(new Date(draft.dueMs!))}
                  open={showing === 'day'}
                  onPress={() => toggle('day')}
                />
              </Field>

              <Field label="Time">
                <Switch
                  label="Time"
                  value={timed}
                  onChange={(on) => {
                    onChange(setTaskTimed(draft, on, timeZone));
                    setShowing(on ? 'time' : null);
                  }}
                />
              </Field>

              {timed ? (
                <Field label="At">
                  <Disclosure
                    name={PLANE_NAME.time}
                    value={clock.format(new Date(draft.dueMs!))}
                    open={showing === 'time'}
                    onPress={() => toggle('time')}
                  />
                </Field>
              ) : null}
            </>
          ) : null}
        </>
      )}

      <Field label="Notes" last>
        <Disclosure
          name={PLANE_NAME.notes}
          value={notes ?? 'Add notes'}
          spokenValue={notes ?? 'None'}
          lines={3}
          quiet={notes === undefined}
          open={showing === 'notes'}
          onPress={() => toggle('notes')}
        />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  deleteSlot: { marginRight: 'auto' },
  // Cancel and Save stay together, and go under Delete when the three don't fit a line (#647).
  pair: { flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
  // The choice list under its row, a step above the next field.
  groups: { paddingBottom: spacing.md },
  // The Due row's reading for an event's task: `Disclosure`'s floor-high row with no control in it.
  with: { flex: 1, minHeight: MIN_TARGET, justifyContent: 'center', gap: 2 },
});
