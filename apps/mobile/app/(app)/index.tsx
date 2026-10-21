import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  AppState,
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { instantToZoned, zonedToInstant } from '@kairos/core';
import {
  AgendaView,
  Button,
  DisplaySheet,
  EventEditor,
  DayTasksSheet,
  EventPicker,
  Masthead,
  MonthView,
  NewFab,
  OfferSheet,
  PosterHeader,
  RadarSheet,
  SwipePager,
  TimeGridView,
  UpButton,
  ViewPills,
  YearView,
  RADAR_OFFER,
  buildAgenda,
  buildMonthGrid,
  buildTimeGrid,
  buildYearGrid,
  draftAtSlot,
  inviteesIn,
  startOfWeekKey,
  tagsIn,
  travelWarning,
  useColour,
  useMinuteTick,
} from '@kairos/ui';
import type {
  AgendaDay,
  CalendarView,
  DoneTasks,
  EventDraft,
  GridTask,
  GridEvent,
  MonthDayCell,
  MonthDensity,
  OccurrenceScope,
  RadarFix,
  RadarItem,
  SearchableEvent,
  TimeGridColumn,
  WeekStart,
} from '@kairos/ui';
import { clashesWith } from '../../src/conflicts';
import { useHomeTimeZone } from '../../src/home-time-zone';
import { deviceTimeZone } from '../../src/device-time-zone';
import { useSettings } from '../../src/calendar-settings';
import {
  NEW_EVENT_COLOUR,
  overlayToggles,
  ownEvents,
  shownEvents,
  useCalendarStore,
  withOverlays,
} from '../../src/calendar-store';
import { useAccounts } from '../../src/accounts';
import { calendarAccount, canInvite, invitationFor } from '../../src/calendar-accounts';
import { useReminders } from '../../src/reminder-scheduler';
import { useEventTaskEditor } from '../../src/event-task-editor';
import { standaloneTasks, withTasks } from '../../src/event-tasks';
import { useTaskEditor } from '../../src/task-editor';
import { useTaskStore } from '../../src/task-store';
import { useTabTutorial } from '../../src/tutorials';
import {
  applyPlan,
  occurrenceScopes,
  occurrencesIn,
  openEvent as openStored,
  planDelete,
  planSave,
} from '../../src/occurrences';
import type { OpenedEvent } from '../../src/occurrences';
import { freeSlots, notFreeTime, whyNotFree } from '../../src/free-time';
import type { FreeTimeInput } from '../../src/free-time';
import { RADAR_DAYS, scanBoardAlerts } from '../../src/radar';
import { noticeRadar } from '../../src/radar-notices';
import { locks } from '../../src/entitlements';
import { useEntitlements } from '../../src/entitlements-store';
import { notifications } from '../../src/notifications';
import { draftFromSentence } from '../../src/new-event-link';
import { takeSharedPayloads } from '../../src/incoming-share';
import { readShare } from '../../src/shared-event';
import { widgetLinkTarget } from '../../src/widget-day';

/**
 * The calendar screen (P2, FR-4): the six views over the same fixture data, set as a standing
 * structure.
 *
 * The header is the board header — the range in tabular figures, the zone as a tracked label
 * beneath it, one heavy rule closing it off. A calendar that hides which zone it is drawing is a
 * calendar that lies, so the zone is never off screen. Paging moves by whole units of whatever
 * is showing — a day, three days, a week, a month, a year.
 *
 * **Every surface on the board is a target, and each hands off one level down.** A grid slot
 * opens the editor, an agenda row opens the editor, a month cell opens that day, and a year's
 * month opens that month — which is where a day becomes reachable again. Nothing here guesses:
 * where a touch is genuinely ambiguous the picker asks.
 */
