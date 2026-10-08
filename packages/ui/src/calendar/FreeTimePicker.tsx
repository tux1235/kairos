import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { BUFFER_CHOICES, RECOVERY_CHOICES, TRAVEL_CHOICES } from './free-time';
import type { FreeTimeSettings } from './free-time';

export interface FreeTimePickerProps {
  visible: boolean;
  value: FreeTimeSettings;
  onChange: (value: FreeTimeSettings) => void;
  onDismiss: () => void;
  bottomInset?: number;
}

const minutes = <T extends number>(value: T) => ({
  value,
  label: value === 0 ? 'None' : String(value),
  accessibilityLabel: value === 0 ? 'None' : `${value} minutes`,
});

const BUFFER_OPTIONS = BUFFER_CHOICES.map(minutes);
const TRAVEL_OPTIONS = TRAVEL_CHOICES.map(minutes);
const REST_OPTIONS = RECOVERY_CHOICES.map((choice, index) => ({
  value: index,
  label: choice === null ? 'Off' : `After ${choice.afterBusyMinutes / 60} h`,
  accessibilityLabel:
    choice === null
      ? 'Off'
      : `${choice.restMinutes} minutes after ${choice.afterBusyMinutes / 60} hours of events`,
}));

/**
 * What free time takes away around events (D-4, #471), behind the Calendar settings' Free time
 * row: the travel between two places, a buffer around every event, and a rest after a long run.
 *
 * Three rows of pills, the first day of the week's construction, each with its unit in its name
 * so the pills can be bare figures and fit five across at 320dp. Each choice applies as it is
 * pressed, as the working-day wheels do, so `Done` only closes the sheet. Travel comes first:
 * it is the one the radar reads too (D-5), and the one with a default that isn't none.
 */
export function FreeTimePicker({
  visible,
  value,
  onChange,
  onDismiss,
  bottomInset,
}: FreeTimePickerProps) {
  if (!visible) return null;
  const rest = RECOVERY_CHOICES.findIndex(
    (choice) =>
      choice === value.recovery ||
      (choice !== null &&
        value.recovery !== null &&
        choice.afterBusyMinutes === value.recovery.afterBusyMinutes &&
        choice.restMinutes === value.recovery.restMinutes),
  );

  return (
    <Sheet
      visible
      title="Free time"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={<Button label="Done" variant="quiet" onPress={onDismiss} />}
    >
      <Field
        label="Travel between places, min"
        below={
          <Text variant="caption" tone="muted">
            Kept before an event somewhere else from the one before. A fixed time, not a route.
          </Text>
        }
      >
        <View style={styles.control}>
          <Segmented
            label="Travel between places"
            options={TRAVEL_OPTIONS}
            value={value.travelMinutes}
            onChange={(travelMinutes) => onChange({ ...value, travelMinutes })}
          />
        </View>
      </Field>
      <Field label="Buffer around events, min">
        <View style={styles.control}>
          <Segmented
            label="Buffer around events"
            options={BUFFER_OPTIONS}
            value={value.bufferMinutes}
            onChange={(bufferMinutes) => onChange({ ...value, bufferMinutes })}
          />
        </View>
      </Field>
      <Field
        label="Rest after a long stretch"
        last
        below={
          <Text variant="caption" tone="muted">
            15 min after 2 h of events in a row, or 30 min after 3 h.
          </Text>
        }
      >
        <View style={styles.control}>
          <Segmented
            label="Rest after a long stretch"
            options={REST_OPTIONS}
            value={Math.max(0, rest)}
            onChange={(index) => onChange({ ...value, recovery: RECOVERY_CHOICES[index] ?? null })}
          />
        </View>
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  control: { flex: 1 },
});
