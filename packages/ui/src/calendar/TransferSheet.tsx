import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { OverlayMark } from './OverlayMark';

/** Which way the file goes: out of one of the account's calendars, or into one. */
export type TransferDirection = 'export' | 'import';

export interface TransferCalendar {
  id: string;
  name: string;
  colour: string;
}

/**
 * Where the transfer has got to. The screen holds it; the sheet only says it.
 *
 * `choose`: which calendar. `working`: the server has it. `failed`: nothing was done. `imported`: an import's result — `skipped` holds each
 * unread event's reason, one entry per event. `imported` counts only events new to the calendar;
 * `updated`, the ones it already had, which an import replaces by UID rather than duplicating.
 */
export type TransferStep =
  | { kind: 'choose' }
  | { kind: 'working'; calendarName: string }
  | { kind: 'failed'; calendarName: string }
  | {
      kind: 'imported';
      calendarName: string;
      imported: number;
      updated: number;
      skipped: readonly string[];
    };

export interface TransferSheetProps {
  visible: boolean;
  direction: TransferDirection;
  /** The picked file's own name, for an import. User content: read as written, never in caps. */
  fileName?: string;
  calendars: readonly TransferCalendar[];
  step: TransferStep;
  onChoose: (calendarId: string) => void;
  /** An import's last row: into a new calendar, made an overlay (#655). Left out, no row. */
  onChooseNewOverlay?: () => void;
  onRetry: () => void;
  onDismiss: () => void;
  /** The sheet has left the screen: `Sheet`'s `onClosed`, for what opens the share sheet. */
  onClosed?: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * A calendar in or out as an `.ics` file (#72, FR-10), from Settings → Calendar.
 *
 * **The calendar rows are `ScopeList`'s: each is the press that chooses it,** because pressing
 * `Import a file` or `Export a calendar` already made the decision and a radio plus a confirm
 * would ask for it twice. Each carries its calendar's mark, the way `CalendarList` draws it.
 *
 * **An import can also make a new overlay** (#655, ADR-033): a last row, led by the overlay's own
 * rod, for somebody else's schedule — a timetable, a rota — that should not clash with the
 * person's own. It is a row rather than a switch because it is a destination like the others.
 *
 * **An import's result stays in the sheet** (owner, 2026-09-19): how many came in, and every
 * reason an event could not be read, grouped with its count. The notice strip is one line, and a
 * skipped event with no reason given is only a number somebody cannot act on.
 */
export function TransferSheet({
  visible,
  direction,
  fileName,
  calendars,
  step,
  onChoose,
  onChooseNewOverlay,
  onRetry,
  onDismiss,
  onClosed,
  bottomInset,
  topInset,
}: TransferSheetProps) {
  const colour = useColour();
  const exporting = direction === 'export';

  return (
    <Sheet
      visible={visible}
      title={exporting ? 'Export calendar' : 'Import file'}
      onDismiss={onDismiss}
      onClosed={onClosed}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={footer(step, direction, onRetry, onDismiss)}
    >
      {!exporting && fileName !== undefined ? (
        <Text variant="heading" style={styles.sentence}>
          {fileName}
        </Text>
      ) : null}

      {step.kind === 'choose' ? (
        <>
          <Text variant="body" tone="muted" style={styles.sentence}>
            {exporting
              ? 'Which calendar goes into the file?'
              : 'Which calendar should its events go into?'}
          </Text>
          <View style={[styles.group, { borderColor: colour.border }]}>
            {calendars.map((calendar, index) => (
              <Pressable
                key={calendar.id}
                accessibilityRole="button"
                accessibilityLabel={(exporting ? 'Export, ' : 'Import into, ') + calendar.name}
                onPress={() => onChoose(calendar.id)}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                  pressed && { backgroundColor: colour.surfaceMuted },
                ]}
              >
                <View style={[styles.mark, { backgroundColor: calendar.colour }]} />
                <Text variant="body" style={styles.name}>
                  {calendar.name}
                </Text>
              </Pressable>
            ))}
            {!exporting && onChooseNewOverlay !== undefined ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Import into, a new overlay calendar"
                onPress={onChooseNewOverlay}
                style={({ pressed }) => [
                  styles.row,
                  calendars.length > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                  pressed && { backgroundColor: colour.surfaceMuted },
                ]}
              >
                <OverlayMark colour={colour.textMuted} />
                <Text variant="body" style={styles.name}>
                  New overlay calendar
                </Text>
              </Pressable>
            ) : null}
          </View>
          {!exporting && onChooseNewOverlay !== undefined ? (
            <Text variant="caption" tone="muted" style={styles.sentence}>
              An overlay is drawn as somebody else’s schedule, beside your events. It is never a
              clash or busy time.
            </Text>
          ) : null}
        </>
      ) : step.kind === 'working' ? (
        <Text variant="body" tone="muted" style={styles.sentence}>
          {exporting ? `Exporting ${step.calendarName}…` : `Importing into ${step.calendarName}…`}
        </Text>
      ) : step.kind === 'failed' ? (
        <Text variant="body" tone="danger" style={styles.sentence}>
          {`Kairos can’t reach your account right now, so nothing was ${exporting ? 'exported' : 'imported'}.`}
        </Text>
      ) : (
        <ImportResult step={step} />
      )}
    </Sheet>
  );
}