export default function CalendarScreen() {
  const colour = useColour();
  const store = useCalendarStore();
  // Less a hidden calendar's events (FR-13). Every view draws these; the reminders do not filter.
  // An overlay's are marked as its (D-3, #470), and every view draws those as a track.
  const shown = useMemo(
    () => withOverlays(shownEvents(store.events, store.calendars), store.calendars),
    [store.events, store.calendars],
  );
  // The person's own: what a clash is checked against. An overlay is context, not commitment.
  const own = useMemo(() => ownEvents(shown), [shown]);
  // The board's row of overlays, shown and hidden alike, so a hidden one can be turned back on.
  const overlays = useMemo(() => overlayToggles(store.calendars), [store.calendars]);
  // Tasks due on the board's days (#467). Every view but the year draws them — a task does not book
  // time — and the view panel's Done tasks setting decides whether a done one is drawn at all.
  const taskStore = useTaskStore();
  const taskEditor = useTaskEditor();
  const [doneTasks, setDoneTasks] = useState<DoneTasks>('show');
  // The day whose tasks are open, from its count in the band (#631, #672).
  const [tasksDayKey, setTasksDayKey] = useState<string | null>(null);
  const tasks = useMemo(
    () => (doneTasks === 'hide' ? taskStore.tasks.filter((task) => !task.done) : taskStore.tasks),
    [taskStore.tasks, doneTasks],
  );
  // An event's tasks are drawn inside it (owner, 2026-10-03), so a day's own are the rest.
  const dayTasks = useMemo(() => standaloneTasks(tasks), [tasks]);
  // Offered on the editor's Tags plane, from every event rather than the shown ones: a hidden
  // calendar's tags are still the words this person files things under (FR-13).
  const knownTags = useMemo(() => tagsIn(store.events), [store.events]);
  // Offered on the Invitees plane (#308): everyone this person has invited to anything, so a
  // second invitation to the same colleague is a press.
  const knownInvitees = useMemo(() => inviteesIn(store.events), [store.events]);
  // #236. Memoised because it is a prop on the editor: a fresh array per render would defeat the
  // sheet's own memo on every keystroke in the title.
  //
  // #250: each one carries the account it came from, which the picker draws **only** where two
  // calendars share a name. That is why the accounts are read on the board at all — a replicated
  // calendar row carries `account_connection_id` and no address to go with it.
  const accounts = useAccounts();
  const writableCalendars = useMemo(
    () =>
      store.calendars
        .filter((it) => it.writable)
        .map((it) => ({ ...it, account: calendarAccount(it, accounts.accounts) })),
    [store.calendars, accounts.accounts],
  );
  // FR-15's three: which day a week starts on, whether the month carries week numbers, and when
  // the working day begins. The board reads them; the Settings screen writes them.
  const settings = useSettings();
  // Only for whether the editor offers an alarm at all (#49) — this screen schedules nothing
  // itself; `RemindersProvider` above it does that from the store.
  const reminders = useReminders();
  // The navigator header is off, so nothing else is supplying the top inset: without this the
  // board title sits under the Dynamic Island on iOS and the status bar on Android. A browser
  // capture cannot show it, which is exactly why it has to be reasoned about rather than seen.
  const insets = useSafeAreaInsets();
  // The Calendar's three slides (#609), once the board has its events to stand behind them.
  const tutorial = useTabTutorial('calendar', store.ready && taskStore.ready);
  const homeTimeZone = useHomeTimeZone();
  // The now rail steps with the wall clock rather than with whatever else happens to re-render.
  // So does today, or an app left open past midnight keeps yesterday (#666).
  const minute = useMinuteTick();
  const today = useMemo(() => instantToZoned(minute, homeTimeZone), [minute, homeTimeZone]);
  const todayKey = dayKey(today.year, today.month, today.day);

  // The board is what opens, not the month: the time grid with the current hour and the now rail
  // on screen is the answer to "what is happening", and it is the reason the rest exists.
  const [view, setView] = useState<CalendarView>('week');
  // The header's layers button opens what the board shows (#507): overlays, month density and
  // done tasks.
  const [showingDisplay, setShowingDisplay] = useState(false);
  const [density, setDensity] = useState<MonthDensity>('compact');
  // The free-time layer (D-4, #471): off until asked for, like the board's other layers.
  const [freeTimeShown, setFreeTimeShown] = useState(false);
  // #717: free time and the radar run on this device, so the plan is honoured here (ADR-034).
  // Locked, the board neither screens free time nor finds a time, and the radar is empty and
  // quiet; turning free time on (on Show) or opening the radar offers Personal instead.
  const { entitlements } = useEntitlements();
  const freeLocked = locks(entitlements, 'true_free_time');
  const radarLocked = locks(entitlements, 'conflict_radar');
  const freeTimeOn = freeTimeShown && !freeLocked;
  const [offeringRadar, setOfferingRadar] = useState(false);
  // The radar's list (D-5, #471), and whether the editor opens on its free slots (its Move).
  const [showingRadar, setShowingRadar] = useState(false);
  const [findOnOpen, setFindOnOpen] = useState(false);
  // And whether it opens with the Title focused (#720): Android's New event shortcut.
  const [focusTitle, setFocusTitle] = useState(false);
  // And whether it opens on the free times to propose (#583): the radar's Propose.
  const [proposeOnOpen, setProposeOnOpen] = useState(false);
  // The first day on screen for the day and week views, and any day of the shown month for the
  // month view. The week view snaps it to a week start when it is entered, not on every render:
  // re-deriving it each time would pin the week to one Monday and make paging a no-op.
  const [anchorKey, setAnchorKey] = useState(() => snapTo('week', todayKey, settings.weekStartsOn));
  // The editor is open exactly when there is a draft; the picker is open exactly when a touch
  // was ambiguous. Two nullable values rather than a mode enum, because they cannot both be
  // meaningful at once and each carries the data its own sheet needs.
  const [draft, setDraft] = useState<EventDraft | null>(null);
  // Which occurrence of a repeating event the open draft was tapped on (FR-5), so Save and Delete
  // can ask which occurrences they apply to (#116). `null` for anything that does not repeat.
  const [occurrenceStart, setOccurrenceStart] = useState<number | null>(null);
  const opened = draft === null ? null : { draft, occurrenceStartMs: occurrenceStart };
  // #327: a calendar Kairos may only read opens its events as a record. Only one it knows to be
  // read-only: an event whose calendar has not replicated yet stays editable, as before.
  const readOnly = store.calendars.find((it) => it.id === draft?.calendarId)?.writable === false;
  const storedEvent = draft?.id == null ? undefined : store.find(draft.id);
  const invitation =
    storedEvent === undefined
      ? null
      : invitationFor(
          store.calendars.find((it) => it.id === storedEvent.calendarId),
          accounts.accounts,
          storedEvent,
        );
  // The draft as it opened, so a Save that changed only the event's tasks (#467) does not ask
  // which occurrences it applies to: nothing about any of them changed.
  const [openedDraft, setOpenedDraft] = useState<EventDraft | null>(null);
  // The event's tasks, held beside its draft until Save (#467, ADR-022).
  const eventTasks = useEventTaskEditor();
  // What the draft overlaps (FR-2, #165), against the calendar the board draws — so it follows
  // the times while they are being set rather than only at Save.
  const clashes = useMemo(
    () => (draft === null ? [] : clashesWith(draft, own, homeTimeZone)),
    [draft, own, homeTimeZone],
  );
  const scopes =
    opened === null
      ? undefined
      : draft === openedDraft
        ? {
            save: ['all' as const],
            remove: occurrenceScopes(opened, opened.draft, store.find, homeTimeZone).remove,
          }
        : occurrenceScopes(opened, opened.draft, store.find, homeTimeZone);
  const [ambiguous, setAmbiguous] = useState<readonly GridEvent[]>([]);

  // What true free time is asked about (D-4, #471): the person's own events against this
  // device's settings. An overlay is somebody else's time and takes none of theirs.
  const freeInput: FreeTimeInput = useMemo(
    () => ({
      events: own,
      settings: settings.freeTime,
      workingHours: settings.workingHoursOn ? settings.workingHours : null,
      timeZone: homeTimeZone,
    }),
    [own, settings.freeTime, settings.workingHours, settings.workingHoursOn, homeTimeZone],
  );
  // The editor's "Find a time" and its sentence about the hour, for the draft on screen. Not on
  // a record, which cannot be moved.
  const slots = useMemo(
    () =>
      draft === null || readOnly || freeLocked
        ? undefined
        : freeSlots(draft, freeInput, Date.now()),
    [draft, readOnly, freeLocked, freeInput],
  );
  const notFreeReason = useMemo(
    () => (draft === null || !freeTimeOn ? null : whyNotFree(draft, freeInput)),
    [draft, freeTimeOn, freeInput],
  );
  // The radar (D-5, #471): rescanned when the events or the travel time change, and each quarter
  // of an hour, so a problem that has passed leaves the list.
  const scanQuarter = Math.floor(minute / QUARTER_MS) * QUARTER_MS;
  const scan = useMemo(
    () =>
      scanBoardAlerts({
        events: own,
        writable: (event) =>
          store.calendars.find((it) => it.id === event.calendarId)?.writable !== false,
        ownAddresses: accounts.accounts.flatMap((it) => (it.email ? [it.email] : [])),
        invitation: (event) =>
          invitationFor(
            store.calendars.find((it) => it.id === event.calendarId),
            accounts.accounts,
            event,
          ),
        travelMinutes: settings.freeTime.travelMinutes,
        timeZone: homeTimeZone,
        nowMs: scanQuarter,
      }),
    [
      own,
      store.calendars,
      accounts.accounts,
      settings.freeTime.travelMinutes,
      homeTimeZone,
      scanQuarter,
    ],
  );
  const radar = radarLocked ? NO_ALERTS : scan.items;
  // What is new since the last scan is told as a notification, and what has gone is taken back
  // (#548). The background task does the same while the app is closed, against the same list.
  // Not before the calendar has loaded: a scan of nothing would take every notification back,
  // and the next would tell them all again.
  useEffect(() => {
    if (!store.ready || radarLocked) return;
    void noticeRadar(
      scan,
      { timeZone: homeTimeZone },
      notifications,
      reminders.permission === 'granted',
    );
  }, [store.ready, radarLocked, scan, homeTimeZone, reminders.permission]);
  // A radar notification opens the radar, on this board.
  useEffect(() => notifications.onRadarOpened(() => setShowingRadar(true)), []);
  // A push saying a subscribed schedule changed (#581) opens the calendar it changed in.
  useEffect(() => notifications.onScheduleChanged(() => router.navigate('/')), []);
  // A tap on a home-screen widget (#718): an event opens that occurrence, on its day, and the
  // widget itself opens today. Once the calendar has loaded, and once per tap: the query is
  // cleared, so the same event tapped again opens again.
  const widgetLink = useLocalSearchParams<{ event?: string; at?: string; today?: string }>();
  useEffect(() => {
    if (!store.ready) return;
    const target = widgetLinkTarget(widgetLink);
    if (target === null && widgetLink.today === undefined) return;
    router.setParams({ event: undefined, at: undefined, today: undefined });
    if (target === null) {
      goToday();
      return;
    }
    const day = instantToZoned(target.startMs, homeTimeZone);
    setAnchorKey(snapTo(view, dayKey(day.year, day.month, day.day), settings.weekStartsOn));
    const occurrence = occurrencesIn(
      own,
      target.startMs - DAY_MS,
      target.startMs + DAY_MS,
      homeTimeZone,
    ).find((event) => event.id === target.eventId);
    if (occurrence !== undefined) open(occurrence);
  }, [store.ready, widgetLink.event, widgetLink.at, widgetLink.today]);
  // "Add an event in Kairos" (#720): Siri's sentence fills a new event, on its own day, for Save
  // to confirm; Android's shortcut brings no sentence, so the Title is focused to take one. Once
  // the calendar has loaded, and once per link, as the widget's.
  const newEventLink = useLocalSearchParams<{ new?: string; text?: string }>();
  useEffect(() => {
    if (!store.ready || newEventLink.new === undefined) return;
    router.setParams({ new: undefined, text: undefined });
    openNewEventFrom(newEventLink.text);
  }, [store.ready, newEventLink.new, newEventLink.text]);
  // Share-sheet capture (#721): what another app shared opens a new event the same way, its first
  // line read as the sentence and the rest in Notes. Looked for at launch and on every return to
  // the front, since a share brings Kairos forward without always remounting the board.
  const [shareLook, setShareLook] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setShareLook((look) => look + 1);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!store.ready) return;
    const share = readShare(takeSharedPayloads());
    if (share === null) return;
    openNewEventFrom(share.sentence === '' ? undefined : share.sentence, share.notes);
  }, [store.ready, shareLook]);
  // A trip there is no time for marks the block of the event it can't reach.
  const warnings = useMemo(
    () =>
      new Map(
        radar
          .filter((item) => item.kind === 'tight_travel')
          .map((item) => [item.events[1].id, travelWarning(item)] as const),
      ),
    [radar],
  );

  // A week is seven days on every screen. The earlier build dropped to three below 600dp to keep
  // columns wide, and the cost was that the one view whose job is "where does this week have
  // room" could not show a week — a person looking for Saturday had to page to find it. Narrow
  // columns are the honest trade: the day view is one tap away for anything that needs reading.
  //
  // Three days is now a view a person chooses rather than something a narrow screen does to them,
  // which is the same seven-day rule read from the other end.
  const dayCount = gridDayCount(view);

  const timeGrid = useMemo(
    () =>
      buildTimeGrid({
        start: anchorKey,
        dayCount,
        timeZone: homeTimeZone,
        events: expanded(anchorKey, dayCount),
        tasks: dayTasks,
      }),
    [anchorKey, dayCount, shown, tasks, dayTasks],
  );
  // Read from the grid each render, so a task ticked in the sheet shows ticked there.
  const tasksDay = timeGrid.columns.find((column) => column.key === tasksDayKey);

  const monthGrid = useMemo(() => {
    const [year, month] = civilParts(anchorKey);
    return buildMonthGrid({
      year,
      month,
      timeZone: homeTimeZone,
      // Six weeks of cells, and the lead week can start before the first.
      events: expanded(dayKey(year, month, 1), MONTH_CELLS, MONTH_CELLS - daysInMonth(year, month)),
      tasks: dayTasks,
      weekStartsOn: settings.weekStartsOn,
    });
  }, [anchorKey, shown, tasks, dayTasks, settings.weekStartsOn]);

  // The agenda lists the anchored month, so the pager, the Today button and the header reading
  // all keep the meaning they have for the month view beside it.
  const agendaDays = useMemo(() => {
    const [year, month] = civilParts(anchorKey);
    return buildAgenda({
      from: dayKey(year, month, 1),
      dayCount: daysInMonth(year, month),
      timeZone: homeTimeZone,
      events: expanded(dayKey(year, month, 1), daysInMonth(year, month)),
      tasks: dayTasks,
    });
  }, [anchorKey, shown, tasks, dayTasks]);

  // The month's selected day, as the agenda builds it, or empty when nothing is on it.
  const selectedDay: AgendaDay<SearchableEvent> = agendaDays.find(
    (day) => day.key === anchorKey,
  ) ?? {
    key: anchorKey,
    year: civilParts(anchorKey)[0],
    month: civilParts(anchorKey)[1],
    day: civilParts(anchorKey)[2],
    weekday: new Date(Date.UTC(...ymd(anchorKey))).getUTCDay(),
    events: [],
    tasks: [],
    overlays: [],
  };

  const yearGrid = useMemo(() => {
    const [year] = civilParts(anchorKey);
    return buildYearGrid({
      year,
      timeZone: homeTimeZone,
      // The person's own only (#470): the year reads how much of a day is spoken for, and an
      // overlay's lessons are not the person's commitments.
      events: ownEvents(expanded(dayKey(year, 1, 1), daysInYear(year))),
      weekStartsOn: settings.weekStartsOn,
    });
  }, [anchorKey, shown, settings.weekStartsOn]);

  /**
   * Changing the first day of the week has to move the week already on screen.
   *
   * The anchor is snapped when a view is entered rather than on every render — `snapTo` says why
   * — so a setting changed on the other tab reaches a mounted board through nothing else. Every
   * other run of this is a no-op: snapping a key that is already a week start returns it, and no
   * other view is snapped at all.
   */
  useEffect(() => {
    if (view !== 'week') return;
    setAnchorKey((current) => startOfWeekKey(current, settings.weekStartsOn));
  }, [view, settings.weekStartsOn]);

  /**
   * The store's events with every repeating one expanded over `dayCount` days from `fromKey`
   * (FR-5), for a builder to place. `leadDays` widens the window backwards for a grid that draws
   * days before its first. A day of slack either side covers every zone's offset from UTC; the
   * builders still decide exactly what falls on which day.
   */
  function expanded(fromKey: string, dayCount: number, leadDays = 0) {
    const [year, month, day] = civilParts(fromKey);
    const from = Date.UTC(year, month - 1, day) - (leadDays + 1) * DAY_MS;
    const to = Date.UTC(year, month - 1, day) + (dayCount + 1) * DAY_MS;
    return withTasks(occurrencesIn(shown, from, to, homeTimeZone), tasks);
  }

  // The screened layer, over the days on the grid: computed only while it is shown.
  const firstColumn = timeGrid.columns[0];
  const lastColumn = timeGrid.columns[timeGrid.columns.length - 1];
  const notFree = useMemo(
    () =>
      freeTimeOn && firstColumn !== undefined && lastColumn !== undefined
        ? notFreeTime(freeInput, firstColumn.startMs, lastColumn.endMs)
        : undefined,
    [freeTimeOn, freeInput, firstColumn?.startMs, lastColumn?.endMs],
  );

  const todayColumn = timeGrid.columns.find((column) => column.key === todayKey);
  const nowMinute = todayColumn ? (minute - todayColumn.startMs) / 60_000 : undefined;
  const showingToday = isShowingToday(view, timeGrid.columns, anchorKey, todayKey);

  /**
   * Midnight passing moves a board that was showing today on to the new day, when the new day is
   * not on it (the day view, or the week's last day). A board paged elsewhere stays, and so does
   * one that still holds the new today: the month, the year and the 3 days keep their place.
   */
  const lastTodayKey = useRef(todayKey);
  useEffect(() => {
    const was = lastTodayKey.current;
    lastTodayKey.current = todayKey;
    if (was === todayKey) return;
    if (
      isShowingToday(view, timeGrid.columns, anchorKey, was) &&
      !isShowingToday(view, timeGrid.columns, anchorKey, todayKey)
    ) {
      setAnchorKey(snapTo(view, todayKey, settings.weekStartsOn));
    }
  }, [todayKey]);
  // The day the poster numeral names: today when it is on the board, else the first day shown.
  const focus = todayColumn ??
    timeGrid.columns[0] ?? { key: anchorKey, day: civilParts(anchorKey)[2] };

  /**
   * The arrow keys page the board on the web target, where there is no swipe under a keyboard
   * (WCAG 2.1.1). Not while something is being typed into, where they move the caret.
   */
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const target = event.target as Partial<Element> | null;
      if (
        typeof target?.closest === 'function' &&
        target.closest('input, textarea, [contenteditable="true"], [role="dialog"]')
      )
        return;
      if (draft !== null || showingDisplay || showingRadar || tutorial.open) return;
      setAnchorKey(step(event.key === 'ArrowRight' ? 1 : -1));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  /**
   * Android's Back climbs the same ladder as the masthead's way up (#589), while the calendar is
   * the tab in front: Day to Week to Month to Year, and from the year it leaves as it always did.
   * An open sheet takes Back first, since its modal has the window.
   */
  const goUp = useRef<() => boolean>(() => false);
  goUp.current = () => {
    const next = UP[view];
    if (next === null) return false;
    changeView(next.view);
    return true;
  };
  useFocusEffect(
    useCallback(() => {
      // The web has no hardware Back, and `react-native-web` says so as an error on every focus.
      if (Platform.OS === 'web') return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => goUp.current());
      return () => subscription.remove();
    }, []),
  );

  // A window too short for the masthead and a board under it (#733): a browser at 400% is 320×256,
  // and there the board was left 0px. In one, the masthead and the pills scroll away over the
  // board, which keeps the whole window's height for itself.
  const short = useWindowDimensions().height < SHORT_WINDOW;
  const [roomHeight, setRoomHeight] = useState(0);
  const Room = short ? ScrollView : View;

  // Nothing is drawn until the device's copy of the calendar is in. This is the gate the store
  // documents, not a loading state: an empty board followed by events appearing would be a
  // designed moment and this is not one — it is the bench, for the frame it takes to read.
  if (!store.ready || !taskStore.ready) {
    return <View style={[styles.screen, { backgroundColor: colour.background }]} />;
  }

  // Search and the layers sheet, on every view's masthead (owner, 2026-10-05): the Week comp
  // draws them, and the month, the agenda and the year carry them beside their arrows.
  const tools = (
    <>
      <Button label="Search" icon="search" variant="quiet" onPress={() => router.push('/search')} />
      <Button label="Show" icon="layers" variant="quiet" onPress={() => setShowingDisplay(true)} />
      <Button
        label={
          radar.length === 0
            ? 'Radar'
            : `Radar, ${radar.length} ${radar.length === 1 ? 'problem' : 'problems'} ahead`
        }
        icon="radar"
        count={radar.length}
        variant="quiet"
        onPress={() => (radarLocked ? setOfferingRadar(true) : setShowingRadar(true))}
      />
    </>
  );

  // The pager's arrows, on every view and every pointer (owner, 2026-10-10, #589): a phone pages
  // by swiping and by these, a computer by these and the arrow keys.
  const arrows = (
    <>
      <Button
        label={pagerLabel(view, -1)}
        icon="previous"
        variant="quiet"
        onPress={() => setAnchorKey(step(-1))}
      />
      <Button
        label={pagerLabel(view, 1)}
        icon="next"
        variant="quiet"
        onPress={() => setAnchorKey(step(1))}
      />
    </>
  );

  // The way up a level, keeping the date in view (#589): drawn as a page's Back is, and named for
  // where it goes. The year has none.
  const up = UP[view];
  const upControl =
    up === null ? undefined : <UpButton name={up.name} onPress={() => changeView(up.view)} />;

  return (
    <View style={[styles.screen, { backgroundColor: colour.background }]}>
      <Room
        testID="board-room"
        // Where the New button floats, a stop that Tab lands on is scrolled clear of it (WCAG
        // 2.4.11): at 400% it sat over most of the Agenda pill.
        style={[styles.screen, short && Platform.OS === 'web' ? (FAB_CLEARANCE as object) : null]}
        onLayout={(event) => setRoomHeight(event.nativeEvent.layout.height)}
      >
        <View style={{ paddingTop: insets.top }}>
          {/* The masthead (#507). The day views print the date as a poster numeral, which is also
            the way back to today; the month, the agenda and the year print their name with the
            pager's arrows. Under it, every view one press away in a row of pills. */}
          {isTimeGrid(view) ? (
            <PosterHeader
              numeral={String(focus.day).padStart(2, '0')}
              title={format(focus.key, { weekday: 'long' })}
              shortTitle={format(focus.key, { weekday: 'short' })}
              meta={posterMeta(focus.key, homeTimeZone, todayKey)}
              accessibilityLabel={
                format(focus.key, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  ...yearIfOther(focus.key, todayKey),
                }) + (focus.key === todayKey ? ', today' : '')
              }
              onToday={showingToday ? undefined : goToday}
              onStep={(direction) => setAnchorKey(step(direction))}
              unit={PAGER_UNITS[view]}
              up={upControl}
              actions={
                <>
                  {tools}
                  {arrows}
                </>
              }
            />
          ) : (
            <Masthead
              title={view === 'year' ? anchorKey.slice(0, 4) : format(anchorKey, { month: 'long' })}
              kicker={view === 'year' ? undefined : anchorKey.slice(0, 4)}
              onToday={showingToday ? undefined : goToday}
              actionsAbove
              up={upControl}
              accessibilityLabel={
                view === 'year' ? undefined : format(anchorKey, { month: 'long', year: 'numeric' })
              }
              actions={
                <>
                  {tools}
                  {arrows}
                </>
              }
            />
          )}
          <View style={styles.pills}>
            <ViewPills value={view} onChange={changeView} />
          </View>
        </View>

        <View style={short ? { height: roomHeight } : styles.screen}>
          <SwipePager onStep={(direction) => setAnchorKey(step(direction))}>
            {view === 'month' && density === 'full' ? (
              <MonthView
                grid={monthGrid}
                todayKey={todayKey}
                density="full"
                showWeekNumbers={settings.weekNumbers}
                onSelectDay={openDay}
              />
            ) : view === 'month' ? (
              // The Month comp: the grid, and under it the list of the day it has selected.
              <ScrollView contentContainerStyle={styles.monthScroll}>
                <MonthView
                  grid={monthGrid}
                  todayKey={todayKey}
                  selectedKey={anchorKey}
                  showWeekNumbers={settings.weekNumbers}
                  onSelectDay={selectDay}
                />
                <AgendaView
                  days={[selectedDay]}
                  todayKey={todayKey}
                  timeZone={homeTimeZone}
                  onSelect={openEvent}
                  onSelectTask={openTask}
                  onToggleTask={(task) => taskStore.setDone(task.id, !task.done)}
                  onSelectDay={(key) => {
                    setAnchorKey(key);
                    setView('day');
                  }}
                  calendarOf={calendarOf}
                  emptyDay="Nothing on this day."
                  embedded
                />
              </ScrollView>
            ) : view === 'agenda' ? (
              <AgendaView
                // A month of its own each time, so paging opens the next at its top (#654).
                key={anchorKey.slice(0, 7)}
                days={agendaDays}
                todayKey={todayKey}
                openOn={anchorKey.slice(0, 7) === todayKey.slice(0, 7) ? todayKey : undefined}
                timeZone={homeTimeZone}
                onSelect={openEvent}
                onSelectTask={openTask}
                onToggleTask={(task) => taskStore.setDone(task.id, !task.done)}
                onSelectDay={(key) => {
                  setAnchorKey(key);
                  setView('day');
                }}
                calendarOf={calendarOf}
              />
            ) : view === 'year' ? (
              <YearView grid={yearGrid} todayKey={todayKey} onSelectMonth={openMonth} />
            ) : (
              <TimeGridView
                grid={timeGrid}
                todayKey={todayKey}
                nowMinute={nowMinute}
                workingStartMinute={settings.workingHours.startHour * 60}
                onSelectDay={openColumnDay}
                onSelectSlot={openSlot}
                onSelectEvents={openEvents}
                onSelectTask={openTask}
                onSelectDayTasks={(column) => setTasksDayKey(column.key)}
                notFree={notFree}
                warnings={warnings}
              />
            )}
          </SwipePager>
        </View>
      </Room>

      {/* The board's one primary action, over the grid's trailing corner, as the Week comp
          prints it. The example is a sentence the editor reads (FR-12). */}
      {isTimeGrid(view) || view === 'agenda' ? <NewFab onPress={openNewEvent} /> : null}

      <EventEditor
        draft={draft}
        onChange={setDraft}
        onSave={saveDraft}
        onDismiss={readOnly ? closeRecord : closeEditor}
        onDelete={draft?.id === null || draft === null ? undefined : deleteDraft}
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
        // #248: which of them a save would fall back to, so a new event's row names it instead of
        // reading `Default` while the event goes somewhere the screen never said.
        defaultCalendarId={store.defaultCalendarId}
        knownTags={knownTags}
        // #308: only where Google will send the invitation, and not on somebody else's meeting.
        canInvite={canInvite(
          store.calendars.find((it) => it.id === (draft?.calendarId ?? store.defaultCalendarId)),
          accounts.accounts,
          draft?.id == null ? undefined : store.find(draft.id)?.organiser,
        )}
        knownInvitees={knownInvitees}
        clashes={clashes}
        freeSlots={slots}
        findOnOpen={findOnOpen}
        focusTitle={focusTitle}
        // #583: Your reply, on somebody else's meeting this account can answer. A reply goes at
        // once, to the whole series for now.
        reply={invitation ?? undefined}
        onReply={(answer, proposal) => {
          if (draft?.id != null && invitation !== null) {
            store.reply(draft.id, invitation.email, answer, proposal);
          }
        }}
        proposeOnOpen={proposeOnOpen}
        notFree={notFreeReason}
        tasks={eventTasks.tasks}
        onTasksChange={eventTasks.onTasksChange}
        keptTasks={eventTasks.keptTasks}
        bottomInset={insets.bottom}
        topInset={insets.top}
      />

      {tutorial.sheet}

      <DisplaySheet
        visible={showingDisplay}
        overlays={overlays}
        onToggleOverlay={(id, next) => store.updateCalendar(id, { visible: next })}
        freeTime={freeTimeOn}
        onFreeTimeChange={setFreeTimeShown}
        freeTimeLocked={freeLocked}
        onSeePlans={() => {
          setShowingDisplay(false);
          router.push('/settings/plans');
        }}
        density={density}
        onDensityChange={(next) => {
          setDensity(next);
          setShowingDisplay(false);
        }}
        doneTasks={doneTasks}
        onDoneTasksChange={(next) => {
          setDoneTasks(next);
          setShowingDisplay(false);
        }}
        onDismiss={() => setShowingDisplay(false)}
        bottomInset={insets.bottom}
      />

      <OfferSheet
        visible={offeringRadar}
        offer={RADAR_OFFER}
        onSeePlans={() => {
          setOfferingRadar(false);
          router.push('/settings/plans');
        }}
        onDismiss={() => setOfferingRadar(false)}
        bottomInset={insets.bottom}
        topInset={insets.top}
      />

      <RadarSheet
        visible={showingRadar}
        items={radar}
        days={RADAR_DAYS}
        onFix={fixAlert}
        onDismiss={() => setShowingRadar(false)}
        timeZone={homeTimeZone}
        bottomInset={insets.bottom}
      />

      <EventPicker
        events={ambiguous}
        onSelect={(event) => {
          setAmbiguous([]);
          openEvents([event]);
        }}
        onDismiss={() => setAmbiguous([])}
        timeZone={homeTimeZone}
        bottomInset={insets.bottom}
      />

      {tasksDay === undefined ? null : (
        <DayTasksSheet
          dayMs={tasksDay.startMs}
          tasks={tasksDay.tasks}
          timeZone={homeTimeZone}
          onToggle={(task) => taskStore.setDone(task.id, !task.done)}
          onSelect={(task) => {
            setTasksDayKey(null);
            openTask(task);
          }}
          onNew={() => {
            setTasksDayKey(null);
            taskEditor.openOn(tasksDay.startMs);
          }}
          onDismiss={() => setTasksDayKey(null)}
          bottomInset={insets.bottom}
          topInset={insets.top}
        />
      )}

      {taskEditor.sheet}
    </View>
  );

  /**
   * One of the radar's fixes (#471): the editor, on the occurrence it names. `Move` opens on its
   * free slots; `Shorten` opens with the end already moved. Either way Save decides, and a
   * repeating event asks which occurrences, as any edit does.
   */
  function fixAlert(item: RadarItem, fix: RadarFix) {
    const summary = item.events.find((event) => event.id === fix.eventId);
    if (summary === undefined) return;
    const occurrence = occurrencesIn(
      own,
      summary.startMs - DAY_MS,
      summary.endMs + DAY_MS,
      homeTimeZone,
    ).find((event) => event.id === fix.eventId);
    if (occurrence === undefined) return;
    const opened = openStored(occurrence, store.find);
    // Declining needs no sheet: it is the whole answer (#583).
    if (fix.kind === 'decline') {
      if (opened.draft.id != null && fix.email !== undefined) {
        store.reply(opened.draft.id, fix.email, 'declined');
      }
      return;
    }
    setShowingRadar(false);
    setFindOnOpen(fix.kind === 'move');
    setProposeOnOpen(fix.kind === 'propose');
    edit(opened);
    if (fix.kind === 'shorten' && fix.endMs !== undefined) {
      setDraft({ ...opened.draft, endMs: fix.endMs });
    }
  }

  /** A task chip in the band or a task row in the agenda: open the task sheet on it (#467). */
  function openTask(task: GridTask) {
    const stored = taskStore.tasks.find((it) => it.id === task.id);
    if (stored !== undefined) taskEditor.open(stored);
  }

  /**
   * A date in the month view: open that day.
   *
   * The day rather than the week around it. The gesture is "what is in this day", and the week
   * view would answer a different question — it snaps the anchor to the week start and draws the
   * tapped date as one of seven narrow columns, which is not what a person who tapped a date
   * asked to see.
   */
  function openDay(day: MonthDayCell) {
    setAnchorKey(day.key);
    setView('day');
  }

  /**
   * A date in the compact month (#507): the first press selects it and lists it under the grid,
   * as the Month comp does; a press on the day already selected opens it. A date outside the
   * month selects it in its own month.
   */
  function selectDay(day: MonthDayCell) {
    if (day.key === anchorKey) openDay(day);
    else setAnchorKey(day.key);
  }

  /** An event's calendar, by name, for the lists' detail line. A device's own has no calendars. */
  function calendarOf(event: SearchableEvent): string | undefined {
    const id = (event as { calendarId?: string }).calendarId;
    return id === undefined ? undefined : store.calendars.find((it) => it.id === id)?.name;
  }

  /**
   * A column header in the week or 3-day view: open that day, the same way the month does.
   *
   * The month view has always taught that pressing a date opens it, and until the device pass of
   * 2026-09-09 a week taught the opposite one screen later. One gesture, one meaning — and it is
   * `openDay`'s rule that carries, because "what is in this day" is the same question whichever
   * view it is asked from.
   */
  function openColumnDay(column: TimeGridColumn) {
    setAnchorKey(column.key);
    setView('day');
  }

  /** A view was chosen from the pills. The anchor is snapped first, so the view opens whole. */
  function changeView(next: CalendarView) {
    // Into any view but the week or the year from a board showing today, it opens on today (the
    // month's selected day; owner, 2026-10-09, for the day and 3 days); otherwise on the day the
    // board was on.
    const from = next !== 'week' && next !== 'year' && showingToday ? todayKey : anchorKey;
    setAnchorKey(snapTo(next, from, settings.weekStartsOn));
    setView(next);
  }

  /** Back to today, from the poster numeral: the view stays, the anchor moves. */
  function goToday() {
    setAnchorKey(snapTo(view, todayKey, settings.weekStartsOn));
  }

  /**
   * A month in the year view: open that month, from its first.
   *
   * The year has no day targets — a 20dp cell is less than half the touch floor — so the month
   * is where a date becomes reachable, and the month view's own cells take it from there.
   */
  function openMonth(month: number) {
    const [year] = civilParts(anchorKey);
    setAnchorKey(dayKey(year, month, 1));
    setView('month');
  }

  /**
   * A row in the agenda: open the editor, which is what a tap on a block does on the board and
   * what a tap on a search result does. One gesture means one thing everywhere.
   */
  function openEvent(event: SearchableEvent) {
    open(event);
  }

  /** Any tap on an existing event. A repeating one opens on the occurrence that was tapped. */
  function open(event: GridEvent) {
    edit(openStored(event, store.find));
  }

  /** Open the editor on a draft, with the occurrence it was opened on and that one's tasks. */
  function edit(opened: OpenedEvent) {
    setOccurrenceStart(opened.occurrenceStartMs);
    setDraft(opened.draft);
    setOpenedDraft(opened.draft);
    eventTasks.open(opened);
  }

  /**
   * A touch on open grid: a new event in the quarter-hour under the finger.
   *
   * It opens carrying the default alerts (FR-15), which is the only place those can be applied:
   * a default belongs to an event at the moment it is created, and reading it later would let a
   * setting change reach backwards into events already saved.
   */
  function openSlot(column: TimeGridColumn, startMinute: number) {
    edit({
      draft: draftAtSlot(
        column.startMs,
        startMinute,
        NEW_EVENT_COLOUR,
        settings.defaultAlerts.timed,
      ),
      occurrenceStartMs: null,
    });
  }

  /**
   * A touch that found events. One opens it; more than one asks, because consecutive
   * quarter-hour blocks have overlapping touch targets and guessing between them would open the
   * wrong event without ever saying so.
   */
  function openEvents(events: readonly GridEvent[]) {
    const first = events[0];
    if (first === undefined) return;
    if (events.length > 1) {
      setAmbiguous(events);
      return;
    }
    open(first);
  }

  /**
   * The New button has no time under the finger, so it starts the working day it can see.
   *
   * Which working day that is is now the user's (FR-15) rather than a constant: a person whose
   * day starts at 07:00 was given an event three hours after they got in, every time.
   */
  function openNewEvent() {
    const column = timeGrid.columns.find((it) => it.key === todayKey) ?? timeGrid.columns[0];
    if (column === undefined) return;
    edit({
      draft: draftAtSlot(
        column.startMs,
        settings.workingHours.startHour * 60,
        NEW_EVENT_COLOUR,
        settings.defaultAlerts.timed,
      ),
      occurrenceStartMs: null,
    });
  }

  /**
   * A new event from a link (#720) or a share (#721): today's working-day start, unless the
   * sentence says when.
   */
  function openNewEventFrom(text: string | undefined, notes = '') {
    const midnight = zonedToInstant({ ...today, hour: 0, minute: 0, second: 0 }, homeTimeZone);
    const blank = draftAtSlot(
      midnight,
      settings.workingHours.startHour * 60,
      NEW_EVENT_COLOUR,
      settings.defaultAlerts.timed,
    );
    const noted = { ...blank, notes };
    const draft =
      text === undefined
        ? noted
        : draftFromSentence(noted, text, {
            now: Date.now(),
            timeZone: homeTimeZone,
            weekStartsOn: settings.weekStartsOn,
          });
    const day = instantToZoned(draft.startMs, homeTimeZone);
    setAnchorKey(snapTo(view, dayKey(day.year, day.month, day.day), settings.weekStartsOn));
    setFocusTitle(text === undefined);
    edit({ draft, occurrenceStartMs: null });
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
    setFindOnOpen(false);
    setFocusTitle(false);
    setProposeOnOpen(false);
    setDraft(null);
    setOpenedDraft(null);
    setOccurrenceStart(null);
  }

  /** Page by whole units of whatever is on screen: some days, a month, a year. */
  function step(direction: -1 | 1): string {
    if (view === 'year') return addMonths(anchorKey, direction * 12);
    if (view === 'month' || view === 'agenda') return addMonths(anchorKey, direction);
    return addDays(anchorKey, direction * dayCount);
  }
}

