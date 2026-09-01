import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Stepper } from '../components/Stepper';
import { Switch } from '../components/Switch';
import { TextField } from '../components/TextField';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import {
  DEFAULT_DURATION_MINUTES,
  SLOT_MINUTES,
  canShiftEnd,
  setAllDay,
  shiftEnd,
  shiftStart,
} from './event-draft';
import type { EventDraft } from './event-draft';

/** One whole day, in minutes. The day stepper moves the event, not the clock. */
const DAY_MINUTES = 24 * 60;

export interface EventEditorProps {
  /** `null` closes the sheet. A draft opens it, new or existing. */
  draft: EventDraft | null;
  onChange: (draft: EventDraft) => void;
  onSave: () => void;
  onDismiss: () => void;
  /** Absent for a draft that has never been saved — there is nothing to delete. */
  onDelete?: () => void;
  /** The viewer's IANA zone. Every reading on this sheet is rendered in it. */
  timeZone: string;
  locale?: string;
  bottomInset?: number;
}

/**
 * Create, edit and delete an event (FR-3) — the sheet that makes the board writable.
 *
 * It is a controlled component and holds nothing: the draft comes in, an edited draft goes out,
 * and saving is the caller's business. That is what lets the same sheet serve a new event and an
 * existing one, and what keeps a component in `packages/ui` from knowing anything about where
 * events are stored — which today is client state and later is Dev B's API.
 *
 * **Colour discipline.** Save is ink on the departure yellow, the system's own "act here".
 * Delete is `danger` and appears only on an event that exists. The station red does not appear
 * on this sheet at all: it means *now*, and an editor is not a moment.
 */
export function EventEditor({
  draft,
  onChange,
  onSave,
  onDismiss,
  onDelete,
  timeZone,
  locale,
  bottomInset,
}: EventEditorProps) {
  const colour = useColour();

  const clock = useMemo(
    () => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone }),
    [locale, timeZone],
  );
  const dayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone,
      }),
    [locale, timeZone],
  );
  const dayOnly = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone }),
    [locale, timeZone],
  );

  if (draft === null) return null;

  // An event that ends on another day says so on its own row. Without it the end reads as an
  // earlier time than the start, which is exactly the error the interval rules prevent.
  const endsOnAnotherDay =
    dayLabel.format(new Date(draft.startMs)) !== dayLabel.format(new Date(draft.endMs));

  return (
    <Sheet
      visible
      title={draft.id === null ? 'New event' : 'Edit event'}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      footer={
        <>
          {onDelete === undefined ? null : (
            <View style={styles.deleteSlot}>
              <Button label="Delete" variant="danger" onPress={onDelete} />
            </View>
          )}
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label="Save" onPress={onSave} />
        </>
      }
    >
      <Field label="Title">
        <TextField
          label="Title"
          value={draft.title}
          onChange={(title) => onChange({ ...draft, title })}
          placeholder="Untitled"
        />
      </Field>

      <Field label="All-day">
        <Switch
          label="All-day"
          value={draft.allDay}
          onChange={(allDay) => onChange(setAllDay(draft, allDay, timeZone))}
        />
      </Field>

      <Field label="Day">
        <Stepper
          label="Day"
          step="1 day"
          value={dayLabel.format(new Date(draft.startMs))}
          onStep={(direction) => onChange(shiftStart(draft, direction * DAY_MINUTES))}
        />
      </Field>

      {draft.allDay ? null : (
        <>
          <Field label="Starts">
            <Stepper
              label="Start time"
              step={`${SLOT_MINUTES} minutes`}
              value={clock.format(new Date(draft.startMs))}
              onStep={(direction) => onChange(shiftStart(draft, direction * SLOT_MINUTES))}
            />
          </Field>

          <Field label="Ends" last>
            <Stepper
              label="End time"
              step={`${SLOT_MINUTES} minutes`}
              value={
                clock.format(new Date(draft.endMs)) +
                (endsOnAnotherDay ? ` (${dayOnly.format(new Date(draft.endMs))})` : '')
              }
              // The interval cannot be broken, so the control that would break it is off. There
              // is no error message here because there is no way to reach the error.
              canDecrease={canShiftEnd(draft, -SLOT_MINUTES)}
              onStep={(direction) => onChange(shiftEnd(draft, direction * SLOT_MINUTES))}
            />
          </Field>
        </>
      )}

      <View style={[styles.group, { borderTopColor: colour.border }]}>
        <Field label="Location">
          <TextField
            label="Location"
            value={draft.location}
            onChange={(location) => onChange({ ...draft, location })}
            placeholder="Add a place"
          />
        </Field>

        <Field label="Notes" last>
          <TextField
            label="Notes"
            value={draft.notes}
            onChange={(notes) => onChange({ ...draft, notes })}
            placeholder="Add notes"
            multiline
          />
        </Field>
      </View>

      {draft.allDay ? (
        <Text variant="caption" tone="muted" style={styles.note}>
          All-day events sit in the band above the grid for the whole of {'\u00A0'}
          {dayLabel.format(new Date(draft.startMs))}.
        </Text>
      ) : null}
    </Sheet>
  );
}

/** Exported for the caller that opens a new draft and wants the same default the sheet assumes. */
export { DEFAULT_DURATION_MINUTES };

const styles = StyleSheet.create({
  // A rule closes the timing group and opens the descriptive one: the two halves of the form
  // answer different questions, and the world separates by rule rather than by heading.
  group: { borderTopWidth: 1, marginTop: spacing.sm, paddingTop: spacing.sm },
  deleteSlot: { marginRight: 'auto' },
  note: { paddingTop: spacing.sm },
});
