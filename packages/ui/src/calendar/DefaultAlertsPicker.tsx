import { StyleSheet } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { spacing } from '../tokens';
import { AlertList } from './AlertList';
import { alertOffsets } from './alerts';

export interface DefaultAlertsPickerProps {
  /** Which of the two defaults is being set. `null` closes the sheet. */
  kind: 'timed' | 'allDay' | null;
  value: readonly number[];
  onChange: (alerts: number[]) => void;
  onDismiss: () => void;
  /** The hour the working day starts (FR-15), which is when an all-day alert lands. */
  startHour: number;
  locale?: string;
  bottomInset?: number;
}

/**
 * The alerts a new event starts with (FR-15's sixth setting, FR-6's other half).
 *
 * **One kind at a time, because the two are read on different rows and set on different days.**
 * A sheet holding both lists would be twelve 44dp rows on a sheet capped at 85% of the screen,
 * so the reader would be scrolling a list inside a scrolling sheet to reach the second half —
 * the nested scroller the docked plane exists to avoid. The row that was pressed says which
 * list this is, and so does the title.
 *
 * **It is a set, not a single time.** FR-15 says "default alert times", and an event may carry
 * several alerts, so the default is exactly the same shape an event's alerts are — which means
 * a person setting one is using the control they will meet again on the sheet, and "no default"
 * is simply the empty set rather than a `None` row that has to be reasoned about.
 *
 * `WorkingHoursPicker` is the shape this copies: the whole content is the control, so there is
 * no docked plane and no form to strand, and `Done` commits nothing — every press has already
 * been reported.
 */
export function DefaultAlertsPicker({
  kind,
  value,
  onChange,
  onDismiss,
  startHour,
  locale,
  bottomInset,
}: DefaultAlertsPickerProps) {
  if (kind === null) return null;

  const allDay = kind === 'allDay';
  const label = allDay ? 'All-day event alerts' : 'Timed event alerts';

  return (
    <Sheet
      visible
      title={label}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={<Button label="Done" variant="quiet" onPress={onDismiss} />}
    >
      <AlertList
        label={label}
        offsets={alertOffsets(allDay, startHour)}
        value={value}
        onChange={onChange}
        allDay={allDay}
        locale={locale}
      />

      {/* What a default does and, as plainly, what it does not: an event already on the board
          keeps the alerts it was saved with. A setting that appeared to reach backwards would
          be the more dangerous reading of the two. */}
      <Text variant="caption" tone="muted" style={styles.note}>
        What a new {allDay ? 'all-day ' : ''}event starts with. Events already on the calendar keep
        the alerts they were saved with.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: spacing.md },
});