/**
 * The way up from each view (owner, 2026-10-10, #589), as the first design's ladder had it: a day
 * and 3 days to their week, the week to its month, the month and the agenda to the year. The year
 * is the top. Named as the view pills name them.
 */
const UP: Record<CalendarView, { view: CalendarView; name: string } | null> = {
  day: { view: 'week', name: 'Week' },
  'three-day': { view: 'week', name: 'Week' },
  week: { view: 'month', name: 'Month' },
  month: { view: 'year', name: 'Year' },
  agenda: { view: 'year', name: 'Year' },
  year: null,
};

/**
 * What the two arrows are called.
 *
 * They are drawn rather than written, so this is the only name they have — and a name that says
 * only "next" leaves a reader to work out next *what*, on the one control whose answer changes
 * with the view beside it. It names the unit `step` actually moves by, which is also the sentence
 * that keeps the two honest: if the pager ever pages by something else, this reads wrong.
 */
function pagerLabel(view: CalendarView, direction: -1 | 1): string {
  const unit = PAGER_UNITS[view];
  return `${direction === 1 ? 'Next' : 'Previous'} ${unit}`;
}

/** What `step` moves by, said in the words the pager's accessible name uses. */
const PAGER_UNITS: Record<CalendarView, string> = {
  day: 'day',
  'three-day': '3 days',
  week: 'week',
  month: 'month',
  agenda: 'month',
  year: 'year',
};

