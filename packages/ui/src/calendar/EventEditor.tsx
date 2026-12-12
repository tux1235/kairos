import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ScrollView } from 'react-native';
import type { ReactNode } from 'react';
import { parseEventText } from '@kairos/core';
import { Button, Chevron } from '../components/Button';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/Icon';
import { Notice } from '../components/Notice';
import { PLANE_TITLE, Sheet } from '../components/Sheet';
import { Switch } from '../components/Switch';
import { TextField } from '../components/TextField';
import { Text } from '../components/Text';
import { useColour, useTheme } from '../theme';
import { blend, calendarColourName, inkFor, inks, MIN_TARGET, radius, spacing } from '../tokens';
import { AlertList } from './AlertList';
import { CalendarChoiceList } from './CalendarChoiceList';
import { CALENDAR_COLOUR, EventColourList } from './EventColourList';
import { TagList } from './TagList';
import { EventTaskList } from './EventTaskList';
import type { EventTaskDraft } from './tasks';
import { InviteeList } from './InviteeList';
import { describeInvitees, summariseInvitees } from './invitees';
import type { Invitation, Reply, Rsvp } from './invitees';
import { Segmented } from '../components/Segmented';
import { RepeatList } from './RepeatList';
import { ScopeList } from './ScopeList';
import type { OccurrenceScope } from './ScopeList';
import { describeRepeat, repeatOf } from './repeat';
import type { WeekStart } from './month-grid';
import { sentenceLocale } from './sentence-locale';
import { DateWheel, TimeWheel } from './DateTimeWheels';
import { alertOffsets, describeAlerts, realignAlerts, summariseAlerts } from './alerts';
import { describeClashes } from './clashes';
import type { Clash } from './clashes';
import { FreeSlotList } from './FreeSlotList';
import type { FreeSlot } from './free-time';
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
 * What the pop-up is showing (#657), or the in-place row that is open. One thing at a time.
 * `save` and `delete` are the question of which occurrences (#116), not a row's picker. `task` is
 * the `New task` pop-up the TASKS group's `Add a task` opens (#694); `notes`, the Notes tile's (#697).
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
  | 'find'
  | 'propose'
  | 'save'
  | 'delete'
  | 'task'
  | 'notes'
  | null;

/**
 * The rows whose choices open in place, under the row itself (#350). Everything else — the
 * wheels, the Repeat, Alerts, Calendar, Colour and Tags lists, and the Save/Delete question —
 * pops up in the middle of the screen (#657): one value set, then straight back to the form.
 * These three stay in the form because they are not one value: Invitees is a small form of its
 * own, and Find a time and Propose are slots that belong under the times they change.
 */
type ChoiceRow = 'invitees' | 'find' | 'propose';
const CHOICE_ROWS: readonly OpenRow[] = ['invitees', 'find', 'propose'];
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
  find: 'Find a time',
  propose: 'Propose a new time',
  task: 'New task',
  notes: 'Notes',
} as const;

/** The answers, in the order the organiser's own calendar offers them. */
const REPLIES: readonly { value: Rsvp; label: string }[] = [
  { value: 'accepted', label: 'Accept' },
  { value: 'tentative', label: 'Maybe' },
  { value: 'declined', label: 'Decline' },
];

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
   * More than one and Save asks on a pop-up first; one is passed straight to `onSave`.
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
   * The week the calendar starts on, which "next friday" is counted in (FR-12, #765). Absent, the
   * parser's own Monday — the same default as the month grid's.
   */
  weekStartsOn?: WeekStart;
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
   * the alarm going on — and on Save while the phone is still `undetermined` (#824). The caller
   * asks the OS; the sheet does not know how.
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
   * "When could I fit this?" (D-4, #471): the next free windows that hold this event's length,
   * offered under When. Absent leaves the row out (an all-day event has no length to fit).
   */
  freeSlots?: readonly FreeSlot[];
  /** How far ahead `freeSlots` looked, said when there are none. */
  freeSlotDays?: number;
  /** Open with Find a time already open: the radar's `Move` (#471). Read when the sheet opens. */
  findOnOpen?: boolean;
  /**
   * Open with the Title focused, to type or dictate a sentence into: Android's New event
   * shortcut (#720). Read when the sheet opens.
   */
  focusTitle?: boolean;
  /**
   * This account's row when the event is an invitation it can answer (#583): the Your reply strip
   * under When, and no Find a time, since somebody else's meeting isn't this person's to move.
   */
  reply?: Invitation;
  /**
   * An answer, sent at once rather than on Save: a reply is an action, not an edit. A new time
   * comes with Maybe (Outlook takes one only with Maybe or Decline).
   */
  onReply?: (reply: Reply, proposal?: FreeSlot) => void;
  /** Open with the free times to propose already open: the radar's `Propose` (#583). */
  proposeOnOpen?: boolean;
  /**
   * Why this time isn't free (D-4, #471), when the free-time layer is on: `In the travel time
   * before Client (30 min).` Said on the strip after any clash, which is about the edit in hand.
   */
  notFree?: string | null;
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
 * **The wheel pops up in the middle of the screen (#657), not inside the row that discloses it.**
 * Opening it in the row made the form ~290dp taller than the sheet on a 390x780 board, and Ends,
 * Location and Notes went below an edge that could not be scrolled to — the one thing the device
 * pass of 2026-09-03 did not clear. Docked at the sheet's foot it read as more form. As a card
 * over the blurred sheet it adds nothing to the form: one value set, then straight back.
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
  weekStartsOn,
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
  freeSlots,
  freeSlotDays = 14,
  findOnOpen = false,
  focusTitle = false,
  reply,
  onReply,
  proposeOnOpen = false,
  notFree = null,
  tasks,
  onTasksChange,
  keptTasks = 0,
}: EventEditorProps) {
  const colour = useColour();
  // Which picker is showing is the sheet's own business, not the draft's: it is undone by
  // closing the sheet, and the caller has no use for it.
  const [open, setOpen] = useState<OpenRow>(null);
  // The words typed on the `New task` pop-up (#694), emptied each time it opens.
  const [newTask, setNewTask] = useState('');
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
   * A **new** event has no id, so it is keyed `''`, which no event's id is: two of them running
   * back to back are told apart by the `null` the sheet passes through in between — which is the
   * same transition that closes it. Keyed by its `null` id, a new event read as a closed sheet,
   * and nothing was reset between two new ones (#552).
   */
  const sheetKey = draft === null ? null : (draft.id ?? '');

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
    // The radar's Move opens the sheet on its free slots (#471); anything else opens closed.
    setOpen(findOnOpen ? 'find' : proposeOnOpen ? 'propose' : null);
    setParsed(null);
    // A sentence read in a cancelled draft is read again in the next one (#552).
    consumed.current = null;
    // `findOnOpen` is read as the sheet opens, not watched: it says how this event was opened.
  }, [sheetKey]);

  useEffect(() => {
    // Find a time's slots open right under When, which must stay in sight: the times it changes.
    // A proposal's do too, under the reply they are sent with.
    if (!isChoice(open) || open === 'find' || open === 'propose') return;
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

  /**
   * The `New task` pop-up (#694): one field and Add, held back until there are words. Add or
   * Return puts the task on the list and closes it; Cancel, a tap outside and Back close it with
   * nothing added, which is why the field acts on Return alone and not on its blur.
   */
  const addTask = () => {
    const title = newTask.trim();
    if (title === '' || onTasksChange === undefined) return;
    onTasksChange([...(tasks ?? []), { id: null, title, done: false }]);
    close();
  };
  const taskPlane =
    showing !== 'task' ? undefined : (
      <PickerPlane title={PICKER_NAME.task} doneLabel="Cancel" onDone={close}>
        <TextField
          label="Task"
          value={newTask}
          onChange={setNewTask}
          onSubmit={addTask}
          autoFocus
        />
        <View style={styles.planeFoot}>
          <Button label="Add" onPress={addTask} disabled={newTask.trim() === ''} />
        </View>
      </PickerPlane>
    );

  const doneTasks = (tasks ?? []).filter((task) => task.done).length;
  // What has to be done for it (#467, ADR-022). A repeating event's tasks are the occurrence's
  // own, which the line under the list says. On a record too (#544): the tasks are the owner's,
  // not the calendar's, so a feed's lesson can carry them though the lesson can't be changed.
  const tasksSection =
    onTasksChange === undefined ? null : (
      <Section
        title="Tasks"
        aside={
          (tasks ?? []).length === 0 ? undefined : `${doneTasks} of ${(tasks ?? []).length} done`
        }
      >
        <EventTaskList
          value={tasks ?? []}
          onChange={onTasksChange}
          onAdd={() => {
            setNewTask('');
            setOpen('task');
          }}
          note={
            draft.rrule === null
              ? undefined
              : `For ${dayLabel.format(new Date(draft.startMs))} only, not every time it repeats.`
          }
        />
      </Section>
    );

  if (readOnly) {
    // The same sheet with every control taken out: a record of the event, not an invitation to
    // change it. What is empty is left out rather than drawn as a prompt nobody can act on.
    // Its tasks stay: the caller keeps them when the record closes, as it has no Save (#544).
    const readable = chosenCalendar?.name ?? calendarName;
    return (
      <Sheet
        visible
        tall
        title="Event"
        header={
          <View style={styles.bar}>
            <View />
            <Button label="Close" variant="quiet" onPress={onDismiss} />
          </View>
        }
        onDismiss={onDismiss}
        bottomInset={bottomInset}
        topInset={topInset}
        onPlaneClose={close}
        plane={taskPlane}
        notice={
          // Quiet and with no action: nothing failed, and there is nowhere in Kairos to take it.
          <Notice
            message={
              `Kairos can only read ${readable ?? "this event's calendar"}, so this event can't be changed here.` +
              (tasksSection === null ? '' : ' Tasks you add stay in Kairos.')
            }
          />
        }
      >
        <Text
          variant="title"
          accessibilityLabel={'Title, ' + (draft.title || 'Untitled')}
          style={styles.titleRead}
        >
          {draft.title || 'Untitled'}
        </Text>
        <CalendarLine
          name={readable}
          swatch={chosenCalendar?.colour ?? calendarColour}
          place={draft.location}
        />
        <TimeBlock
          day={dayLabel.format(new Date(draft.startMs))}
          allDay={draft.allDay}
          start={clock.format(new Date(draft.startMs))}
          end={clock.format(new Date(draft.endMs))}
          endDay={endsOnAnotherDay ? dayOnly.format(new Date(draft.endMs)) : undefined}
        />
        <View style={[styles.tiles, { borderBottomColor: colour.border }]}>
          <Tile icon="repeat" title="Repeat" name={PICKER_NAME.repeat} value={repeatValue} />
          <Tile
            icon="bell"
            title="Alerts"
            name={PICKER_NAME.alerts}
            value={summariseAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
            spokenValue={describeAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
            right
          />
          {draft.location === '' ? null : (
            <Tile icon="pin" title="Where" name="Location" value={draft.location} />
          )}
          {draft.notes === '' ? null : (
            <Tile
              icon="note"
              title="Notes"
              name="Notes"
              value={draft.notes}
              quiet
              right={draft.location !== ''}
            />
          )}
        </View>
        {draft.allDay ? (
          <Text variant="caption" tone="muted" style={styles.note}>
            All-day events sit in the band above the grid for the whole of{' '}
            {dayLabel.format(new Date(draft.startMs))}.
          </Text>
        ) : null}
        {tasksSection}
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
   * **A sentence is read once.** Committing again must not read what it left behind as a second
   * sentence on top of the first, nor read a sentence that was taken back. Both the sentence consumed and the
   * title left behind are remembered, because only one of the two is on screen afterwards and
   * which one depends on the caller having applied the change.
   *
   * The locale's clock and date order come from `Intl`, the week from the caller (#765).
   */
  const commitTitle = () => {
    const last = consumed.current;
    if (last !== null && (draft.title === last.from || draft.title === last.to)) return;
    const parsed = parseEventText(draft.title, {
      now: now(),
      timeZone,
      weekStartsOn,
      ...sentenceLocale(locale),
    });
    const applied = applyParsedText(draft, parsed);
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

  /**
   * Save, asking the phone first if it never was (#824). A new event opens with the default
   * alerts already set, so no change crosses from none to one, and without this the phone was
   * never asked and the alert never arrived.
   */
  const save = () => {
    if (asksToBeTold && notifying === 'undetermined') onAskedToBeTold?.();
    commit('save', saveScopes, onSave);
  };

  /** What this event overlaps, as the strip says it (`clashes.ts`). `null` for nothing. */
  const clash = describeClashes(clashes, { timeZone, locale });

  /** All-day on or off. The alerts move with it, to the nearest offset the new kind offers. */
  const setAllDayTo = (allDay: boolean) => {
    // An alert is measured against a start that has just become local midnight, so `30` would
    // stop meaning "half an hour before the meeting" and start meaning 23:30 the night before.
    const moved = setAllDay(draft, allDay, timeZone);
    onChange({
      ...moved,
      alerts: realignAlerts(moved.alerts, alertOffsets(allDay, workingStartHour)),
    });
  };
  return (
    <Sheet
      visible
      tall
      title={
        draft.id === null ? 'New event' : editingSeries ? 'Edit repeating event' : 'Edit event'
      }
      // The editor comp's bar: the way out outlined, so it reads plainly as a button (#588), and
      // Save as the one solid plate.
      header={
        <View style={styles.bar}>
          <Button label="Cancel" variant="quiet" onPress={onDismiss} />
          <Button label="Save" onPress={save} />
        </View>
      }
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      onPlaneClose={close}
      scrollRef={scroll}
      plane={
        showing === null || isChoice(showing) ? undefined : showing === 'task' ? (
          taskPlane
        ) : showing === 'save' || showing === 'delete' ? (
          <PickerPlane title={SCOPE_QUESTION[showing]} doneLabel="Keep editing" onDone={close}>
            {showing === 'delete' && deleteNote !== undefined ? (
              <Text variant="body" style={styles.planeNote}>
                {deleteNote}
              </Text>
            ) : null}
            {showing === 'delete' && (deleteScopes ?? []).length <= 1 ? (
              // One answer, so the question is only "are you sure": a ruled row in `danger` ink
              // that is the press itself, rather than a second red pill over the sheet's Delete.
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
            {showing === 'notes' ? (
              // The draft as typed, as a wheel's turn is, so Done keeps it (#697).
              <TextField
                label={PICKER_NAME.notes}
                value={draft.notes}
                onChange={(notes) => onChange({ ...draft, notes })}
                placeholder="Add notes"
                multiline
                autoFocus
              />
            ) : showing === 'calendar' ? (
              <CalendarChoiceList
                label={PICKER_NAME.calendar}
                calendars={calendars}
                value={shownCalendarId}
                onChange={(calendarId) => choose({ ...draft, calendarId })}
              />
            ) : showing === 'colour' ? (
              <EventColourList
                label={PICKER_NAME.colour}
                value={draft.ownColour}
                calendarColour={zeroColour}
                // The draft's `colour` is what the board draws, so it moves with the choice.
                onChange={(ownColour) =>
                  choose({ ...draft, ownColour, colour: ownColour ?? zeroColour })
                }
              />
            ) : showing === 'repeat' ? (
              <RepeatList
                label={PICKER_NAME.repeat}
                value={draft.rrule}
                onChange={(rrule) => choose({ ...draft, rrule })}
                startMs={draft.startMs}
                reading={repeatReading}
              />
            ) : showing === 'alerts' ? (
              <>
                <AlertList
                  label={PICKER_NAME.alerts}
                  offsets={offsets}
                  value={draft.alerts}
                  onChange={(alerts) => changeTelling({ ...draft, alerts })}
                  allDay={draft.allDay}
                  locale={locale}
                />
                {/* Below the list rather than in it, because it is not one of the offsets: the
                    alarm is a property of the whole set. Absent where the platform cannot sound
                    one. */}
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
            ) : showing === 'tags' ? (
              <TagList
                label={PICKER_NAME.tags}
                value={draft.tags}
                known={knownTags}
                onChange={(tags) => onChange({ ...draft, tags })}
              />
            ) : showing === 'day' ? (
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
        // The undo goes first while it lives: it lasts exactly as long as the parse is the last
        // thing that happened. Then the clash, which is about the edit in hand and changes with
        // every spin of a wheel. Then the permission, a standing fact about the phone.
        showUndo ? (
          <Notice
            message="Title read as a sentence."
            action={{ label: 'Undo', onPress: undoParse }}
          />
        ) : reply?.error !== undefined ? (
          // NFR-9: the reply didn't fully go, in the sync's own sentence. Quiet: nothing on this
          // phone is lost, and answering again is right above it.
          <Notice message={reply.error} />
        ) : clash !== null ? (
          // Quiet, and with no action: an overlap is often deliberate, and the way out of it is
          // the times directly above.
          <Notice message={clash.message} spoken={clash.spoken} />
        ) : notFree !== null ? (
          // Quiet for the same reason: free time is advice about the hour, never a refusal.
          <Notice message={notFree} />
        ) : undeliverable ? (
          // Quiet, not `danger`: nothing has failed and nothing is lost. The alerts are kept and
          // will be delivered the day the phone is willing.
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
    >
      {/* The title is the sheet's heading, typed straight onto the paper (FR-12 reads it as a
          sentence when it is committed). Held in a box of its own: the field grows to fill its
          parent, and the tall sheet's free space is the Delete footer's, not the title's. */}
      <View>
        <TextField
          label="Title"
          value={draft.title}
          onChange={(title) => onChange({ ...draft, title })}
          onCommit={commitTitle}
          placeholder="Untitled"
          appearance="title"
          autoFocus={focusTitle}
        />
      </View>

      {/* Which calendar it is in and where, on one line under the title. It opens the calendar
          list when there is more than one to choose between (#236, #250). Its dot is the ink the
          event prints in, and is where that ink is chosen (FR-13): the comp has no Colour row. */}
      <View>
        <CalendarLine
          name={calendars.length > 0 || calendarName !== undefined ? calendarValue : undefined}
          spokenName={calendarSpoken}
          swatch={draft.ownColour ?? zeroColour}
          place={draft.location}
          open={showing === 'calendar'}
          onPress={calendars.length > 0 ? () => toggle('calendar') : undefined}
          colourValue={colourValue}
          colourOpen={showing === 'colour'}
          onColour={canColourAndTag ? () => toggle('colour') : undefined}
        />
      </View>

      <TimeBlock
        day={dayLabel.format(new Date(draft.startMs))}
        allDay={draft.allDay}
        start={clock.format(new Date(draft.startMs))}
        end={clock.format(new Date(draft.endMs))}
        endDay={endsOnAnotherDay ? dayOnly.format(new Date(draft.endMs)) : undefined}
        open={showing}
        onDay={() => toggle('day')}
        onStart={() => toggle('start')}
        onEnd={() => toggle('end')}
        onAllDay={setAllDayTo}
      />

      {reply === undefined ? null : (
        <ReplyStrip
          reply={reply}
          onReply={(...answer) => onReply?.(...answer)}
          freeSlots={draft.allDay ? undefined : freeSlots}
          freeSlotDays={freeSlotDays}
          length={draft.endMs - draft.startMs}
          proposing={showing === 'propose'}
          onPropose={() => toggle('propose')}
          setRow={(node) => {
            rows.current.propose = node;
          }}
          timeZone={timeZone}
          locale={locale}
        />
      )}

      {freeSlots === undefined || draft.allDay || reply !== undefined ? null : (
        <View
          ref={(node) => {
            rows.current.find = node;
          }}
          style={[styles.find, { borderBottomColor: colour.border }]}
        >
          <FindRow
            name={PICKER_NAME.find}
            next={
              freeSlots[0] === undefined
                ? 'Nothing free'
                : `${dayOnly.format(new Date(freeSlots[0].startMs))} ${clock.format(new Date(freeSlots[0].startMs))}`
            }
            open={showing === 'find'}
            onPress={() => toggle('find')}
          />
          {showing === 'find' ? (
            <FreeSlotList
              label={PICKER_NAME.find}
              slots={freeSlots}
              days={freeSlotDays}
              timeZone={timeZone}
              locale={locale}
              onChoose={(slot) =>
                choose({
                  ...draft,
                  startMs: slot.startMs,
                  endMs: slot.startMs + (draft.endMs - draft.startMs),
                })
              }
            />
          ) : null}
        </View>
      )}

      {/* Repeat and Alerts are the two times still to know about *when*; Where and Notes say what
          happens there. Their choices pop up (#657), and the notes are written on one (#697). */}
      <View style={[styles.tiles, { borderBottomColor: colour.border }]}>
        <Tile
          icon="repeat"
          title="Repeat"
          name={PICKER_NAME.repeat}
          value={repeatValue}
          open={showing === 'repeat'}
          onPress={() => toggle('repeat')}
        />
        <Tile
          icon="bell"
          title="Alerts"
          name={PICKER_NAME.alerts}
          value={summariseAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
          spokenValue={describeAlerts(draft.alerts, alertReading, canAlarm && draft.alarm)}
          right
          open={showing === 'alerts'}
          onPress={() => toggle('alerts')}
        />
        <Tile icon="pin" title="Where">
          {/* Boxed, so the field keeps its own height beside a taller Notes, as the title's. */}
          <View>
            <TextField
              label="Location"
              value={draft.location}
              onChange={(location) => onChange({ ...draft, location })}
              placeholder="Add a place"
              appearance="flat"
            />
          </View>
        </Tile>
        <Tile
          icon="note"
          title="Notes"
          name={PICKER_NAME.notes}
          value={draft.notes === '' ? 'Add notes' : draft.notes}
          spokenValue={draft.notes === '' ? 'None' : draft.notes}
          quiet
          right
          open={showing === 'notes'}
          onPress={() => toggle('notes')}
        />
      </View>
      {tasksSection}

      {/* Who is coming (FR-8, #308). Absent where nobody would send the invitation. */}
      {canInvite ? (
        <View ref={(node) => void (rows.current.invitees = node)}>
          <Section title="Invitees">
            <Disclosure
              name={PICKER_NAME.invitees}
              value={summariseInvitees(draft.invitees)}
              spokenValue={describeInvitees(draft.invitees)}
              open={showing === 'invitees'}
              onPress={() => toggle('invitees')}
            />
            {showing === 'invitees' ? (
              <InviteeList
                label={PICKER_NAME.invitees}
                value={draft.invitees}
                known={knownInvitees}
                onChange={(invitees) => onChange({ ...draft, invitees })}
              />
            ) : null}
          </Section>
        </View>
      ) : null}

      {/* What the event is filed as (FR-13): its tags as rubber stamps. Its own colour is the
          calendar line's dot, above. */}
      {canColourAndTag ? (
        <Section title="Tags">
          <Stamps
            tags={draft.tags}
            open={showing === 'tags'}
            onPress={() => toggle('tags')}
            summary={tagsValue}
          />
        </Section>
      ) : null}

      {draft.allDay ? (
        <Text variant="caption" tone="muted" style={styles.note}>
          All-day events sit in the band above the grid for the whole of {' '}
          {dayLabel.format(new Date(draft.startMs))}.
        </Text>
      ) : null}

      {/* At the sheet's foot, as the comp has it, with whatever room is left above it: a red
          outline, never a filled plate. Held while the plane asks, because pressing it again
          would only ask again. */}
      {onDelete === undefined ? null : (
        <View style={styles.deleteSlot}>
          <Button
            label="Delete event"
            leading="trash"
            variant="danger"
            disabled={showing === 'delete'}
            onPress={() => commit('delete', deleteScopes, onDelete)}
          />
        </View>
      )}
    </Sheet>
  );
}

interface CalendarLineProps {
  /** The calendar's name. Absent where there is none to name (a signed-out device's own). */
  name?: string;
  spokenName?: string;
  swatch?: string;
  place: string;
  open?: boolean;
  /** Opens the calendar list. Absent where there is nothing to choose between. */
  onPress?: () => void;
  /** The event's own colour as the Colour list names it: `Calendar colour`, `Green`. */
  colourValue?: string;
  colourOpen?: boolean;
  /** Opens the Colour list from the dot. Absent where the event cannot keep a colour of its own. */
  onColour?: () => void;
}

/**
 * The line under the title: the event's ink, then its calendar's name and where
 * (`● Personal · Room 14`). The dot and the name are two targets, side by side: the dot chooses
 * the ink, the name the calendar.
 */
function CalendarLine({
  name,
  spokenName,
  swatch,
  place,
  open = false,
  onPress,
  colourValue,
  colourOpen = false,
  onColour,
}: CalendarLineProps) {
  const { colour, scheme } = useTheme();
  const text = [name, place.trim()].filter(Boolean).join(' · ');
  if (text === '' && onPress === undefined && onColour === undefined) return null;
  const dot =
    swatch === undefined ? null : (
      <View
        style={[
          styles.calendarSwatch,
          { backgroundColor: inkFor(swatch, scheme), mixBlendMode: blend[scheme] },
        ]}
      />
    );
  const words = (
    <>
      <Text variant="body" numberOfLines={1} style={styles.calendarText}>
        {text === '' ? 'Default' : text}
      </Text>
      {onPress === undefined ? null : (
        <Chevron direction={open ? 'up' : 'down'} ink={colour.text} />
      )}
    </>
  );
  return (
    <View style={styles.calendarLine}>
      {onColour === undefined ? (
        dot
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={PICKER_NAME.colour + ', ' + (colourValue ?? CALENDAR_COLOUR)}
          accessibilityState={{ expanded: colourOpen }}
          aria-expanded={colourOpen}
          hitSlop={DOT_SLOP}
          onPress={onColour}
          style={({ pressed }) => [
            styles.dotTarget,
            (pressed || colourOpen) && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          {dot}
        </Pressable>
      )}
      {text === '' && onPress === undefined ? null : onPress === undefined ? (
        <View
          accessible
          accessibilityLabel={PICKER_NAME.calendar + ', ' + (name ?? text)}
          style={styles.calendarName}
        >
          {words}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={PICKER_NAME.calendar + ', ' + (spokenName ?? name ?? 'Default')}
          hitSlop={SLOP}
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          onPress={onPress}
          style={({ pressed }) => [
            styles.calendarName,
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          {words}
        </Pressable>
      )}
    </View>
  );
}

/**
 * The most the Starts and Ends figures grow with Text Size (#815), as the board's hour readings
 * stop (#533). Two 40dp figures and the arrow share a phone's width: at 2x each was 80dp and was
 * cut to `09:…`. At 1.4x a 24-hour figure is about 147dp, still the largest type in the sheet,
 * which fits a 390dp phone's 156 but not a 375dp phone's 148 or a 320dp phone's 121. So past
 * what its room holds, a figure is also set smaller until it is whole (`adjustsFontSizeToFit`,
 * one line), which a 12-hour `11:45 PM` needs at any size.
 */
const FIGURE_MAX_SCALE = 1.4;
const FIGURE_MIN_FIT = 0.5;

interface TimeBlockProps {
  day: string;
  allDay: boolean;
  start: string;
  end: string;
  /** The day it ends on, when that is not the day it starts. */
  endDay?: string;
  /** Which picker is open, so its reading says so. Absent on a read-only event. */
  open?: OpenRow;
  onDay?: () => void;
  onStart?: () => void;
  onEnd?: () => void;
  onAllDay?: (allDay: boolean) => void;
}

/**
 * When, as the editor comp prints it: between two key rules, the day with the all-day switch
 * opposite it, then the start and the end as large riso-blue figures with an arrow between. Each
 * reading opens its wheel on a pop-up (#657).
 */
function TimeBlock({
  day,
  allDay,
  start,
  end,
  endDay,
  open = null,
  onDay,
  onStart,
  onEnd,
  onAllDay,
}: TimeBlockProps) {
  const { colour, scheme } = useTheme();
  const figure = [styles.figure, { color: inks[scheme].blue, mixBlendMode: blend[scheme] }];
  return (
    <View style={[styles.timeBlock, { borderColor: colour.borderStrong }]}>
      <View style={styles.dayLine}>
        <Reader name={PICKER_NAME.day} value={day} open={open === 'day'} onPress={onDay} slim>
          <Text variant="title" numeric numberOfLines={2} style={styles.day}>
            {day}
          </Text>
          {/* The day opens its wheel as the times do, and says so: in key ink, it read as a
              heading beside their blue figures (#561). */}
          {onDay === undefined ? null : (
            <Chevron direction={open === 'day' ? 'up' : 'down'} ink={colour.text} />
          )}
        </Reader>
        {onAllDay === undefined ? (
          allDay ? (
            <Text variant="body" tone="muted" style={styles.allDay}>
              All day
            </Text>
          ) : null
        ) : (
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="All-day"
            accessibilityState={{ checked: allDay }}
            aria-checked={allDay}
            hitSlop={SLOP}
            onPress={() => onAllDay(!allDay)}
            style={styles.allDayTarget}
          >
            <Text variant="body" tone={allDay ? 'default' : 'muted'} style={styles.allDay}>
              {allDay ? 'All-day on' : 'All-day off'}
            </Text>
          </Pressable>
        )}
      </View>
      {allDay ? null : (
        <View style={styles.times}>
          <Reader name={PICKER_NAME.start} value={start} open={open === 'start'} onPress={onStart}>
            <Text variant="caption" tone="faint" caps style={styles.key}>
              Starts
            </Text>
            <Text
              numeric
              numberOfLines={1}
              maxScale={FIGURE_MAX_SCALE}
              adjustsFontSizeToFit
              minimumFontScale={FIGURE_MIN_FIT}
              style={figure}
            >
              {start}
            </Text>
          </Reader>
          <View aria-hidden style={styles.arrow}>
            <Icon name="arrow" ink={colour.textFaint} size={26} weight={1.5} />
          </View>
          <Reader
            name={PICKER_NAME.end}
            value={endDay === undefined ? end : `${end} (${endDay})`}
            open={open === 'end'}
            onPress={onEnd}
          >
            <Text variant="caption" tone="faint" caps style={styles.key}>
              {endDay === undefined ? 'Ends' : `Ends ${endDay}`}
            </Text>
            <Text
              numeric
              numberOfLines={1}
              maxScale={FIGURE_MAX_SCALE}
              adjustsFontSizeToFit
              minimumFontScale={FIGURE_MIN_FIT}
              style={figure}
            >
              {end}
            </Text>
          </Reader>
        </View>
      )}
    </View>
  );
}

interface ReaderProps {
  /** A one-line reading drawn at its type's height, its target grown by slop instead. */
  slim?: boolean;
  name: string;
  value: string;
  open: boolean;
  onPress?: () => void;
  children: ReactNode;
}

/** A reading that opens its picker, or, on a read-only event, the reading alone. */
function Reader({ name, value, open, onPress, children, slim = false }: ReaderProps) {
  const colour = useColour();
  if (onPress === undefined) {
    return (
      <View
        accessible
        accessibilityLabel={name + ', ' + value}
        style={slim ? styles.slim : styles.reader}
      >
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name + ', ' + value}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      hitSlop={slim ? SLOP : undefined}
      style={({ pressed }) => [
        slim ? styles.slim : styles.reader,
        (pressed || open) && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      {children}
    </Pressable>
  );
}

interface TileProps {
  icon: IconName;
  /** The tile's key, set in small caps: `Repeat`. */
  title: string;
  /** For a reading: what it sets, to the ear (`Repeat`), and the reading itself. */
  name?: string;
  value?: string;
  spokenValue?: string;
  /** The notes' smaller, muted reading. */
  quiet?: boolean;
  open?: boolean;
  onPress?: () => void;
  /** A field typed straight into the tile, in place of a reading. */
  children?: ReactNode;
  /** The right-hand column: no rule at its far edge, only between the two. */
  right?: boolean;
}

/** One of the editor comp's four tiles: a stroked mark and a key over the value. */
function Tile({
  icon,
  title,
  name,
  value,
  spokenValue,
  quiet = false,
  open = false,
  onPress,
  children,
  right = false,
}: TileProps) {
  const colour = useColour();
  const head = (
    <View style={styles.tileKey}>
      <Icon name={icon} ink={colour.textFaint} size={13} weight={2.2} />
      <Text variant="caption" tone="faint" caps numberOfLines={1} style={styles.key}>
        {title}
      </Text>
    </View>
  );
  const body =
    children ??
    (value === undefined ? null : (
      <Text
        variant="body"
        tone={quiet ? 'muted' : 'default'}
        numberOfLines={quiet ? 3 : 2}
        style={quiet ? styles.tileQuiet : styles.tileValue}
      >
        {value}
      </Text>
    ));
  const style = [
    styles.tile,
    right ? styles.tileRight : styles.tileLeft,
    { borderBottomColor: colour.border, borderRightColor: colour.border },
  ];
  if (onPress === undefined) {
    return (
      <View
        style={style}
        accessible={children === undefined}
        accessibilityLabel={
          children === undefined ? `${name ?? title}, ${spokenValue ?? value}` : undefined
        }
      >
        {head}
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name ?? title}, ${spokenValue ?? value}`}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={({ pressed }) => [
        ...style,
        (pressed || open) && { backgroundColor: colour.surfaceMuted },
      ]}
    >
      {head}
      {body}
    </Pressable>
  );
}

interface ReplyStripProps {
  reply: Invitation;
  onReply: (reply: Reply, proposal?: FreeSlot) => void;
  /** Absent leaves Propose out, as on an all-day event. */
  freeSlots?: readonly FreeSlot[];
  freeSlotDays: number;
  /** The event's length, which a proposed time keeps. */
  length: number;
  proposing: boolean;
  onPropose: () => void;
  setRow: (node: View | null) => void;
  timeZone: string;
  locale?: string;
}

/**
 * Your reply (#583; the owner's pick through Impeccable, 2026-10-10): under When, a key over the
 * three answers as die-cut pills, the one given printed solid. An answer is sent when pressed.
 *
 * On Outlook alone, Propose a new time opens the free times under it, Find a time's construction,
 * and the one pressed goes as Maybe. The time last proposed is said under the answers.
 */
function ReplyStrip({
  reply,
  onReply,
  freeSlots,
  freeSlotDays,
  length,
  proposing,
  onPropose,
  setRow,
  timeZone,
  locale,
}: ReplyStripProps) {
  const colour = useColour();
  const clock = clockFormat(locale, timeZone);
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  });
  const dayOnly = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone });
  const proposed = reply.proposed;
  const first = freeSlots?.[0];

  return (
    <View ref={setRow} style={[styles.reply, { borderBottomColor: colour.border }]}>
      <View style={styles.tileKey}>
        <Icon name="check" ink={colour.textFaint} size={13} weight={2.2} />
        <Text variant="caption" tone="faint" caps numberOfLines={1} style={styles.key}>
          Your reply
        </Text>
      </View>
      <Segmented
        label="Your reply"
        options={REPLIES}
        value={reply.rsvp}
        onChange={(answer) => {
          if (answer !== 'needs_action') onReply(answer);
        }}
      />
      {proposed === undefined ? null : (
        <Text variant="caption" tone="muted" numeric>
          {`You proposed ${day.format(new Date(proposed.startMs))} ${clock.format(new Date(proposed.startMs))}–${clock.format(new Date(proposed.endMs))}`}
        </Text>
      )}
      {!reply.canPropose || freeSlots === undefined ? null : (
        <View>
          <FindRow
            name={PICKER_NAME.propose}
            next={
              first === undefined
                ? 'Nothing free'
                : `${dayOnly.format(new Date(first.startMs))} ${clock.format(new Date(first.startMs))}`
            }
            open={proposing}
            onPress={onPropose}
          />
          {proposing ? (
            <FreeSlotList
              label={PICKER_NAME.propose}
              slots={freeSlots}
              days={freeSlotDays}
              timeZone={timeZone}
              locale={locale}
              onChoose={(slot) => {
                onReply('tentative', { startMs: slot.startMs, endMs: slot.startMs + length });
                // Sent, so the list closes, as Find a time's does on a choice.
                onPropose();
              }}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

interface FindRowProps {
  /** Find a time, or a proposal's Propose a new time (#583). */
  name: string;
  /** The first free time that fits, `9 Oct 13:00`, or `Nothing free`. */
  next: string;
  open: boolean;
  onPress: () => void;
}

/**
 * Find a time (#471), under When: a tile's key over the next free time that fits, and a chevron
 * that says the slots open below. The whole width is the target.
 */
function FindRow({ name, next, open, onPress }: FindRowProps) {
  const colour = useColour();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, next free ${next}`}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={({ pressed }) => [styles.findRow, pressed && { backgroundColor: colour.surfaceMuted }]}
    >
      <View style={styles.findText}>
        <View style={styles.tileKey}>
          <Icon name="clock" ink={colour.textFaint} size={13} weight={2.2} />
          <Text variant="caption" tone="faint" caps numberOfLines={1} style={styles.key}>
            {name}
          </Text>
        </View>
        <Text
          variant="body"
          numeric
          numberOfLines={1}
          style={[styles.tileValue, open ? styles.disclosureOpen : null]}
        >
          {`Next free ${next}`}
        </Text>
      </View>
      <Chevron direction={open ? 'up' : 'down'} ink={colour.text} />
    </Pressable>
  );
}

/** A group of the editor under its small-caps key, with a count at the far end (`1 of 3 done`). */
function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text variant="caption" tone="faint" caps numberOfLines={1} style={styles.key}>
          {title}
        </Text>
        {aside === undefined ? null : (
          <Text variant="caption" tone="faint" numeric numberOfLines={1} style={styles.key}>
            {aside}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

interface StampsProps {
  tags: readonly string[];
  open: boolean;
  onPress: () => void;
  /** The reading to the ear: the tags joined, or `None`. */
  summary: string;
}

/**
 * The event's tags, as the comp prints them: each a rubber stamp, square-cornered and set down a
 * degree or so off true. The whole row opens the list to add or take one off; only an event with
 * none yet shows the dashed `+ Add a tag` stamp, since the comp's tagged event shows no extra one.
 */
function Stamps({ tags, open, onPress, summary }: StampsProps) {
  const colour = useColour();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={PICKER_NAME.tags + ', ' + summary}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={styles.stamps}
    >
      {tags.map((tag, index) => (
        <View
          key={tag}
          style={[
            styles.stamp,
            {
              borderColor: colour.text,
              transform: [{ rotate: index % 2 === 0 ? '-1.5deg' : '1deg' }],
            },
          ]}
        >
          <Text variant="label" numberOfLines={1} style={styles.stampText}>
            {tag}
          </Text>
        </View>
      ))}
      {tags.length === 0 ? (
        <View style={[styles.stamp, styles.stampAdd, { borderColor: colour.textFaint }]}>
          <Text variant="label" tone="faint" numberOfLines={1} style={styles.stampText}>
            + Add a tag
          </Text>
        </View>
      ) : null}
    </Pressable>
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
 * The head of a pop-up (#657): what is being set, and the way out of it. Exported for
 * `SessionSheet` (#362), whose window is set on the same plane.
 *
 * The **title is what lets the card stand apart from its row.** A wheel inside its own row is
 * named by the row above it; a wheel on a card has its row behind the blur, so it has to say
 * for itself which of three readings it is about to change.
 *
 * `Done` is a quiet member — an unloaded one. Nothing is committed by pressing it: the value has
 * been the draft's since the wheel came to rest, and Save is still the only loaded control on
 * the sheet. Making this one a plate would put two of them on screen offering different things.
 *
 * It is the third way out of a picker, not the only one, for the reason the sheet itself gives
 * three: a tap outside the card closes it, the system Back button closes it, and this is here
 * for anyone who reaches neither.
 */
export function PickerPlane({ title, onDone, doneLabel = 'Done', children }: PickerPlaneProps) {
  return (
    <>
      <View style={styles.planeHead}>
        <Text
          variant="label"
          tone="muted"
          caps
          numberOfLines={1}
          nativeID={PLANE_TITLE}
          style={styles.planeTitle}
        >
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
  /** How many lines the reading may take: one, but a task's notes take three (#762). */
  lines?: number;
  /** The reading is a prompt, not a value (`Add notes`), so it is muted. */
  quiet?: boolean;
  open: boolean;
  onPress: () => void;
}

/**
 * A reading that opens what sets it: a wheel or a list on a pop-up, or a list under the row.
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
export function Disclosure({
  name,
  value,
  spokenValue,
  swatch,
  lines = 1,
  quiet = false,
  open,
  onPress,
}: DisclosureProps) {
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
          tone={quiet ? 'muted' : 'default'}
          numeric
          numberOfLines={lines}
          style={[styles.reading, open ? styles.disclosureOpen : null]}
        >
          {value}
        </Text>
      </View>
      <Chevron direction={open ? 'up' : 'down'} ink={colour.text} />
    </Pressable>
  );
}

/**
 * What a slim reading adds to its drawn height to reach the touch floor: the comp sets the day
 * line and the calendar line at their type's height, and the targets stay full size.
 */
const SLOP = { top: 10, bottom: 10, left: 0, right: 0 };

/**
 * The calendar line's dot, grown to the touch floor: into the margin, and up and down. The web
 * has no slop, so there the target is `dotTarget`'s 24 (#735).
 */
const DOT_SLOP = { top: 11, bottom: 11, left: 17, right: 5 };

/** Exported for the caller that opens a new draft and wants the same default the sheet assumes. */
export { DEFAULT_DURATION_MINUTES };

const styles = StyleSheet.create({
  // The editor comp's bar: Cancel at the leading edge, Save at the trailing. The sheet's header
  // sits 4dp in at the leading edge and 8 at the trailing; the bar takes the other 4, so the two
  // pills stand the same distance in.
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.xs,
  },
  titleRead: { fontSize: 34, lineHeight: 40, letterSpacing: -1.4, paddingTop: spacing.sm },
  calendarLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  calendarName: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
    minHeight: 24,
    borderRadius: radius.sm,
  },
  // At the calendar name's 15dp, as the times' riso blue is beside its 40 (#588).
  calendarSwatch: { width: 16, height: 16, borderRadius: radius.pill },
  // The dot drawn at the comp's size, its press shown as a disc just round it: 24 across, the web's
  // target floor (WCAG 2.5.8), and the margin takes the padding back so the dot sits put (#735).
  dotTarget: { padding: 4, margin: -4, borderRadius: radius.pill },
  calendarText: { flexShrink: 1, fontWeight: '700' },
  // When: between two 2dp key rules.
  timeBlock: {
    marginTop: 14,
    borderTopWidth: 2,
    borderBottomWidth: 2,
    paddingTop: 10,
    paddingBottom: 12,
  },
  // The switch goes under the day, still at the trailing edge, when the two don't fit on one line:
  // at 200% the day was cut to `Sun, Oct 11, …` beside it (#647).
  dayLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    rowGap: spacing.xs,
  },
  // The day in the heavy cut at the masthead figure's 20dp: at 14 it read small beside the 40dp
  // times (#588).
  day: { flexShrink: 1, fontSize: 20, letterSpacing: -0.5 },
  allDay: { fontSize: 14, fontWeight: '600' },
  allDayTarget: {
    minHeight: 24,
    justifyContent: 'center',
    paddingLeft: spacing.md,
    marginLeft: 'auto',
  },
  // Its own style, not `reader`'s with `flexBasis: 'auto'` over it: beside `flex: 1`, native
  // layout reads `auto` as unset and takes a basis of 0, which drew the day at no width on iOS
  // while the web drew it whole (#561).
  slim: {
    flexShrink: 1,
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: radius.sm,
  },
  times: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 6 },
  // The comp's 40dp figures, in riso blue.
  figure: { fontSize: 40, lineHeight: 44, fontWeight: '800', letterSpacing: -2 },
  // The comp's thin arrow in the third ink, drawn rather than set: the face's own is heavy.
  arrow: { paddingHorizontal: 10, paddingBottom: 8 },
  // A key: what a value is, in the comp's 10.5dp heavy tracked caps.
  key: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  reader: { flex: 1, minHeight: MIN_TARGET, justifyContent: 'center', borderRadius: radius.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', borderBottomWidth: 1 },
  // Find a time (#471): one full-width tile under When, its slots opening inside its rule.
  find: { borderBottomWidth: 1, paddingBottom: spacing.xs },
  reply: { borderBottomWidth: 1, paddingVertical: 10, gap: spacing.sm },
  findRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingRight: spacing.xs,
  },
  findText: { flex: 1, gap: 3 },
  tile: { width: '50%', minHeight: 58, paddingVertical: 10, borderBottomWidth: 1, gap: 3 },
  tileLeft: { paddingRight: 10, borderRightWidth: 1 },
  tileRight: { paddingLeft: 12 },
  tileKey: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tileValue: { fontWeight: '700', lineHeight: 19 },
  tileQuiet: { fontSize: 13, lineHeight: 16 },
  section: { paddingTop: 12 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  stamps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    minHeight: MIN_TARGET,
    alignItems: 'center',
  },
  // A rubber stamp: square cut, a 1.6dp key outline.
  stamp: { borderWidth: 1.6, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 4 },
  stampAdd: { borderStyle: 'dashed' },
  stampText: { fontSize: 12.5, fontWeight: '800' },
  // The whole width of the row is the target, and it clears the floor on its own.
  disclosure: { flex: 1, minHeight: MIN_TARGET, justifyContent: 'center' },
  planeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  // The title yields to the button rather than pushing it off: `Done` has to stay whole.
  planeTitle: { flexShrink: 1 },
  disclosureOpen: { fontWeight: '800' },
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
  swatch: { width: 14, height: 14, borderRadius: radius.pill },
  reading: { flexShrink: 1 },
  deleteSlot: { marginTop: 'auto', paddingTop: spacing.xl, marginBottom: spacing.md },
  note: { paddingTop: spacing.sm },
  // Delete's sentence, between the plane's head and what it asks.
  planeNote: { paddingBottom: spacing.sm },
  // The New task pop-up's Add, at the trailing end under its field, as a sheet's footer sets it.
  planeFoot: { flexDirection: 'row', justifyContent: 'flex-end', paddingTop: spacing.md },
});
