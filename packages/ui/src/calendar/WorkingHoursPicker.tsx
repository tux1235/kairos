import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { Wheel, WheelGroup } from '../components/Wheel';
import { spacing } from '../tokens';
import { hourOptions } from './wheel-options';
import { setWorkingEnd, setWorkingStart } from './working-hours';
import type { WorkingHours } from './working-hours';

export interface WorkingHoursPickerProps {
  visible: boolean;
  value: WorkingHours;
  onChange: (hours: WorkingHours) => void;
  onDismiss: () => void;
  locale?: string;
  bottomInset?: number;
}

/**
 * When the working day starts and when it ends (FR-15).
 *
 * **Two wheel groups, not one.** A group draws a single selection band across its columns because
 * a group is one value — an hour and its minute make a time. A start and an end are two values
 * that happen to sit side by side, so they get a band each and a name each, and the reader is
 * never asked whether the band under `17` belongs to the same reading as the one under `09`.
 *
 * **The wheels are the sheet, so there is no docked plane here.** The plane exists because a
 * picker opening inside a scrolling form pushes the rows past it below an edge nothing can
 * scroll to; this sheet has no form to strand — its whole content is the two columns — so
 * docking would be the construction without the reason for it.
 *
 * **The columns are cut so a wheel cannot be left on an impossible day**: the start offers
 * `00`–`22` and the end `01`–`23`, and crossing them carries the other value rather than
 * refusing the spin (`working-hours.ts`). A control that snaps back tells the user they were
 * wrong; one that moves the other end tells them what they asked for.
 *
 * Nothing is committed by `Done`. The value has been the caller's since the wheel came to rest,
 * which is what the editor's own picker does — a plate here would offer a decision that has
 * already been taken.
 */
export function WorkingHoursPicker({
  visible,
  value,
  onChange,
  onDismiss,
  locale,
  bottomInset,
}: WorkingHoursPickerProps) {
  if (!visible) return null;

  const hours = hourOptions(locale);

  return (
    <Sheet
      visible
      title="Working hours"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={<Button label="Done" variant="quiet" onPress={onDismiss} />}
    >
      <View style={styles.columns}>
        <View style={styles.column}>
          <Text variant="label" tone="muted" caps numberOfLines={1}>
            Starts
          </Text>
          <WheelGroup>
            <Wheel
              label="Working day start"
              options={hours.slice(0, 23)}
              value={value.startHour}
              onChange={(startHour) => onChange(setWorkingStart(value, startHour))}
            />
          </WheelGroup>
        </View>

        <View style={styles.column}>
          <Text variant="label" tone="muted" caps numberOfLines={1}>
            Ends
          </Text>
          <WheelGroup>
            <Wheel
              label="Working day end"
              options={hours.slice(1)}
              value={value.endHour}
              onChange={(endHour) => onChange(setWorkingEnd(value, endHour))}
            />
          </WheelGroup>
        </View>
      </View>

      {/* The setting says what it does. Working hours that changed nothing a user could see
          would be a control that only pretends to be one — and this is the whole of what they
          reach today: reminders (FR-6) are the next thing to read them. */}
      <Text variant="caption" tone="muted" style={styles.note}>
        A new event from the board starts at the beginning of the working day.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // Side by side, because a start and an end are read together and a stacked pair would put
  // 440dp of wheel on a sheet capped at 85% of the screen.
  columns: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.sm },
  column: { flex: 1, minWidth: 0 },
  note: { paddingTop: spacing.md },
});