/** How many local days a time-grid view shows. The other three views are not measured in days. */
function gridDayCount(view: CalendarView): number {
  if (view === 'day') return 1;
  if (view === 'three-day') return DAYS_IN_THREE_DAY;
  return DAYS_IN_WEEK;
}

/**
 * Entering the week view lands on a week start; every other view takes the day as given.
 *
 * Three days deliberately does *not* snap. A week has a first day and a person looking at one
 * expects to see it; three days is a window the user is moving over the calendar, and pinning it
 * to a grid of thirds would make "the next three days" impossible to ask for.
 */
function snapTo(view: CalendarView, key: string, weekStartsOn: WeekStart): string {
  return view === 'week' ? startOfWeekKey(key, weekStartsOn) : key;
}

/** The week view shows a whole week, at every width. */
const DAYS_IN_WEEK = 7;

/** The 3-day view is a real view now, not what a narrow screen does to the week. */
const DAYS_IN_THREE_DAY = 3;

/** The month grid is always six weeks of cells (`buildMonthGrid`). */
const MONTH_CELLS = 42;

const DAY_MS = 86_400_000;

/** The radar's list while it is locked (#717): one empty list, so nothing downstream reruns. */
const NO_ALERTS: ReturnType<typeof scanBoardAlerts>['items'] = [];

