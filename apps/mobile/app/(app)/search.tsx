import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EventEditor, SearchView, inviteesIn, searchEvents, tagsIn } from '@kairos/ui';
import type { EventDraft, OccurrenceScope, SearchableEvent } from '@kairos/ui';
import { useAccounts } from '../../src/accounts';
import { canInvite, invitationFor } from '../../src/calendar-accounts';
import { clashesWith } from '../../src/conflicts';
import { useHomeTimeZone } from '../../src/home-time-zone';
import {
  NEW_EVENT_COLOUR,
  ownEvents,
  shownEvents,
  useCalendarStore,
  withOverlays,
} from '../../src/calendar-store';
import { useSettings } from '../../src/calendar-settings';
import { useReminders } from '../../src/reminder-scheduler';
import {
  applyPlan,
  nextOccurrence,
  occurrenceScopes,
  openEvent as openStored,
  planDelete,
  planSave,
} from '../../src/occurrences';
import { useEventTaskEditor } from '../../src/event-task-editor';

/**
 * Searching the calendar (FR-7) — the screen, over the shell's one store.
 *
 * The matching and the ordering are `searchEvents`, the surface is `SearchView`, and what is
 * left here is the wiring: hold the query, run it over the events the shell already has, and
 * open the editor on a result.
 *
 * **A result opens the editor, which is what a tap on a block does on the board.** One gesture
 * means one thing in both places, and it answers the question a search is usually asked —
 * "when is it, and what else does it say" — without the board having to page anywhere. Saving
 * goes through the same store the board reads, which is the whole reason that store is a
 * provider: the edit is on the board before the user gets back to it.
 *
 * **`now` is read once, when the screen mounts.** The ordering and the two group heads both
 * depend on it, and a clock that ticked underneath them would move a result from Upcoming to
 * Earlier while it was being read. A search session is short; the minute it opened in is the
 * right one for the whole of it.
 */
