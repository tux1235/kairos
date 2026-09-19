import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';

/** Which way the file goes: out of one of the account's calendars, or into one. */
export type TransferDirection = 'export' | 'import';

export interface TransferCalendar {
  id: string;
  name: string;
  colour: string;
}

/** Changes to one occurrence the transfer will not carry as they are (#205, #223). */
export interface TransferLosses {
  cancelled: number;
  moved: number;
}

/**
 * Where the transfer has got to. The screen holds it; the sheet only says it.
 *
 * `choose`: which calendar. `confirm`: what the transfer loses, before it happens. `working`: the
 * server has it. `failed`: nothing was done. `imported`: an import's result — `skipped` holds each
 * unread event's reason, one entry per event.
 */
export type TransferStep =
  | { kind: 'choose' }
  | { kind: 'confirm'; calendarName: string; losses: TransferLosses }
  | { kind: 'working'; calendarName: string }
  | { kind: 'failed'; calendarName: string }
  | { kind: 'imported'; calendarName: string; imported: number; skipped: readonly string[] };

export interface TransferSheetProps {
  visible: boolean;
  direction: TransferDirection;
  /** The picked file's own name, for an import. User content: read as written, never in caps. */
  fileName?: string;
  calendars: readonly TransferCalendar[];
  step: TransferStep;
  onChoose: (calendarId: string) => void;
  onConfirm: () => void;
  onRetry: () => void;
  onDismiss: () => void;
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
 * **A loss is said before it happens, and the action then names what it does** — `Export Work`,
 * `Import into Work` — the rule `ClearCalendarSheet` set. Neither codec carries a change to one
 * occurrence yet, and a transfer that quietly moved a meeting back to its old slot is the silent
 * failure NFR-9 forbids. With nothing to lose, the screen skips this step.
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
  onConfirm,
  onRetry,
  onDismiss,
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
      bottomInset={bottomInset}
      topInset={topInset}
      footer={footer(step, direction, onConfirm, onRetry, onDismiss)}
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
          <View
            style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}
          >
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
          </View>
        </>
      ) : step.kind === 'confirm' ? (
        <Text variant="body" style={styles.sentence}>
          {exporting
            ? exportLossSentence(step.calendarName, step.losses)
            : importLossSentence(step.losses)}
        </Text>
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
  const none = step.imported === 0 && step.skipped.length === 0;
  return (
    <View style={styles.sentence}>
      <Text variant="body">
        {none
          ? 'The file had no events in it, so nothing was imported.'
          : `${plural(step.imported, 'event')} imported into ${step.calendarName}.`}
      </Text>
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

function footer(
  step: TransferStep,
  direction: TransferDirection,
  onConfirm: () => void,
  onRetry: () => void,
  onDismiss: () => void,
) {
  const cancel = <Button label="Cancel" variant="quiet" onPress={onDismiss} />;
  switch (step.kind) {
    case 'choose':
      return cancel;
    case 'confirm':
      return (
        <>
          {cancel}
          <Button
            label={
              direction === 'export'
                ? `Export ${step.calendarName}`
                : `Import into ${step.calendarName}`
            }
            onPress={onConfirm}
          />
        </>
      );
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

function exportLossSentence(calendarName: string, losses: TransferLosses): string {
  const parts = [
    losses.cancelled > 0 ? plural(losses.cancelled, 'cancelled occurrence') : null,
    losses.moved > 0 ? plural(losses.moved, 'moved occurrence') : null,
  ].filter((it) => it !== null);
  return (
    `${calendarName} has ${parts.join(' and ')}. A file can’t carry a change to one occurrence ` +
    'yet, so it will show them as ordinary occurrences of their series.'
  );
}

function importLossSentence(losses: TransferLosses): string {
  const does = [
    losses.cancelled > 0 ? `cancels ${plural(losses.cancelled, 'occurrence')}` : null,
    losses.moved > 0
      ? `moves ${losses.cancelled > 0 ? losses.moved : plural(losses.moved, 'occurrence')}`
      : null,
  ].filter((it) => it !== null);
  const consequences = [
    losses.cancelled > 0 ? 'cancelled ones will come back' : null,
    losses.moved > 0 ? 'moved ones will show twice, at the old time and the new' : null,
  ].filter((it) => it !== null);
  return (
    `This file ${does.join(' and ')}. Kairos can’t read a change to one occurrence yet: ` +
    `${consequences.join(', and ')}.`
  );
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
  group: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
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