/** The radar rescans on the quarter-hour, not on every minute of the now line. */
const QUARTER_MS = 15 * 60_000;

/** A civil date's year, zero-based month and day, for `Date.UTC`. */
function ymd(key: string): [number, number, number] {
  const [year, month, day] = civilParts(key);
  return [year, month - 1, day];
}

function civilParts(key: string): [number, number, number] {
  return key.split('-').map(Number) as [number, number, number];
}

function dayKey(year: number, month: number, day: number): string {
  return (
    String(year).padStart(4, '0') +
    '-' +
    String(month).padStart(2, '0') +
    '-' +
    String(day).padStart(2, '0')
  );
}

/** How many days a civil month has. No zone is involved. */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function daysInYear(year: number): number {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS;
}

/** Civil-date arithmetic: no zone is involved, so UTC is just a convenient calendar. */
function addDays(key: string, days: number): string {
  const [year, month, day] = civilParts(key);
  const moved = new Date(Date.UTC(year, month - 1, day) + days * 86_400_000);
  return dayKey(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/** Clamped to the target month's length, so 31 January plus a month is 28 February. */
function addMonths(key: string, months: number): string {
  const [year, month, day] = civilParts(key);
  const zeroBased = month - 1 + months;
  const targetYear = year + Math.floor(zeroBased / 12);
  const targetMonth = ((zeroBased % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return dayKey(targetYear, targetMonth + 1, Math.min(day, lastDay));
}

function isShowingToday(
  view: CalendarView,
  columns: readonly { key: string }[],
  anchorKey: string,
  todayKey: string,
): boolean {
  if (view === 'year') return anchorKey.slice(0, 4) === todayKey.slice(0, 4);
  if (view === 'month' || view === 'agenda') return anchorKey.slice(0, 7) === todayKey.slice(0, 7);
  return columns.some((column) => column.key === todayKey);
}

/** Civil fields formatted in UTC, so the label cannot drift by a day. */
function format(key: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(utcDate(key));
}

/** A civil date as an instant, for the formatters that take one. No zone is involved. */
function utcDate(key: string): Date {
  const [year, month, day] = civilParts(key);
  return new Date(Date.UTC(year, month - 1, day));
}

/** The day, three-day and week views: the time grid, under the poster numeral. */
function isTimeGrid(view: CalendarView): boolean {
  return view === 'day' || view === 'three-day' || view === 'week';
}

/**
 * The line under the poster's weekday: the month and the ISO week, the comp's
 * `October · week 41`. The zone joins it only when the board is not drawing the phone's own: a
 * calendar that hides which zone it is drawing would lie, and one that always says the obvious
 * spends the line on nothing. The year joins the month by the same rule (#587): a board paged
 * into another year looked exactly like this one, and New made its event there.
 */
function posterMeta(key: string, homeTimeZone: string, todayKey: string): string {
  const parts = [
    format(key, { month: 'long', ...yearIfOther(key, todayKey) }),
    `week ${isoWeek(key)}`,
  ];
  if (homeTimeZone !== deviceTimeZone()) parts.push(homeTimeZone);
  return parts.join(' · ');
}

/** The year, for a formatter, only when the day is not in this one. */
function yearIfOther(key: string, todayKey: string): Intl.DateTimeFormatOptions {
  return key.slice(0, 4) === todayKey.slice(0, 4) ? {} : { year: 'numeric' };
}

/** ISO 8601 week number of a civil date: weeks start on Monday, week 1 holds the first Thursday. */
function isoWeek(key: string): number {
  const [year, month, day] = civilParts(key);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / DAY_MS + 1) / 7);
}

/**
 * The window height under which the masthead scrolls away (#733): the masthead and the pills
 * (about 190dp), a board with its heads and three hours (about 200) and the tab bar. Every phone
 * held upright is taller; the web at 200% or 400%, or a phone on its side there, is not.
 */
const SHORT_WINDOW = 480;
/** The New button's 52dp and the 12 it stands up from the edge, kept clear of a focused stop. */
const FAB_CLEARANCE = { scrollPaddingBottom: 64 };

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The pills' targets are taller than their drawing; this sets the drawn row where the comp has
  // it, 14dp under the masthead and 10dp over the day names.
  pills: { paddingTop: 7, paddingBottom: 3 },
  // Room under the day list for the tab bar's edge; the month itself sets its own top.
  monthScroll: { paddingBottom: 24 },
});
