import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { TextField } from '../components/TextField';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { DateWheel, TimeWheel } from './DateTimeWheels';
import { clockFormat } from './clock';
import {
  DEFAULT_DURATION_MINUTES,
  endTime,
  setAllDay,
  setDate,
  setEndTime,
  setStartTime,
  startDate,
  startTime,
} from './event-draft';
import type { EventDraft } from './event-draft';

/** Which row has its picker open. One at a time: three open wheels are not a form. */
type OpenRow = 'day' | 'start' | 'end' | null;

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
 * **Colour discipline.** Save is a loaded member, the system's own "act here".
 * Delete is `danger` and appears only on an event that exists.
 *
 * **The day and the two clock rows disclose a wheel** rather than carrying steppers. Stepping was
 * set to the quarter-hour because a press has to be worth taking, which put every other minute
 * out of reach and a date three weeks out thirty presses away. One picker is open at a time, in
 * the row it belongs to, so the sheet is never taller than the decision being made.
 *
 * **An open picker still leaves the sheet taller than it is**, by around 290dp on a 390x780
 * board — Ends, Location and Notes all sit below the fold. So the scroll lock that lets a spin
 * reach the wheel is a touch-platform measure only: on web it hid those rows behind an edge
 * nothing could scroll past, which is a worse bug than the one it was fixing.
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
  // Which picker is showing is the sheet's own business, not the draft's: it is undone by
  // closing the sheet, and the caller has no use for it.
  const [open, setOpen] = useState<OpenRow>(null);

  const clock = useMemo(() => clockFormat(locale, timeZone), [locale, timeZone]);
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
  // An all-day event has no clock rows, so it cannot have one of them open — including the one
  // that was open when the switch was thrown.
  const showing: OpenRow = draft.allDay && open !== 'day' ? null : open;
  const endValue =
    clock.format(new Date(draft.endMs)) +
    (endsOnAnotherDay ? ' (' + dayOnly.format(new Date(draft.endMs)) + ')' : '');

  return (
    <Sheet
      visible
      title={draft.id === null ? 'New event' : 'Edit event'}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      // A wheel is a scroller inside a scroller; on a touch platform, while one is open, the
      // sheet stops competing for the drag, which is what makes a spin reach the wheel at all on
      // Android. The browser needs none of that — it gives a wheel event to whatever is under
      // the pointer — and paying it there strands the rows below an open picker (see below).
      scrollEnabled={Platform.OS === 'web' || showing === null}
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

      <Field
        label="Day"
        expanded={
          showing !== 'day' ? undefined : (
            <DateWheel
              label="Day"
              value={startDate(draft, timeZone)}
              onChange={(date) => onChange(setDate(draft, date, timeZone))}
              locale={locale}
            />
          )
        }
      >
        <Disclosure
          name="Day"
          value={dayLabel.format(new Date(draft.startMs))}
          open={showing === 'day'}
          onPress={() => setOpen(showing === 'day' ? null : 'day')}
        />
      </Field>

      {draft.allDay ? null : (
        <>
          <Field
            label="Starts"
            expanded={
              showing !== 'start' ? undefined : (
                <TimeWheel
                  label="Start time"
                  value={startTime(draft, timeZone)}
                  onChange={(time) => onChange(setStartTime(draft, time, timeZone))}
                  locale={locale}
                />
              )
            }
          >
            <Disclosure
              name="Start time"
              value={clock.format(new Date(draft.startMs))}
              open={showing === 'start'}
              onPress={() => setOpen(showing === 'start' ? null : 'start')}
            />
          </Field>

          <Field
            label="Ends"
            last
            expanded={
              showing !== 'end' ? undefined : (
                <TimeWheel
                  label="End time"
                  value={endTime(draft, timeZone)}
                  onChange={(time) => onChange(setEndTime(draft, time, timeZone))}
                  locale={locale}
                />
              )
            }
          >
            <Disclosure
              name="End time"
              value={endValue}
              open={showing === 'end'}
              onPress={() => setOpen(showing === 'end' ? null : 'end')}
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

interface DisclosureProps {
  /** What the picker sets, for the accessible name: `Start time`. */
  name: string;
  /** The reading itself, which is also the visible label. */
  value: string;
  open: boolean;
  onPress: () => void;
}

/**
 * A reading that opens the wheel which sets it.
 *
 * The value *is* the control — no chevron, no pencil beside it. The row already names what it
 * holds, and a glyph would only repeat the label. So the reading is drawn in the cord **whether
 * or not its picker is open**: a value that only turns blue once you have found it is a control
 * nobody knows is there, which is what the first build of this row got wrong. Open is then
 * carried by weight, by the wheel that appears under it, and by `expanded` for a screen reader —
 * three channels, none of them colour on its own (NFR-6).
 */
function Disclosure({ name, value, open, onPress }: DisclosureProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name + ', ' + value}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={styles.disclosure}
    >
      <Text
        variant="body"
        tone="accent"
        numeric
        numberOfLines={1}
        style={open ? styles.disclosureOpen : null}
      >
        {value}
      </Text>
    </Pressable>
  );
}

/** Exported for the caller that opens a new draft and wants the same default the sheet assumes. */
export { DEFAULT_DURATION_MINUTES };

const styles = StyleSheet.create({
  // A rule closes the timing group and opens the descriptive one: the two halves of the form
  // answer different questions, and the world separates by rule rather than by heading.
  group: { borderTopWidth: 1, marginTop: spacing.sm, paddingTop: spacing.sm },
  // The whole width of the row is the target, and it clears 44dp on its own: a reading that has
  // to be hit exactly is a reading nobody edits twice.
  disclosure: { flex: 1, minHeight: 44, justifyContent: 'center' },
  disclosureOpen: { fontWeight: '700' },
  deleteSlot: { marginRight: 'auto' },
  note: { paddingTop: spacing.sm },
});
