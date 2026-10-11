import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { DateWheel, TimeWheel } from '../calendar/DateTimeWheels';
import { Disclosure, PickerPlane } from '../calendar/EventEditor';
import type { CivilDate, TimeOfDay } from '../calendar/event-draft';
import { spacing } from '../tokens';
import { civilDayLabel, timeOfDayLabel } from './schedule-labels';

/** One session as the sheet edits it: what was typed, not yet read. */
export interface SessionSheetValue {
  name: string;
  /** As typed. The screen reads it as whole minutes, and says so on the row if it is not. */
  minutes: string;
  /** Matched against a room's kind. Blank means the session needs no room. */
  roomKind: string;
  /** The pasted list, one name per line. */
  people: string;
  /** Who is invited but need not come (#489), pasted the same way. */
  optional: string;
  /** The one day, and the hours on it, the session must fall inside. `null` is anywhere. */
  window: { day: CivilDate; from: TimeOfDay; to: TimeOfDay } | null;
}

export interface SessionSheetProps {
  visible: boolean;
  /** `New session` or `Edit session`, and whether there is anything to delete. */
  isNew: boolean;
  value: SessionSheetValue;
  onChange: (value: SessionSheetValue) => void;
  /** How many people `value.people` names, as the screen reads the paste. */
  peopleCount: number;
  /** How many `value.optional` names who aren't already among the people. */
  optionalCount: number;
  /** The day a window starts on when it is first turned on: the job's first day. */
  firstDay: CivilDate;
  onSave: () => void;
  onDelete: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
  locale?: string;
}

type Picker = 'day' | 'from' | 'to';

const PICKER_NAME: Record<Picker, string> = {
  day: 'Window day',
  from: 'Window from',
  to: 'Window to',
};

/**
 * One session of a Schedule Job (#362): what it is, how long, where, when it may fall, and who
 * takes it.
 *
 * **Who takes it is a paste, not a checklist.** A school holds a list per subject, and 25 exams
 * each ticked against 200 names is not a task anyone finishes on a phone. The field takes one
 * name per line, the way a spreadsheet column pastes, and the count under it says how many people
 * that read as — the check that the paste landed whole.
 *
 * **Who may come is a second paste (#489, ADR-027)**, under the first: people invited who need not
 * come, whom the schedule may leave out when it can't fit everyone. A session can have nobody
 * required and everyone optional, the evening for thirty. A name in both lists is required, so the
 * count under this one leaves it out.
 *
 * **The window is one day and the hours on it.** It is the constraint a coordinator states ("Maths
 * on Monday morning"); a window across days is the job's own dates. Its wheels open on the docked
 * plane, as the event editor's do.
 */
export function SessionSheet({
  visible,
  isNew,
  value,
  onChange,
  peopleCount,
  optionalCount,
  firstDay,
  onSave,
  onDelete,
  onDismiss,
  bottomInset,
  topInset,
  locale,
}: SessionSheetProps) {
  const [showing, setShowing] = useState<Picker | null>(null);
  const span = value.window;
  const toggle = (picker: Picker) => setShowing((open) => (open === picker ? null : picker));
  const close = () => setShowing(null);

  return (
    <Sheet
      visible={visible}
      title={isNew ? 'New session' : 'Edit session'}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      onPlaneClose={close}
      plane={
        showing === null || span === null ? undefined : (
          <PickerPlane title={PICKER_NAME[showing]} onDone={close}>
            {showing === 'day' ? (
              <DateWheel
                label={PICKER_NAME.day}
                value={span.day}
                onChange={(day) => onChange({ ...value, window: { ...span, day } })}
                locale={locale}
              />
            ) : (
              <TimeWheel
                label={PICKER_NAME[showing]}
                value={span[showing]}
                onChange={(time) => onChange({ ...value, window: { ...span, [showing]: time } })}
                locale={locale}
              />
            )}
          </PickerPlane>
        )
      }
      footer={
        <>
          {isNew ? null : (
            <View style={styles.deleteSlot}>
              <Button label="Delete" variant="danger" onPress={onDelete} />
            </View>
          )}
          <View style={styles.pair}>
            <Button label="Cancel" variant="quiet" onPress={onDismiss} />
            <Button label="Save" onPress={onSave} />
          </View>
        </>
      }
    >
      <Field label="Name">
        <TextField
          label="Name"
          value={value.name}
          onChange={(name) => onChange({ ...value, name })}
          placeholder="Maths exam"
        />
      </Field>
      <Field label="Minutes">
        <TextField
          label="Minutes"
          kind="number"
          value={value.minutes}
          onChange={(minutes) => onChange({ ...value, minutes })}
          placeholder="90"
        />
      </Field>
      <Field label="Room kind">
        <TextField
          label="Room kind"
          value={value.roomKind}
          onChange={(roomKind) => onChange({ ...value, roomKind })}
          placeholder="No room needed"
        />
      </Field>
      <Field label="Only at a set time" last={span === null}>
        <Switch
          label="Only at a set time"
          value={span !== null}
          onChange={(on) => {
            close();
            onChange({
              ...value,
              window: on
                ? { day: firstDay, from: { hour: 9, minute: 0 }, to: { hour: 12, minute: 0 } }
                : null,
            });
          }}
        />
      </Field>
      {span === null ? null : (
        <>
          <Field label="Day">
            <Disclosure
              name={PICKER_NAME.day}
              value={civilDayLabel(span.day, locale)}
              open={showing === 'day'}
              onPress={() => toggle('day')}
            />
          </Field>
          <Field label="From">
            <Disclosure
              name={PICKER_NAME.from}
              value={timeOfDayLabel(span.from, locale)}
              open={showing === 'from'}
              onPress={() => toggle('from')}
            />
          </Field>
          <Field label="To" last>
            <Disclosure
              name={PICKER_NAME.to}
              value={timeOfDayLabel(span.to, locale)}
              open={showing === 'to'}
              onPress={() => toggle('to')}
            />
          </Field>
        </>
      )}
      <View style={styles.people}>
        <Field label="People">
          <View style={styles.paste}>
            <TextField
              label="People, one name per line"
              kind="names"
              multiline
              value={value.people}
              onChange={(people) => onChange({ ...value, people })}
              placeholder={'One name per line\nPaste a column from a spreadsheet'}
            />
            <Text variant="caption" tone="muted" numeric>
              {peopleCount === 1 ? '1 person' : `${peopleCount} people`}
            </Text>
          </View>
        </Field>
        <Field label="Optional" last>
          <View style={styles.paste}>
            <TextField
              label="Optional people, one name per line"
              kind="names"
              multiline
              value={value.optional}
              onChange={(optional) => onChange({ ...value, optional })}
              placeholder={'Invited, but it goes ahead without them'}
            />
            {optionalCount === 0 ? null : (
              <Text variant="caption" tone="muted" numeric>
                {`${optionalCount} optional`}
              </Text>
            )}
          </View>
        </Field>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  deleteSlot: { marginRight: 'auto' },
  // Cancel and Save stay together, and go under Delete when the three don't fit a line (#647).
  pair: { flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
  // The paste is the one group of its own: the times answer "when", this answers "who".
  people: { marginTop: spacing.sm },
  paste: { flex: 1, gap: spacing.xs },
});
