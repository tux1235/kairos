import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { TimeWheel } from '../calendar/DateTimeWheels';
import { Disclosure, PickerPlane } from '../calendar/EventEditor';
import type { TimeOfDay } from '../calendar/event-draft';
import { spacing } from '../tokens';
import { timeOfDayLabel } from './schedule-labels';

export interface AvailabilityLinkValue {
  /** What respondents see the link called. */
  name: string;
  /** The daily hours people mark inside, in the job's zone. */
  from: TimeOfDay;
  to: TimeOfDay;
}

export interface AvailabilityLinkSheetProps {
  visible: boolean;
  value: AvailabilityLinkValue;
  onChange: (value: AvailabilityLinkValue) => void;
  /** The link is being made. The action holds still until it ends. */
  busy: boolean;
  /** Why the last attempt made no link, in words meant for a person. */
  error: string | null;
  onMake: () => void;
  onDismiss: () => void;
  /** The sheet has left the screen: the link is shared then, as iOS can't present over it. */
  onClosed?: () => void;
  bottomInset?: number;
  topInset?: number;
  locale?: string;
}

type Picker = 'from' | 'to';

const PICKER_NAME: Record<Picker, string> = { from: 'Daily from', to: 'Daily to' };

/**
 * Making a job's availability link (#469, D-2; owner, through Impeccable `shape`, 2026-10-09).
 *
 * **One link for everyone in the job**, so the sheet asks only what the link itself needs: its
 * name, which is all of the job a respondent sees, and the daily hours they mark inside. Both
 * arrive filled in. The lead says the one consequence a coordinator can't see from here: the
 * hours bound the whole job, since time nobody was asked about is never counted free (#462).
 * The hours open on the docked plane, as `SessionSheet`'s window does.
 */
export function AvailabilityLinkSheet({
  visible,
  value,
  onChange,
  busy,
  error,
  onMake,
  onDismiss,
  onClosed,
  bottomInset,
  topInset,
  locale,
}: AvailabilityLinkSheetProps) {
  const [showing, setShowing] = useState<Picker | null>(null);
  const toggle = (picker: Picker) => setShowing((open) => (open === picker ? null : picker));
  const close = () => setShowing(null);

  return (
    <Sheet
      visible={visible}
      title="Ask for availability"
      onDismiss={onDismiss}
      onClosed={onClosed}
      bottomInset={bottomInset}
      topInset={topInset}
      onPlaneClose={close}
      plane={
        showing === null ? undefined : (
          <PickerPlane title={PICKER_NAME[showing]} onDone={close}>
            <TimeWheel
              label={PICKER_NAME[showing]}
              value={value[showing]}
              onChange={(time) => onChange({ ...value, [showing]: time })}
              locale={locale}
            />
          </PickerPlane>
        )
      }
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
      footer={
        <>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label={busy ? 'Making…' : 'Make the link'} disabled={busy} onPress={onMake} />
        </>
      }
    >
      <Text variant="body" style={styles.lead}>
        Everyone in the job gets the same link and marks when they’re busy, without an account.
        Sessions are placed only inside the daily hours below.
      </Text>
      <Field label="Link name">
        <TextField
          label="Link name"
          value={value.name}
          onChange={(name) => onChange({ ...value, name })}
          placeholder="Availability"
        />
      </Field>
      <Field label="Daily from">
        <Disclosure
          name={PICKER_NAME.from}
          value={timeOfDayLabel(value.from, locale)}
          open={showing === 'from'}
          onPress={() => toggle('from')}
        />
      </Field>
      <Field label="Daily to" last>
        <Disclosure
          name={PICKER_NAME.to}
          value={timeOfDayLabel(value.to, locale)}
          open={showing === 'to'}
          onPress={() => toggle('to')}
        />
      </Field>
      <Text variant="caption" tone="muted" style={styles.note}>
        People see the link’s name and the job’s dates and hours, nothing else. It closes after the
        last day.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.sm },
  note: { paddingTop: spacing.md },
});
