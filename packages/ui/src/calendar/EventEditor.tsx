import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ScrollView } from 'react-native';
import type { ReactNode } from 'react';
import { parseEventText } from '@kairos/core';
import { Button, Chevron } from '../components/Button';
import { Field } from '../components/Field';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { TextField } from '../components/TextField';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { calendarColourName, MIN_TARGET, radius, spacing } from '../tokens';
import { AlertList } from './AlertList';
import { CalendarChoiceList } from './CalendarChoiceList';
import { CALENDAR_COLOUR, EventColourList } from './EventColourList';
import { TagList } from './TagList';
import { EventTaskList } from './EventTaskList';
import type { EventTaskDraft } from './tasks';
import { InviteeList } from './InviteeList';
import { describeInvitees, summariseInvitees } from './invitees';
import { RepeatList } from './RepeatList';
import { ScopeList } from './ScopeList';
import type { OccurrenceScope } from './ScopeList';
import { describeRepeat, repeatOf } from './repeat';
import { DateWheel, TimeWheel } from './DateTimeWheels';
import { alertOffsets, describeAlerts, realignAlerts, summariseAlerts } from './alerts';
import { describeClashes } from './clashes';
import type { Clash } from './clashes';
import { clockFormat } from './clock';
import { DEFAULT_WORKING_HOURS } from './working-hours';
import {
  DEFAULT_DURATION_MINUTES,
  applyParsedText,
  endTime,
  setAllDay,
  setDate,
  setEndTime,
  setStartTime,
  startDate,
  startTime,
} from './event-draft';
import type { EventDraft } from './event-draft';

/**
 * What the docked plane is showing. One thing at a time: three open wheels are not a form.
 * `save` and `delete` are the question of which occurrences (#116), not a row's picker.
 */
type OpenRow =
  | 'day'
  | 'start'
  | 'end'
  | 'repeat'
  | 'alerts'
  | 'calendar'
  | 'colour'
  | 'tags'
  | 'invitees'
  | 'save'
  | 'delete'
  | null;

/**
 * The rows whose choices open in place, under the row itself (#350). A list scrolls with the form
 * rather than locking it, so it can sit where it was asked for. The wheels cannot — a wheel inside
 * the form is two scrollers on one axis — so Day, Starts and Ends keep the docked plane, and so
 * does the Save/Delete question, which belongs to no row.
 */
type ChoiceRow = 'repeat' | 'alerts' | 'calendar' | 'colour' | 'tags' | 'invitees';
const CHOICE_ROWS: readonly OpenRow[] = [
  'repeat',
  'alerts',
  'calendar',
  'colour',
  'tags',
  'invitees',
];
const isChoice = (row: OpenRow): row is ChoiceRow => CHOICE_ROWS.includes(row);

/** One array rather than a fresh `[]` per render, so a memo over the prop is not defeated. */
const NO_CALENDARS: readonly { id: string; name: string; colour: string }[] = [];

/** What the plane asks when Save or Delete applies to a repeating event (#116). */
const SCOPE_QUESTION = { save: 'Save changes to', delete: 'Delete' } as const;

/**
 * What each picker sets, named once.
 *
 * It is the accessible name of the reading that opens it, the name of every row of its wheel,
 * and the title of the plane the wheel opens on — and those three have to agree, because on a
 * short screen the plane's title is the only one of them still on screen.
 */
const PICKER_NAME = {
  day: 'Day',
  start: 'Start time',
  end: 'End time',
  repeat: 'Repeat',
  alerts: 'Alerts',
  calendar: 'Calendar',
  colour: 'Colour',
  tags: 'Tags',
  invitees: 'Invitees',
} as const;

