import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Field } from '../components/Field';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { OfferPlane } from '../plans/Offer';
import { FREE_TIME_OFFER } from '../plans/plans';
import { OverlayBar } from './OverlayBar';
import type { OverlayToggle } from './OverlayBar';
import type { MonthDensity } from './MonthView';

/** Whether done tasks are drawn on the board (#467). */
export type DoneTasks = 'show' | 'hide';

const DENSITY_OPTIONS = [
  { value: 'compact', label: 'Compact' },
  { value: 'full', label: 'Full' },
] as const satisfies readonly { value: MonthDensity; label: string }[];

const DONE_TASK_OPTIONS = [
  { value: 'show', label: 'Show' },
  { value: 'hide', label: 'Hide' },
] as const satisfies readonly { value: DoneTasks; label: string }[];

export interface DisplaySheetProps {
  visible: boolean;
  /** The subscribed feeds the board can lay over itself (#470). Absent rows when there are none. */
  overlays: readonly OverlayToggle[];
  onToggleOverlay: (id: string, shown: boolean) => void;
  /** Whether the day and week views screen the time that isn't free (D-4, #471). */
  freeTime: boolean;
  onFreeTimeChange: (shown: boolean) => void;
  /**
   * Free time isn't on the caller's plan (#717, ADR-034): turning it on offers Personal on a
   * pop-up instead, and nothing changes.
   */
  freeTimeLocked?: boolean;
  /** Opens Settings › Plans, from that offer. */
  onSeePlans?: () => void;
  /** How much of a day the month shows (FR-15). */
  density: MonthDensity;
  onDensityChange: (density: MonthDensity) => void;
  /** Whether done tasks are drawn (#467), on the band, the month and the agenda. */
  doneTasks: DoneTasks;
  onDoneTasksChange: (doneTasks: DoneTasks) => void;
  onDismiss: () => void;
  bottomInset?: number;
}

/**
 * What the board shows, behind the header's layers button (#507): which overlays are laid over
 * it, how dense the month is, and whether done tasks are drawn. The views themselves are the row
 * of pills under the header, so this sheet holds only what changes what is printed, not where.
 *
 * Overlays come first because they are the layers the button is named for, then free time, the
 * other layer (#471). Changing density or done tasks closes the sheet to show the board it
 * produces; a layer is toggled in place, because a person often turns several on or off at once.
 */
export function DisplaySheet({
  visible,
  overlays,
  onToggleOverlay,
  freeTime,
  onFreeTimeChange,
  freeTimeLocked = false,
  onSeePlans,
  density,
  onDensityChange,
  doneTasks,
  onDoneTasksChange,
  onDismiss,
  bottomInset,
}: DisplaySheetProps) {
  const [offering, setOffering] = useState(false);
  if (!visible) return null;

  return (
    <Sheet
      visible
      title="Show"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      plane={
        offering ? (
          <OfferPlane
            title="Free time"
            offer={FREE_TIME_OFFER}
            onDismiss={() => setOffering(false)}
            onSeePlans={() => {
              setOffering(false);
              onSeePlans?.();
            }}
          />
        ) : undefined
      }
      onPlaneClose={() => setOffering(false)}
    >
      {overlays.length === 0 ? null : (
        <Field label="Overlays">
          <View style={styles.control}>
            <OverlayBar overlays={overlays} onToggle={onToggleOverlay} />
          </View>
        </Field>
      )}
      <Field
        label="Free time"
        below={
          <Text variant="caption" tone="muted">
            On Day, 3 days and Week, screens the time that isn’t free: outside your hours, travel,
            buffers and rests. Set them in Settings, Calendar.
          </Text>
        }
      >
        <Switch
          label="Free time"
          value={freeTime}
          onChange={(shown) =>
            freeTimeLocked && shown ? setOffering(true) : onFreeTimeChange(shown)
          }
        />
      </Field>
      <Field
        label="Month"
        below={
          <Text variant="caption" tone="muted">
            Full shows every event and scrolls. Compact keeps the month on one screen.
          </Text>
        }
      >
        <View style={styles.control}>
          <Segmented
            label="Month density"
            options={DENSITY_OPTIONS}
            value={density}
            onChange={onDensityChange}
          />
        </View>
      </Field>
      <Field label="Done tasks" last>
        <View style={styles.control}>
          <Segmented
            label="Done tasks"
            options={DONE_TASK_OPTIONS}
            value={doneTasks}
            onChange={onDoneTasksChange}
          />
        </View>
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  control: { flex: 1 },
});