export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const store = useCalendarStore();
  const settings = useSettings();
  // Only for whether the editor offers an alarm (#49) — an event edited from a search result has
  // to offer exactly what the board's editor offers.
  const reminders = useReminders();
  const homeTimeZone = useHomeTimeZone();
  // The board's own offer (`app/index.tsx`), so both editors suggest the same tags.
  const knownTags = useMemo(() => tagsIn(store.events), [store.events]);
  // And the same addresses on the Invitees plane (#308).
  const knownInvitees = useMemo(() => inviteesIn(store.events), [store.events]);
  const accounts = useAccounts();
  // #236. Memoised because it is a prop on the editor: a fresh array per render would defeat the
  // sheet's own memo on every keystroke in the title.
  const writableCalendars = useMemo(
    () => store.calendars.filter((it) => it.writable),
    [store.calendars],
  );
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<EventDraft | null>(null);
  // See the board: which occurrence of a repeating event the draft was opened on (FR-5).
  const [occurrenceStart, setOccurrenceStart] = useState<number | null>(null);
  const opened = draft === null ? null : { draft, occurrenceStartMs: occurrenceStart };
  // #327: a calendar Kairos may only read opens its events as a record. Only one it knows to be
  // read-only: an event whose calendar has not replicated yet stays editable, as before.
  const readOnly = store.calendars.find((it) => it.id === draft?.calendarId)?.writable === false;
  // See the board: Your reply, on an invitation this account can answer (#583).
  const storedEvent = draft?.id == null ? undefined : store.find(draft.id);
  const invitation =
    storedEvent === undefined
      ? null
      : invitationFor(
          store.calendars.find((it) => it.id === storedEvent.calendarId),
          accounts.accounts,
          storedEvent,
        );
  // See the board: the draft as it opened, and the event's tasks beside it until Save (#467).
  const [openedDraft, setOpenedDraft] = useState<EventDraft | null>(null);
  const eventTasks = useEventTaskEditor();

  const scopes =
    opened === null
      ? undefined
      : draft === openedDraft
        ? {
            save: ['all' as const],
            remove: occurrenceScopes(opened, opened.draft, store.find, homeTimeZone).remove,
          }
        : occurrenceScopes(opened, opened.draft, store.find, homeTimeZone);
  const now = useMemo(() => Date.now(), []);
  // The board's list: less a hidden calendar's events (FR-13), which search and the clash strip
  // both read — an event the views do not draw is not one to name in either.
  // An overlay's events are found too, each naming its overlay (#470); a clash is only ever
  // with the person's own.
  const shown = useMemo(
    () => withOverlays(shownEvents(store.events, store.calendars), store.calendars),
    [store.events, store.calendars],
  );
  const own = useMemo(() => ownEvents(shown), [shown]);

  // A repeating event is one result, listed at its next occurrence (FR-5) — its first may be
  // years gone, and every occurrence as a row of its own would bury everything else.
  const results = useMemo(
    () =>
      searchEvents(
        // A hidden calendar's events are left out of search as they are out of the views (FR-13).
        shown.map((event) => nextOccurrence(event, now, homeTimeZone)),
        query,
        now,
      ),
    [shown, query, now, homeTimeZone],
  );

  // What the draft overlaps (FR-2, #165), against the calendar the board draws — so it follows
  // the times while they are being set rather than only at Save.
  const clashes = useMemo(
    () => (draft === null ? [] : clashesWith(draft, own, homeTimeZone)),
    [draft, own, homeTimeZone],
  );

  return (
    <>
      <SearchView
        query={query}
        onQueryChange={setQuery}
        results={results}
        now={now}
        timeZone={homeTimeZone}
        onSelect={openEvent}
        onDismiss={() => router.back()}
        topInset={insets.top}
      />

      <EventEditor
        draft={draft}
        onChange={setDraft}
        onSave={saveDraft}
        onDismiss={readOnly ? closeRecord : closeEditor}
        onDelete={draft?.id == null ? undefined : deleteDraft}
        saveScopes={scopes?.save}
        deleteScopes={scopes?.remove}
        timeZone={homeTimeZone}
        weekStartsOn={settings.weekStartsOn}
        workingStartHour={settings.workingHours.startHour}
        canAlarm={reminders.deliversAlarms}
        // The permission is the phone's, not the event's (#97): the controls are drawn whatever
        // it says, turning one on is what asks, and the editor states it only where the OS has
        // stopped asking on our behalf.
        notifying={reminders.permission}
        onAskedToBeTold={reminders.request}
        onOpenNotificationSettings={reminders.openNotificationSettings}
        // #260: the editor draws a writable calendar's colour itself. This is for the rest — a
        // mirrored one it is not offered, and a signed-out device's own calendar, which is Blue.
        calendarColour={
          store.calendars.find((it) => it.id === draft?.calendarId)?.colour ?? NEW_EVENT_COLOUR
        }
        // And its name, for the same calendars: a feed's event read `Default` without it.
        calendarName={store.calendars.find((it) => it.id === draft?.calendarId)?.name}
        readOnly={readOnly}
        // #236: only the writable ones. A mirrored calendar the provider lets us read would
        // refuse the event at its end, and offering it would take the choice and lose the write.
        calendars={writableCalendars}
        knownTags={knownTags}
        // #308: only where Google will send the invitation, and not on somebody else's meeting.
        canInvite={canInvite(
          store.calendars.find((it) => it.id === (draft?.calendarId ?? store.defaultCalendarId)),
          accounts.accounts,
          draft?.id == null ? undefined : store.find(draft.id)?.organiser,
        )}
        knownInvitees={knownInvitees}
        clashes={clashes}
        reply={invitation ?? undefined}
        onReply={(answer, proposal) => {
          if (draft?.id != null && invitation !== null) {
            store.reply(draft.id, invitation.email, answer, proposal);
          }
        }}
        tasks={eventTasks.tasks}
        onTasksChange={eventTasks.onTasksChange}
        keptTasks={eventTasks.keptTasks}
        bottomInset={insets.bottom}
        topInset={insets.top}
      />
    </>
  );

  // The row hands back what the view was given, so the location and notes are looked up on the
  // store rather than read off it — the same thing the board does when a block is tapped.
  function openEvent(event: SearchableEvent) {
    const opened = openStored(event, store.find);
    setOccurrenceStart(opened.occurrenceStartMs);
    setDraft(opened.draft);
    setOpenedDraft(opened.draft);
    eventTasks.open(opened);
  }

  function saveDraft(scope: OccurrenceScope = 'all') {
    if (opened === null) return;
    const series = opened.draft.id === null ? null : (store.find(opened.draft.id) ?? null);
    // Only the tasks changed (#467): the event is left exactly as stored. Saving it anyway would
    // write the opened occurrence over the whole series, its own changes included.
    if (draft === openedDraft && series !== null) {
      eventTasks.save(opened, scope, series, null);
      closeEditor();
      return;
    }
    const saved = applyPlan(store, planSave(opened, scope, store.find, homeTimeZone));
    eventTasks.save(opened, scope, series, saved);
    closeEditor();
  }

  function deleteDraft(scope: OccurrenceScope = 'all') {
    if (opened === null) return;
    // Before the delete, while the tasks can still be read from the event (ADR-022).
    eventTasks.release(opened, scope);
    applyPlan(store, planDelete(opened, scope, store.find));
    closeEditor();
  }

  /**
   * A record closing (#544): an event Kairos can only read has no Save, and its tasks are the one
   * thing on it to keep, so closing it writes them. Only the tasks: the event is never written.
   */
  function closeRecord() {
    if (opened !== null) eventTasks.save(opened, 'all', null, null);
    closeEditor();
  }

  function closeEditor() {
    setDraft(null);
    setOpenedDraft(null);
    setOccurrenceStart(null);
  }
}