function ImportResult({ step }: { step: Extract<TransferStep, { kind: 'imported' }> }) {
  const reasons = countReasons(step.skipped);
  return (
    <View style={styles.sentence}>
      <Text variant="body">{resultSentence(step)}</Text>
      {reasons.length > 0 ? (
        <View style={styles.reasons}>
          <Text variant="body" tone="muted">
            {`${step.skipped.length} couldn’t be read:`}
          </Text>
          {reasons.map(([reason, count]) => (
            <Text key={reason} variant="body" tone="muted" style={styles.reason}>
              {count > 1 ? `${reason} (${count})` : reason}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function resultSentence(step: Extract<TransferStep, { kind: 'imported' }>): string {
  const { imported, updated, calendarName } = step;
  if (imported === 0 && updated === 0) {
    return step.skipped.length === 0
      ? 'The file had no events in it, so nothing was imported.'
      : `0 events imported into ${calendarName}.`;
  }
  const one = updated === 1;
  if (imported === 0) {
    return `${plural(updated, 'event')} ${one ? 'was' : 'were'} already in ${calendarName} and ${one ? 'was' : 'were'} updated.`;
  }
  const added = `${plural(imported, 'event')} imported into ${calendarName}.`;
  if (updated === 0) return added;
  return `${added} ${updated} ${one ? 'was' : 'were'} already there and ${one ? 'was' : 'were'} updated.`;
}

function footer(
  step: TransferStep,
  direction: TransferDirection,
  onRetry: () => void,
  onDismiss: () => void,
) {
  const cancel = <Button label="Cancel" variant="quiet" onPress={onDismiss} />;
  switch (step.kind) {
    case 'choose':
      return cancel;
    case 'working':
      return <Button label={direction === 'export' ? 'Exporting…' : 'Importing…'} disabled />;
    case 'failed':
      return (
        <>
          {cancel}
          <Button label="Try again" onPress={onRetry} />
        </>
      );
    case 'imported':
      return <Button label="Done" onPress={onDismiss} />;
  }
}

/** Each distinct reason with how many events gave it, in the order they first appeared. */
function countReasons(skipped: readonly string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const reason of skipped) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts];
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

const styles = StyleSheet.create({
  sentence: { paddingVertical: spacing.sm },
  // Hairline rows straight on the paper, a rule above and below the set (#507): no plate.
  group: { borderTopWidth: 1, borderBottomWidth: 1 },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  // `CalendarList`'s mark: 3dp, one body line tall, never a ground.
  mark: { width: 3, height: 20 },
  name: { flex: 1 },
  reasons: { paddingTop: spacing.sm },
  reason: { paddingLeft: spacing.md },
});