export interface EventEditorProps {
  /** `null` closes the sheet. A draft opens it, new or existing. */
  draft: EventDraft | null;
  onChange: (draft: EventDraft) => void;
  /** Told which occurrences the save applies to, when `saveScopes` offered any. */
  onSave: (scope?: OccurrenceScope) => void;
  onDismiss: () => void;
  /** Absent for a draft that has never been saved — there is nothing to delete. */
  onDelete?: (scope?: OccurrenceScope) => void;
  /**
   * Which occurrences of a repeating event Save may apply to (FR-5, #116), in the order offered.
   * More than one and Save asks on the docked plane first; one is passed straight to `onSave`.
   * The caller decides what is on offer — the sheet does not know which occurrence it holds.
   */
  saveScopes?: readonly OccurrenceScope[];
  /** The same, for Delete. */
  deleteScopes?: readonly OccurrenceScope[];
  /** The viewer's IANA zone. Every reading on this sheet is rendered in it. */
  timeZone: string;
  locale?: string;
  bottomInset?: number;
  /** See `Sheet`: what keeps the title clear of the status bar while the keyboard is up. */
  topInset?: number;
  /**
   * The clock FR-12's parse resolves "tomorrow" against, read at the moment of the commit.
   *
   * A function rather than a number because the sheet can sit open across midnight, and a `now`
   * captured when it opened would file "tomorrow" on the wrong day. It stays a prop rather than
   * a bare `Date.now()` so the parse is testable without faking time inside a render.
   */
  now?: () => number;
  /**
   * The hour the working day starts (FR-15) — the hour an all-day event's alerts fire at.
   *
   * A prop rather than a lookup: `packages/ui` reads no storage, and the screen that mounts this
   * sheet already holds the settings. It defaults to the same 09:00 the setting itself does, so
   * a caller that has not wired settings through still offers a coherent list rather than
   * alerts landing at midnight.
   */
  workingStartHour?: number;
  /**
   * Whether this platform can deliver an alarm at all (#49). Android alone today.
   *
   * **It hides the control; it never touches the flag.** An event created on Android and then
   * edited on an iPhone keeps its `alarm` — the draft passes through untouched — because the
   * alarm is a property of the event and not of whichever phone last opened it. Clearing it here
   * would let the quieter platform silently overwrite a decision taken on the louder one.
   *
   * The alerts row's reading follows the same rule and stops naming the alarm where there is
   * none to set, so the sheet never announces a property the reader cannot see or change. The
   * flag is still there, still stored, and still honoured the next time that event is opened on
   * a phone that has alarms.
   *
   * Defaults to `true` so the browser bench and the tests get the full sheet without arranging
   * for it; `apps/mobile` passes the platform's real answer.
   */
  canAlarm?: boolean;
  /**
   * What the phone will do with an alert today (#97). Only the last of the three draws anything.
   *
   * **It never hides a control**, which is the whole finding: a person who denies the permission,
   * sets nothing because there was nothing to set, and grants it later ends up with no alerts and
   * no way to have known. Denying degrades the *delivery*; the preference stays legible and
   * stays stored — the same argument `canAlarm` already makes for a platform that cannot sound
   * an alarm.
   *
   * `unsupported` — the web target, which has no notification system Kairos uses at all — draws
   * nothing here. Settings already says plainly that alerts are kept with the event and delivered
   * on the phone, and it is a standing fact about the target rather than something about this
   * event; a strip on every editor session would say it on the one screen it changes nothing on.
   *
   * Defaults to `granted` so the browser bench and every test that is not about the permission
   * get the plain sheet.
   */
  notifying?: 'granted' | 'undetermined' | 'denied' | 'unsupported';
  /**
   * Called the moment this event starts asking to be told — the first alert on an empty set, or
   * the alarm going on. The caller asks the OS; the sheet does not know how.
   *
   * It fires on the crossing rather than on every change, because the reader is answering a
   * system prompt and a second alert is not a second question. It fires whatever `notifying`
   * says, because a request on a phone that has already answered is a no-op and the sheet is a
   * worse place to hold that rule than the caller is.
   */
  onAskedToBeTold?: () => void;
  /**
   * Open the phone's own notification settings for Kairos. The one way out of `denied`, since
   * the OS will not ask again on the app's behalf.
   */
  onOpenNotificationSettings?: () => void;
  /**
   * Whether this event's own colour and tags can be kept where it is stored (FR-13, ADR-010).
   *
   * **It hides the two rows; it never touches the fields** — `canAlarm`'s rule. An account's
   * calendar cannot keep either until `event` has the columns (#189), so offering them there
   * would be offering a choice that never reaches the account; hidden, whatever the event already
   * carries passes through the draft untouched. Defaults to `true` for the bench and the tests.
   */
  canColourAndTag?: boolean;
  /**
   * The calendars this event may be put in (#236, FR-2), in the order Settings lists them.
   *
   * **Only writable ones belong here.** A mirrored calendar the provider lets us read refuses the
   * write at its end, and an editor that offered one would take the choice and lose the event on
   * the next push — the silent failure NFR-9 forbids. The caller filters, because only the store
   * knows which is which.
   *
   * Empty (the bench, the tests, a device with no account) leaves the row out altogether rather
   * than drawing a picker with nothing in it.
   */
  calendars?: readonly { id: string; name: string; colour: string; account?: string | null }[];
  /**
   * The calendar the store would save a new event to if none is chosen (#248) — `defaultCalendarId`
   * in `apps/mobile`, which is the first writable calendar by name.
   *
   * The editor cannot work this out: it is handed the calendars to offer, but which one a device
   * falls back to is the store's answer. Without it the row read the literal word `Default` and
   * the picker highlighted nothing, so a new event's calendar was on screen nowhere — and the
   * event landed in a real calendar all the same. `null` while the rows have not replicated yet,
   * which is the one case that word is still the honest reading.
   */
  defaultCalendarId?: string | null;
  /**
   * What `Calendar colour` draws, and what the event is drawn in again when it is chosen, for an
   * event whose calendar is not among `calendars` — one that is, draws its own (#260). Defaults to
   * the colour the draft opened in.
   */
  calendarColour?: string;
  /**
   * What the Calendar row reads for an event whose calendar is not among `calendars` — a feed, or
   * a mirrored calendar the provider only lets us read — which the editor cannot name itself.
   * Left out, such an event reads `Default`, which is not where it is.
   */
  calendarName?: string;
  /**
   * Whether the event's calendar is one Kairos may only read (#327, NFR-9) — a subscribed feed,
   * or a mirrored calendar the provider refuses writes to. The caller knows; the sheet does not.
   *
   * **The sheet becomes a record, not a form.** Any change it took would be accepted here and
   * then lost — the feed's next refresh, or the provider's refusal, puts the event back — so it
   * offers none: no field, no switch, no reading that opens a picker, no Save and no Delete. It
   * says why instead, naming the calendar (`calendarName`).
   */
  readOnly?: boolean;
  /** The tags the calendar already uses, offered on the Tags plane (`tagsIn`). */
  knownTags?: readonly string[];
  /**
   * Whether this event can invite anybody (FR-8, #308) — only where someone will send the
   * invitation, which the caller knows and the sheet does not (`canInvite` in `apps/mobile`).
   *
   * **It hides the row; it never touches the list** — `canColourAndTag`'s rule. It defaults to
   * `false`, unlike that one: an invitation needs a provider to send it, and a sheet that offered
   * one everywhere would take addresses nothing ever mails.
   */
  canInvite?: boolean;
  /** Every address other events invite, offered on the Invitees plane (`inviteesIn`). */
  knownInvitees?: readonly string[];
  /**
   * The events this draft overlaps (FR-2, #165), nearest first — the caller's query, because the
   * sheet holds one event and the calendar is the screen's.
   *
   * Said on the strip rather than refused: an overlap is often deliberate, so this is a fact the
   * reader is handed while they are still setting the times, not a validation that blocks Save.
   */
  clashes?: readonly Clash[];
  /**
   * The tasks of the occurrence this sheet was opened on (#467, ADR-022), as the editor's draft:
   * kept or thrown away with the event's own Save and Cancel, so the caller holds them beside the
   * event's draft and writes both on Save. Absent leaves the TASKS group out.
   */
  tasks?: readonly EventTaskDraft[];
  onTasksChange?: (tasks: EventTaskDraft[]) => void;
  /**
   * How many of this event's tasks are stored, on any occurrence. **When an event goes, its tasks
   * stay** (ADR-022), and Delete says so before it acts: with any, Delete asks on the plane even
   * where there is only one answer, naming the count for an event that does not repeat.
   */
  keptTasks?: number;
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
 * out of reach and a date three weeks out thirty presses away. One picker is open at a time.
 *
 * **The wheel opens on the sheet's own docked plane, not inside the row that discloses it.**
 * Opening it in the row made the form ~290dp taller than the sheet on a 390x780 board, and Ends,
 * Location and Notes went below an edge that could not be scrolled to — the one thing the device
 * pass of 2026-09-03 did not clear. Docked, the picker takes its space *from* the form rather
 * than adding to it, so every row stays reachable without committing to a value first.
 *
 * **The Title field is FR-12's one entry point.** Committing it — blur, or return — reads what
 * was typed as a sentence and fills Day, Starts, Ends and Location from it, leaving the reduced
 * title behind. Not a separate quick-add bar: the editor already owns those four rows, and
 * FR-11's share-sheet capture will feed the same function rather than a second surface.
 *
 * Two things follow from moving it, and both are the point. The plane carries a **title naming
 * what it sets**, because once the form has scrolled the row that opened it may be off screen.
 * And the wheel is **no longer a scroller inside the form's scroller**, so the platform-split
 * scroll lock that arbitrated between them is gone rather than tuned — along with the native
 * half of it that no test in this package could ever reach.
 */
export function EventEditor({
  draft,
  onChange,
  onSave,
  onDismiss,
  onDelete,
  saveScopes,
  deleteScopes,
  timeZone,
  locale,
  bottomInset,
  topInset,
  now = Date.now,
  workingStartHour = DEFAULT_WORKING_HOURS.startHour,
  canAlarm = true,
  notifying = 'granted',
  onAskedToBeTold,
  onOpenNotificationSettings,
  canColourAndTag = true,
  calendars = NO_CALENDARS,
  defaultCalendarId = null,
  calendarColour,
  calendarName,
  readOnly = false,
  knownTags = [],
  canInvite = false,
  knownInvitees = [],
  clashes = [],
  tasks,
  onTasksChange,
  keptTasks = 0,
}: EventEditorProps) {
  const colour = useColour();
  // Which picker is showing is the sheet's own business, not the draft's: it is undone by
  // closing the sheet, and the caller has no use for it.
  const [open, setOpen] = useState<OpenRow>(null);
  // The form, and each choice row in it: an opened list is brought to the top of the sheet, or a
  // row near the foot would open its choices below the fold (#350).
  const scroll = useRef<ScrollView | null>(null);
  const rows = useRef<Partial<Record<ChoiceRow, View | null>>>({});
  // The sentence the last parse consumed, and what it left behind. Both, so that "read once"
  // holds whether or not the caller applied the change. Not state: it must not cause a render,
  // and it is read only inside the commit.
  const consumed = useRef<{ from: string; to: string } | null>(null);
  // The draft either side of the last parse, so the rewrite can be taken back (FR-12).
  const [parsed, setParsed] = useState<{ before: EventDraft; after: EventDraft } | null>(null);

  /**
   * Which event this sheet is currently about. `null` while it is closed.
   *
   * A **new** event has no id, so two of them running back to back are told apart by the `null`
   * the sheet passes through in between — which is the same transition that closes it.
   */
  const sheetKey = draft === null ? null : draft.id;

  /**
   * Nothing the sheet holds of its own outlives the event it was opened for.
   *
   * The state here — which picker is showing, and whether a parse can still be taken back — is
   * the sheet's own business and was always meant to be undone by closing it. It was not: the
   * component returns `null` for a `null` draft but **stays mounted**, so `open` survived both
   * closing the sheet and switching to a different event, and the next edit opened with a wheel
   * already docked over a row nobody had asked about. Found on the device pass of 2026-09-09.
   *
   * Keyed on the event rather than on `draft`, because every spin of a wheel produces a new
   * draft for the *same* event — resetting on that would close the picker under the finger
   * using it.
   */
  useEffect(() => {
    setOpen(null);
    setParsed(null);
  }, [sheetKey]);

  useEffect(() => {
    if (!isChoice(open)) return;
    const row = rows.current[open];
    const form = scroll.current;
    // Public on React Native's ScrollView but missing from its types; absent on the web target,
    // where the list simply opens where it is.
    const content = (form as { getInnerViewRef?: () => View | null } | null)?.getInnerViewRef?.();
    if (row == null || form == null || content == null) return;
    row.measureLayout(content, (_x, y) => form.scrollTo({ y, animated: true }));
  }, [open]);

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
  // that was open when the switch was thrown. Day and Alerts are on the sheet either way.
  const showing: OpenRow = draft.allDay && (open === 'start' || open === 'end') ? null : open;
  // What this event may be told about, and how those offsets read. An all-day event is offered
  // days landing at the start of the working day; a timed one, minutes and hours before it.
  const offsets = alertOffsets(draft.allDay, workingStartHour);
  const alertReading = { allDay: draft.allDay, locale };
  const endValue =
    clock.format(new Date(draft.endMs)) +
    (endsOnAnotherDay ? ' (' + dayOnly.format(new Date(draft.endMs)) + ')' : '');
  const close = () => setOpen(null);
  const toggle = (row: OpenRow) => setOpen(showing === row ? null : row);
  /** A single choice is made in one press, so the list that offered it goes (#350). */
  const choose = (next: EventDraft) => {
    onChange(next);
    close();
  };
  const repeatReading = { timeZone, locale };
  const repeatValue = describeRepeat(repeatOf(draft.rrule), draft.startMs, repeatReading);
  // An existing event that repeats is a series. A new one has nothing yet to be ambiguous about.
  const editingSeries = draft.id !== null && draft.rrule !== null;
  // #236, then #248. A new event carries no calendar on the draft until one is chosen — `null` is
  // still the only honest value there, because the store is what resolves it. But the store now
  // says which calendar that would be, so the row names it and the picker highlights it, exactly
  // as they do for an event already in one. `Default` survives for the case that word was always
  // right about: nothing has replicated yet, or the calendar has gone from the list, and naming
  // one would be a guess the save would then contradict.
  const shownCalendarId = draft.calendarId ?? defaultCalendarId;
  const chosenCalendar = calendars.find((it) => it.id === shownCalendarId);

  // What the zero puts the event back in: the colour of the calendar it is in (#260), which moves
  // when another is chosen. Only for a calendar the editor was not given does it fall back — to
  // the caller's word, then to the colour the draft opened in, since an event opened already in a
  // colour of its own was drawn in that and says nothing about its calendar's.
  const zeroColour =
    chosenCalendar?.colour ??
    calendarColour ??
    (draft.ownColour === null ? draft.colour : draft.ownColour);
  const colourValue =
    draft.ownColour === null ? CALENDAR_COLOUR : (calendarColourName(draft.ownColour) ?? 'Custom');
  const tagsValue = draft.tags.length === 0 ? 'None' : draft.tags.join(', ');
  const calendarValue = chosenCalendar?.name ?? calendarName ?? 'Default';
  // #250: the reading is one line and truncates, so two accounts' `Work` would be cut to the same
  // string. The account goes to the ear instead, where nothing is lost; the picker draws it.
  const calendarSpoken =
    chosenCalendar !== undefined &&
    chosenCalendar.account != null &&
    calendars.filter((it) => it.name === chosenCalendar.name).length > 1
      ? `${chosenCalendar.name}, ${chosenCalendar.account}`
      : calendarValue;

  if (readOnly) {
    // **Ink, not the cord.** On the editor a reading is drawn in `accent` because it is the
    // control that changes it; here nothing changes, and a blue value would be a promise the
    // sheet then breaks. The rows keep their labels, order and rules, so it is still the same
    // sheet — only the invitations are gone. What is empty is left out rather than drawn as a
    // prompt ("Add a place") nobody can act on.
    const readable = chosenCalendar?.name ?? calendarName;
    return (
      <Sheet
        visible
        title="Event"
        onDismiss={onDismiss}
        bottomInset={bottomInset}
        topInset={topInset}
        notice={
          // Quiet and with no action: nothing failed, and there is nowhere in Kairos to take it.
          // It goes ahead of the clash strip, because an overlap is advice about moving an event
          // this sheet cannot move.
          <Notice
            message={`Kairos can only read ${readable ?? "this event's calendar"}, so this event can't be changed here.`}
          />
        }
        footer={<Button label="Close" variant="quiet" onPress={onDismiss} />}
      >
        <Field label="Title">
          <Reading name="Title" value={draft.title || 'Untitled'} variant="heading" />
        </Field>
        <Field label="Day" last={draft.allDay}>
          <Reading name={PICKER_NAME.day} value={dayLabel.format(new Date(draft.startMs))} />
        </Field>
        {draft.allDay ? null : (
          <>
            <Field label="Starts">
              <Reading name={PICKER_NAME.start} value={clock.format(new Date(draft.startMs))} />
            </Field>
            <Field label="Ends" last>
              <Reading name={PICKER_NAME.end} value={endValue} />
            </Field>
          </>
        )}
        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <Field label="Repeat">
            <Reading name={PICKER_NAME.repeat} value={repeatValue} />
          </Field>
          <Field label="Alerts" last>
            <Reading
              name={PICKER_NAME.alerts}
              value={summariseAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
              spokenValue={describeAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
            />
          </Field>
        </View>
        {draft.location === '' && draft.notes === '' ? null : (
          <View style={[styles.group, { borderTopColor: colour.border }]}>
            {draft.location === '' ? null : (
              <Field label="Location" last={draft.notes === ''}>
                <Reading name="Location" value={draft.location} />
              </Field>
            )}
            {draft.notes === '' ? null : (
              <Field label="Notes" last>
                <Reading name="Notes" value={draft.notes} />
              </Field>
            )}
          </View>
        )}
        {readable === undefined ? null : (
          <View style={[styles.group, { borderTopColor: colour.border }]}>
            <Field label="Calendar" last>
              <Reading
                name={PICKER_NAME.calendar}
                value={readable}
                swatch={chosenCalendar?.colour ?? calendarColour}
              />
            </Field>
          </View>
        )}
        {draft.allDay ? (
          <Text variant="caption" tone="muted" style={styles.note}>
            All-day events sit in the band above the grid for the whole of {' '}
            {dayLabel.format(new Date(draft.startMs))}.
          </Text>
        ) : null}
      </Sheet>
    );
  }

  /**
   * Save or Delete: at once when there is one answer, and by asking on the plane when there are
   * more (#116). The question takes the plane a picker would, so an open wheel gives way to it.
   */
  const commit = (
    kind: 'save' | 'delete',
    scopes: readonly OccurrenceScope[] | undefined,
    act: (scope?: OccurrenceScope) => void,
  ) => {
    if ((scopes !== undefined && scopes.length > 1) || (kind === 'delete' && keptTasks > 0)) {
      setOpen(kind);
    } else act(scopes?.[0]);
  };

  /**
   * What Delete says before it acts on an event with tasks (#467, ADR-022): that they stay. The
   * count only where the delete takes all of them; a repeating event's depends on the answer.
   */
  const named = draft.title.trim() === '' ? 'this event' : draft.title.trim();
  const deleteNote =
    keptTasks === 0
      ? undefined
      : (deleteScopes ?? []).length > 1
        ? `Delete ${named}. Its tasks stay in Tasks.`
        : `Delete ${named}. Its ${keptTasks} ${keptTasks === 1 ? 'task stays' : 'tasks stay'} in Tasks.`;

  /**
   * Read the Title as a sentence (FR-12), on commit rather than per keystroke.
   *
   * Per keystroke would rewrite Day and Starts while someone is still mid-sentence — the two
   * rows they have to be able to trust — and `parseEventText` takes `now`, so it would also
   * make the result depend on where they happened to pause.
   *
   * **A sentence is read once.** That is not tidiness: the parser takes the *first* date and
   * time it finds, so "standup tomorrow 3pm monday 9am" reduces to "standup monday 9am" — and
   * committing again would read *that* and quietly move the event to Monday. Both the sentence
   * consumed and the title left behind are remembered, because only one of the two is on screen
   * afterwards and which one depends on the caller having applied the change.
   */
  const commitTitle = () => {
    const last = consumed.current;
    if (last !== null && (draft.title === last.from || draft.title === last.to)) return;
    const applied = applyParsedText(draft, parseEventText(draft.title, { now: now(), timeZone }));
    consumed.current = { from: draft.title, to: applied.title };
    // Identity, not equality: `applyParsedText` hands back the draft itself when the sentence
    // had no start in it, which is the whole of "a partial parse changes nothing".
    if (applied === draft) return;
    setParsed({ before: draft, after: applied });
    onChange(applied);
  };

  /**
   * Put back what the sentence overwrote (FR-12).
   *
   * A parse rewrites Title, Day, Starts, Ends and Location in one movement, and until this
   * existed the only way back was to set all five again by hand — the debt the NFR-9 banner was
   * designed alongside, because both are the same "you can take that back" surface.
   *
   * **The offer lasts exactly as long as the parse is the last thing that happened**, which is
   * derived rather than timed: the strip shows while the draft on screen is still the one the
   * parse produced, and any other edit — a spun wheel, a typed note — retires it on the same
   * render. A countdown would have been a guess at how long someone reads five changed rows for,
   * and a strip that outlived the next edit would offer to discard that edit too, silently.
   *
   * The sentence stays consumed afterwards. Undo means the parse was not wanted, so re-reading
   * the restored title on the next commit would simply do it again.
   */
  const undoParse = () => {
    if (parsed === null) return;
    onChange(parsed.before);
    setParsed(null);
  };
  const showUndo = parsed !== null && draft === parsed.after;

  /** Whether this event is asking to be told anything at all: an alert, or the alarm. */
  const asksToBeTold = draft.alerts.length > 0 || (canAlarm && draft.alarm);

  /**
   * Change the draft, and tell the caller the moment this event starts asking to be told (#97).
   *
   * **On the crossing, not on every change.** The reader is about to be handed a system prompt,
   * and a second alert is not a second question — asking again on each row they add would be the
   * dialogue nobody reads. It goes through one function rather than being wired to the two
   * controls separately because the two compose into one fact: an event that asks for an alarm
   * and an event that asks for an alert are both an event asking to be told.
   */
  const changeTelling = (next: EventDraft) => {
    const willAsk = next.alerts.length > 0 || (canAlarm && next.alarm);
    onChange(next);
    if (willAsk && !asksToBeTold) onAskedToBeTold?.();
  };

  /**
   * The phone will not deliver what this event is asking for, and will not be asked again (#97).
   *
   * Stated only while the event is actually asking for something: a draft with no alerts on a
   * phone with notifications off is not a problem, and a sheet that said so every time it opened
   * would be a sheet nobody reads the strip of.
   *
   * **`undetermined` says nothing**, because the prompt is what answers it and the prompt is
   * already on its way.
   */
  const undeliverable = notifying === 'denied' && asksToBeTold;

  /** What this event overlaps, as the strip says it (`clashes.ts`). `null` for nothing. */
  const clash = describeClashes(clashes, { timeZone, locale });

  return (
    <Sheet
      visible
      title={
        draft.id === null ? 'New event' : editingSeries ? 'Edit repeating event' : 'Edit event'
      }
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      onPlaneClose={close}
      scrollRef={scroll}
      plane={
        showing === null || isChoice(showing) ? undefined : showing === 'save' ||
          showing === 'delete' ? (
          <PickerPlane title={SCOPE_QUESTION[showing]} doneLabel="Keep editing" onDone={close}>
            {showing === 'delete' && deleteNote !== undefined ? (
              <Text variant="body" style={styles.planeNote}>
                {deleteNote}
              </Text>
            ) : null}
            {showing === 'delete' && (deleteScopes ?? []).length <= 1 ? (
              // One answer, so the question is only "are you sure". It is asked the way a
              // repeating event's is — a ruled row in `danger` ink that is the press itself, its
              // words the action — rather than a second red pill stacked over the footer's Delete.
              <ScopeList
                label={SCOPE_QUESTION.delete}
                scopes={['all']}
                names={{ all: 'Delete event' }}
                destructive
                onChoose={() => {
                  close();
                  onDelete?.(deleteScopes?.[0]);
                }}
              />
            ) : (
              <ScopeList
                label={SCOPE_QUESTION[showing]}
                scopes={(showing === 'save' ? saveScopes : deleteScopes) ?? []}
                destructive={showing === 'delete'}
                onChoose={(scope) => {
                  close();
                  if (showing === 'save') onSave(scope);
                  else onDelete?.(scope);
                }}
              />
            )}
          </PickerPlane>
        ) : (
          <PickerPlane title={PICKER_NAME[showing]} onDone={close}>
            {showing === 'day' ? (
              <DateWheel
                label={PICKER_NAME.day}
                value={startDate(draft, timeZone)}
                onChange={(date) => onChange(setDate(draft, date, timeZone))}
                locale={locale}
              />
            ) : showing === 'start' ? (
              <TimeWheel
                label={PICKER_NAME.start}
                value={startTime(draft, timeZone)}
                onChange={(time) => onChange(setStartTime(draft, time, timeZone))}
                locale={locale}
              />
            ) : showing === 'end' ? (
              <TimeWheel
                label={PICKER_NAME.end}
                value={endTime(draft, timeZone)}
                onChange={(time) => onChange(setEndTime(draft, time, timeZone))}
                locale={locale}
              />
            ) : null}
          </PickerPlane>
        )
      }
      notice={
        // The undo goes first while it lives. It is the one of the two with a deadline — it
        // lasts exactly as long as the parse is the last thing that happened — and the
        // permission strip is a standing state that is still there on the next render.
        showUndo ? (
          <Notice
            message="Title read as a sentence."
            action={{ label: 'Undo', onPress: undoParse }}
          />
        ) : clash !== null ? (
          // Quiet, and with no action: an overlap is often deliberate — two things really are
          // booked at once — so nothing failed and there is nothing to undo. The way out of it is
          // the Starts and Ends rows directly above, which is why a Retry or a Dismiss here would
          // be a control that cannot say what it would do.
          //
          // It speaks **after** the undo and **before** the permission strip. The undo is the one
          // with a deadline. The clash is about the edit in hand and changes with every spin of a
          // wheel; the permission is a standing fact about the phone, still true on the next
          // render and on the next event.
          <Notice message={clash.message} spoken={clash.spoken} />
        ) : undeliverable ? (
          // Quiet, not `danger`: nothing has failed and nothing is lost. The alerts are set, they
          // are stored on the event, and they will be delivered the day the phone is willing —
          // which is what the second sentence is for, the same way the refused-connection strip
          // says its changes are kept. Red here would teach the reader to read the ink as alarm
          // and then be wrong about their own setting.
          <Notice
            message="This phone won't deliver alerts for Kairos. The ones you set here are kept."
            action={
              onOpenNotificationSettings === undefined
                ? undefined
                : { label: 'Open settings', onPress: onOpenNotificationSettings }
            }
          />
        ) : undefined
      }
      footer={
        <>
          {onDelete === undefined ? null : (
            <View style={styles.deleteSlot}>
              <Button
                label="Delete"
                variant="danger"
                // Held while the plane asks: pressing it again would only ask again, and the
                // answer is the plane's own row.
                disabled={showing === 'delete'}
                onPress={() => commit('delete', deleteScopes, onDelete)}
              />
            </View>
          )}
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label="Save" onPress={() => commit('save', saveScopes, onSave)} />
        </>
      }
    >
      <Field label="Title">
        <TextField
          label="Title"
          value={draft.title}
          onChange={(title) => onChange({ ...draft, title })}
          onCommit={commitTitle}
          placeholder="Untitled"
        />
      </Field>

      <Field label="All-day">
        <Switch
          label="All-day"
          value={draft.allDay}
          // The alerts move with the switch. They are measured against a start that has just
          // become local midnight, so `30` would stop meaning "half an hour before the meeting"
          // and start meaning 23:30 the night before. `realignAlerts` puts each on the nearest
          // offset the new kind offers instead — a change the row shows rather than swallows.
          onChange={(allDay) => {
            const moved = setAllDay(draft, allDay, timeZone);
            onChange({
              ...moved,
              alerts: realignAlerts(moved.alerts, alertOffsets(allDay, workingStartHour)),
            });
          }}
        />
      </Field>

      <Field label="Day">
        <Disclosure
          name={PICKER_NAME.day}
          value={dayLabel.format(new Date(draft.startMs))}
          open={showing === 'day'}
          onPress={() => toggle('day')}
        />
      </Field>

      {draft.allDay ? null : (
        <>
          <Field label="Starts">
            <Disclosure
              name={PICKER_NAME.start}
              value={clock.format(new Date(draft.startMs))}
              open={showing === 'start'}
              onPress={() => toggle('start')}
            />
          </Field>

          <Field label="Ends">
            <Disclosure
              name={PICKER_NAME.end}
              value={endValue}
              open={showing === 'end'}
              onPress={() => toggle('end')}
            />
          </Field>
        </>
      )}

      {/* **Repeat follows the times and comes before the alerts** (FR-5): it answers "which days",
          which is the last thing to know about *when* the event is, and every alert below is laid
          down once per occurrence it produces. Its choices open under it (#350) — five rows would
          be a segmented control too narrow for "Monthly" in tracked caps, and a sixth, `Custom`,
          has to be able to appear. */}
      <View ref={(node) => void (rows.current.repeat = node)}>
        <Field
          label="Repeat"
          below={
            showing === 'repeat' ? (
              <RepeatList
                label={PICKER_NAME.repeat}
                value={draft.rrule}
                onChange={(rrule) => choose({ ...draft, rrule })}
                startMs={draft.startMs}
                reading={repeatReading}
              />
            ) : undefined
          }
        >
          <Disclosure
            name={PICKER_NAME.repeat}
            value={repeatValue}
            open={showing === 'repeat'}
            onPress={() => toggle('repeat')}
          />
        </Field>
      </View>

      {/* Alerts close the timing group, because an alert is a time — the last question this
          half of the form asks, and the one that depends on every answer above it. */}
      <View ref={(node) => void (rows.current.alerts = node)}>
        <Field
          label="Alerts"
          last
          below={
            showing === 'alerts' ? (
              <>
                <AlertList
                  label={PICKER_NAME.alerts}
                  offsets={offsets}
                  value={draft.alerts}
                  onChange={(alerts) => changeTelling({ ...draft, alerts })}
                  allDay={draft.allDay}
                  locale={locale}
                />

                {/* **Below the list rather than in it, because it is not one of the offsets.**
                    Every row inside that group is a time this event may be announced at, and
                    they compose — two of them is two alerts. The alarm is a property of the
                    whole set and composes with nothing, so a row of its own inside the group
                    would claim to be a ninth alert.

                    A `Switch` in a `Field` rather than a tick row, for the same reason: this
                    world already has one shape for "a boolean property of the event being
                    edited", and it is the All-day row above. A checkbox here would be a second
                    vocabulary for the idea the switch already carries.

                    **Absent where the platform cannot sound an alarm** (`canAlarm`), which is
                    everywhere but Android today. Offering the switch and then not honouring it
                    was the honest-but-worse option: it asked the reader to learn a limitation
                    from a settings row rather than simply not promising anything. */}
                {canAlarm ? (
                  <Field label="Alarm" last>
                    <Switch
                      label="Alarm"
                      value={draft.alarm}
                      onChange={(alarm) => changeTelling({ ...draft, alarm })}
                    />
                  </Field>
                ) : null}
              </>
            ) : undefined
          }
        >
          <Disclosure
            name={PICKER_NAME.alerts}
            value={summariseAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
            spokenValue={describeAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
            open={showing === 'alerts'}
            onPress={() => toggle('alerts')}
          />
        </Field>
      </View>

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

      {/* **What has to be done for it follows what happens there** (#467, ADR-022): a group of
          its own, open rather than behind a reading, because a task is something written and
          read, not a value picked from a list. A repeating event's tasks are the occurrence's
          own, which the line under the list says, so "Bring lab coat" is not mistaken for every
          week's. */}
      {onTasksChange === undefined ? null : (
        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <Field label="Tasks" last>
            <View style={styles.tasks}>
              <EventTaskList
                value={tasks ?? []}
                onChange={onTasksChange}
                note={
                  draft.rrule === null
                    ? undefined
                    : `For ${dayLabel.format(new Date(draft.startMs))} only, not every time it repeats.`
                }
              />
            </View>
          </Field>
        </View>
      )}

      {/* **Who is coming follows what happens there** (FR-8, #308): a group of its own, because it
          answers neither "when" nor "what kind of thing" — and it sits above the filed-as group
          because the calendar row there is what decides whether it is offered at all. Absent
          where nobody would send the invitation (`canInvite`). */}
      {canInvite ? (
        <View style={[styles.group, { borderTopColor: colour.border }]}>
          <View ref={(node) => void (rows.current.invitees = node)}>
            <Field
              label="Invitees"
              last
              below={
                showing === 'invitees' ? (
                  <InviteeList
                    label={PICKER_NAME.invitees}
                    value={draft.invitees}
                    known={knownInvitees}
                    onChange={(invitees) => onChange({ ...draft, invitees })}
                  />
                ) : undefined
              }
            >
              <Disclosure
                name={PICKER_NAME.invitees}
                value={summariseInvitees(draft.invitees)}
                spokenValue={describeInvitees(draft.invitees)}
                open={showing === 'invitees'}
                onPress={() => toggle('invitees')}
              />
            </Field>
          </View>
        </View>
      ) : null}

      {/* **What the event is filed as closes the form** (FR-13): a third group, because colour and
          tags answer neither "when" nor "what happens there" but "what kind of thing is this" —
          and the world separates by rule rather than by heading. Both open under their row like
          Repeat and Alerts (#350). Absent where they cannot be kept (`canColourAndTag`). */}
      {canColourAndTag || calendars.length > 0 ? (
        <View style={[styles.group, { borderTopColor: colour.border }]}>
          {/* **Above Colour, because Colour's zero defers to it.** `Calendar colour` is the
              reading on the row below; naming the calendar immediately before it is what makes
              that zero legible, rather than a colour whose owner is off screen. Absent when
              there is nothing to choose between. */}
          {calendars.length > 0 ? (
            <View ref={(node) => void (rows.current.calendar = node)}>
              <Field
                label="Calendar"
                last={!canColourAndTag}
                below={
                  showing === 'calendar' ? (
                    <CalendarChoiceList
                      label={PICKER_NAME.calendar}
                      calendars={calendars}
                      value={shownCalendarId}
                      onChange={(calendarId) => choose({ ...draft, calendarId })}
                    />
                  ) : undefined
                }
              >
                <Disclosure
                  name={PICKER_NAME.calendar}
                  value={calendarValue}
                  spokenValue={calendarSpoken}
                  swatch={
                    chosenCalendar?.colour ??
                    (calendarName === undefined ? undefined : calendarColour)
                  }
                  open={showing === 'calendar'}
                  onPress={() => toggle('calendar')}
                />
              </Field>
            </View>
          ) : null}

          {canColourAndTag ? (
            <>
              <View ref={(node) => void (rows.current.colour = node)}>
                <Field
                  label="Colour"
                  below={
                    showing === 'colour' ? (
                      <EventColourList
                        label={PICKER_NAME.colour}
                        value={draft.ownColour}
                        calendarColour={zeroColour}
                        // The draft's `colour` is what the board draws, so it moves with the
                        // choice; the store is left nothing to work out about a calendar it may
                        // not know.
                        onChange={(ownColour) =>
                          choose({ ...draft, ownColour, colour: ownColour ?? zeroColour })
                        }
                      />
                    ) : undefined
                  }
                >
                  <Disclosure
                    name={PICKER_NAME.colour}
                    value={colourValue}
                    swatch={draft.ownColour ?? zeroColour}
                    open={showing === 'colour'}
                    onPress={() => toggle('colour')}
                  />
                </Field>
              </View>

              <View ref={(node) => void (rows.current.tags = node)}>
                <Field
                  label="Tags"
                  last
                  below={
                    showing === 'tags' ? (
                      <TagList
                        label={PICKER_NAME.tags}
                        value={draft.tags}
                        known={knownTags}
                        onChange={(tags) => onChange({ ...draft, tags })}
                      />
                    ) : undefined
                  }
                >
                  <Disclosure
                    name={PICKER_NAME.tags}
                    value={tagsValue}
                    open={showing === 'tags'}
                    onPress={() => toggle('tags')}
                  />
                </Field>
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      {draft.allDay ? (
        <Text variant="caption" tone="muted" style={styles.note}>
          All-day events sit in the band above the grid for the whole of {'\u00A0'}
          {dayLabel.format(new Date(draft.startMs))}.
        </Text>
      ) : null}
    </Sheet>
  );
}

export interface PickerPlaneProps {
  /** What the picker sets: `Start time`. The same name its reading and its rows carry. */
  title: string;
  onDone: () => void;
  /**
   * `Done` for a picker. The occurrence question says `Keep editing` (#116): nothing was chosen
   * there, and the footer's `Cancel` already means throwing the edit away.
   */
  doneLabel?: string;
  children: ReactNode;
}

/**
 * The head of the docked picker plane: what is being set, and the way out of it. Exported for
 * `SessionSheet` (#362), whose window is set on the same plane.
 *
 * The **title is the reason the plane can be docked at all.** A wheel inside its own row is
 * named by the row above it; a wheel at the foot of the sheet has scrolled away from that row,
 * so it has to say for itself which of three readings it is about to change.
 *
 * `Done` is a quiet member — an unloaded one. Nothing is committed by pressing it: the value has
 * been the draft's since the wheel came to rest, and Save is still the only loaded control on
 * the sheet. Making this one a plate would put two of them on screen offering different things.
 *
 * It is the third way out of a picker, not the only one, for the reason the sheet itself gives
 * three: the reading that opened it closes it again, the system Back button closes it, and this
 * is here for anyone who reaches neither.
 */
export function PickerPlane({ title, onDone, doneLabel = 'Done', children }: PickerPlaneProps) {
  return (
    <>
      <View style={styles.planeHead}>
        <Text variant="label" tone="muted" caps numberOfLines={1} style={styles.planeTitle}>
          {title}
        </Text>
        <Button label={doneLabel} variant="quiet" onPress={onDone} />
      </View>
      {children}
    </>
  );
}

export interface DisclosureProps {
  /** What the picker sets, for the accessible name: `Start time`. */
  name: string;
  /** The reading itself, which is also the visible label. */
  value: string;
  /**
   * What is announced in place of `value`, when the two differ.
   *
   * Only the alerts row uses it. Its reading collapses past the first alert into a count so the
   * row stays one line — `30 minutes before +1` — and `+1` is a thing to look at rather than a
   * thing to hear, so the ear is given all of them by name.
   */
  spokenValue?: string;
  /**
   * A colour to show beside the reading — the Colour row's. A swatch, so it carries no type, and
   * the reading beside it says the colour in words (NFR-6).
   */
  swatch?: string;
  open: boolean;
  onPress: () => void;
}

/**
 * A reading that opens what sets it: a wheel on the docked plane, or a choice list under the row.
 * Exported for the Schedule Job's date rows and `SessionSheet` (#362).
 *
 * The reading is drawn in the cord **whether or not it is open**: a value that only turns blue
 * once you have found it is a control nobody knows is there, which is what the first build of
 * this row got wrong.
 *
 * **It now carries a drawn chevron at its far end** (#350) — down when closed, up when open. The
 * rule it replaces was "the value is the control, and a glyph would only repeat the label", and
 * the owner found the rows read as a dropdown that hid its choices: a blue value alone did not say
 * it opened. The chevron is the pager's arm turned a quarter, so it is direction, not a new mark.
 * Open is then carried by the chevron's turn, by weight, and by `expanded` for a screen reader —
 * none of them colour on its own (NFR-6).
 */
export function Disclosure({ name, value, spokenValue, swatch, open, onPress }: DisclosureProps) {
  const colour = useColour();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name + ', ' + (spokenValue ?? value)}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={[styles.disclosure, styles.withChevron]}
    >
      <View style={[styles.disclosureValue, swatch === undefined ? null : styles.withSwatch]}>
        {swatch === undefined ? null : (
          <View style={[styles.swatch, { backgroundColor: swatch }]} />
        )}
        <Text
          variant="body"
          tone="accent"
          numeric
          numberOfLines={1}
          style={[styles.reading, open ? styles.disclosureOpen : null]}
        >
          {value}
        </Text>
      </View>
      <Chevron direction={open ? 'up' : 'down'} ink={colour.accent} />
    </Pressable>
  );
}

interface ReadingProps {
  /** What the value is, for the ear: `Start time`. The visible label is the row's. */
  name: string;
  value: string;
  /** What is announced in place of `value`, as on `Disclosure`. */
  spokenValue?: string;
  swatch?: string;
  variant?: 'body' | 'heading';
}

/**
 * A value on a read-only event (#327): `Disclosure`'s row with the control taken out.
 *
 * Drawn in ink rather than the cord, and with no role, because it does nothing. It keeps the
 * 44dp row so the record has the editor's rhythm, and it wraps rather than truncating: with no
 * picker to open, the row is the only place the whole value can be read (FR-4).
 */
function Reading({ name, value, spokenValue, swatch, variant = 'body' }: ReadingProps) {
  return (
    <View
      accessible
      accessibilityLabel={name + ', ' + (spokenValue ?? value)}
      style={[styles.disclosure, swatch === undefined ? null : styles.withSwatch]}
    >
      {swatch === undefined ? null : <View style={[styles.swatch, { backgroundColor: swatch }]} />}
      <Text variant={variant} numeric={variant === 'body'} style={styles.reading}>
        {value}
      </Text>
    </View>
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
  disclosure: { flex: 1, minHeight: MIN_TARGET, justifyContent: 'center' },
  // The sheet's own title row, with the way out of the plane at the far end of it: same
  // horizontal rhythm, so the plane reads as part of the sheet rather than as something on it.
  planeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  // The title yields to the button rather than pushing it off: OS font scaling grows both, and
  // `Done` is the one of the two that has to stay whole.
  planeTitle: { flexShrink: 1 },
  disclosureOpen: { fontWeight: '700' },
  // The reading takes the row and yields to the chevron, which sits a step in from the far edge
  // so its turned ink clears the sheet's margin.
  withChevron: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.xs,
  },
  disclosureValue: { flex: 1, minWidth: 0 },
  withSwatch: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: spacing.sm,
  },
  // The size `EventColourList` draws the calendar's colour at: a line of body type, not a target.
  swatch: { width: 14, height: 14, borderRadius: radius.pill },
  // Beside a swatch the row is a flex row, and a long calendar name wraps rather than running
  // off the sheet.
  reading: { flexShrink: 1 },
  deleteSlot: { marginRight: 'auto' },
  note: { paddingTop: spacing.sm },
  // The TASKS group's field and list take the row's whole width, under its label.
  tasks: { flex: 1 },
  // Delete's sentence, between the plane's head and what it asks.
  planeNote: { paddingBottom: spacing.sm },
});
