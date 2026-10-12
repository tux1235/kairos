/**
 * Where a phone's events live: the device's SQLite, through PowerSync (ADR-002, FR-3, NFR-2).
 *
 * **Two stores, and which one answers depends on whether this device has had an account.** A
 * device that never signed in — including a build with no Supabase project configured at all —
 * has nothing to sync with and nothing to scope a row to, so the calendar is
 * `local-calendar-events.ts`'s AsyncStorage one, exactly as it was before this file existed
 * (FR-1's anonymous local-only mode). Signed in, every read and write goes to SQLite and PowerSync
 * replicates it in the background — and after signing out the board keeps reading that SQLite,
 * unchanged, until the next sign-in replaces it (#106).
 *
 * **Nothing is stranded when somebody crosses that line.** The first render after a sign-in
 * hands the local calendar's events over to the synced one and then empties it, so the events
 * somebody typed before making an account follow them into it. That is the one-time migration
 * [#69](https://github.com/tux1235/kairos/issues/69)'s first acceptance criterion asks to be
 * decided explicitly rather than silently — and it is a copy, never a discard.
 *
 * The web sibling is `calendar-events.web.ts`, which has no sync at all and says why.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { SyncStreamConnectionMethod } from '@powersync/react-native';
import { normaliseTags, toEvent } from '@kairos/ui';
import type { EventDraft } from '@kairos/ui';
import { deletableCalendars } from './calendar-store';
import type { Calendar, CalendarStore, OccurrenceOverride, StoredEvent } from './calendar-store';
import { useLocalCalendarEvents } from './local-calendar-events';
import { sameInvitees } from './occurrences';
import { readEvents, writeEvents } from './event-storage';
import { useAuth } from './auth/session';
import { useHomeTimeZone } from './home-time-zone';
import { useNotices } from './notices';
import { powerSync } from './sync/system';
import { createConnector, syncEndpoint } from './sync/connector';
import { watchRefusals } from './sync/refusal';
import { acknowledgeWins, unseenWins } from './provider-wins';
import {
  clearSyncedEvents,
  createSyncedCalendar,
  deleteSyncedCalendar,
  defaultCalendarId,
  moveLocalReminders,
  readCalendars,
  readSyncedEvents,
  removeSyncedEvent,
  replySyncedInvitation,
  saveSyncedEvent,
  updateSyncedCalendar,
} from './sync/event-store';

/** One array rather than a fresh `[]` per render, so a `useMemo` over it is not defeated. */
const EMPTY: StoredEvent[] = [];
const NO_CALENDARS: Calendar[] = [];

/**
 * The tables a change to which means the board is out of date — local writes and replication
 * alike. `sync_conflict` changes nothing the board draws, but it is read on the same pass: it
 * only ever arrives by replication, and the sentence it produces is about events that are on
 * this list anyway (#210).
 */
const WATCHED = ['event', 'calendar', 'event_exception', 'sync_conflict'];

export function useCalendarEvents(): CalendarStore {
  const local = useLocalCalendarEvents();
  const { status, userId, client } = useAuth();
  const tz = useHomeTimeZone();
  const { report, clear, reportWins } = useNotices();
  // A session always carries a user id, so the second clause is an invariant rather than a case
  // worth handling — it is here because it makes `userId` non-null below without an assertion.
  const syncing = status === 'signed-in' && userId !== null;

  const [events, setEvents] = useState<StoredEvent[] | null>(null);
  const [calendars, setCalendars] = useState<Calendar[]>(NO_CALENDARS);
  const [calendarId, setCalendarId] = useState<string | null>(null);
  /** Whether this session has already moved the local calendar across. Once per sign-in. */
  const handedOver = useRef(false);

  /**
   * Signed out: whether this device still holds an account's calendar (#106). `null` until read.
   *
   * **Signing out leaves the board exactly as it is** — the owner's call, and what Settings says.
   * So a device that has been signed in keeps reading SQLite after signing out, and a later
   * sign-in by the same person picks it back up; somebody else's clears it first (#111). A device
   * that has never held an account has no calendar row, and stays on the local store.
   *
   * Only asked where syncing is possible at all: a build with no project or no PowerSync instance
   * has never written SQLite, and opening the database there would be work for no answer.
   */
  const canSync = client !== null && syncEndpoint() !== undefined;
  const [heldAccount, setHeldAccount] = useState<boolean | null>(null);
  useEffect(() => {
    if (syncing || !canSync) return;
    let cancelled = false;
    defaultCalendarId(powerSync()).then(
      (id) => !cancelled && setHeldAccount(id !== null),
      () => !cancelled && setHeldAccount(false),
    );
    return () => {
      cancelled = true;
    };
  }, [syncing, canSync]);
  const synced = syncing || (canSync && heldAccount === true);
  const deciding = !syncing && canSync && heldAccount === null;

  /**
   * Replicate, for as long as somebody is signed in (NFR-2).
   *
   * **This is the line between a local database and a synced one.** Everything else in this file
   * works with the connection closed — that is the whole design — and what `connect` adds is the
   * background half: PowerSync pulls this account's rows down through the streams in
   * `infra/powersync/sync-streams.yaml` and drains the CRUD queue up through `connector.ts`,
   * neither of which any screen waits on. Two devices showing the same calendar is this effect.
   *
   * It is tied to the session and not to the app's lifetime because the connector authenticates
   * as the session: connecting without one replicates an empty result set down over whatever is
   * on the device (`connector.ts`). A build with no `EXPO_PUBLIC_POWERSYNC_URL` is the same
   * supported nowhere-to-sync-to state `supabaseClient()` answering null is, and it stays local.
   *
   * **Signing out only closes the connection** (#106): the cleanup below runs, and the rows stay
   * where they are — see `heldAccount`. Writes made while signed out wait in the upload queue
   * for the next session by the same account.
   *
   * **A different account's sign-in clears the device first** (#111). Replication alone does not
   * replace the board: PowerSync will not apply a checkpoint until the device's write target is
   * reached, and that target is a checkpoint in the previous account's sequence, which the new
   * account's stream never reports — on the device it downloaded the new rows and logged "Could not
   * apply checkpoint due to local data" for as long as it was watched. Writes still queued from
   * the previous account would be refused by RLS under the new session anyway, so they go with it,
   * and the `sync` notice says so rather than losing them silently.
   */
  useEffect(() => {
    const endpoint = syncEndpoint();
    if (!syncing || userId === null || client === null || endpoint === undefined) return;
    const db = powerSync();
    let cancelled = false;
    void (async () => {
      const previous = await db.getOptional('SELECT 1 FROM calendar WHERE owner_id != ? LIMIT 1', [
        userId,
      ]);
      if (previous !== null) {
        if ((await db.getOptional('SELECT 1 FROM ps_crud LIMIT 1')) !== null) report('sync');
        await db.disconnectAndClear();
      }
      if (cancelled) return;
      await db.connect(
        createConnector({
          supabase: client,
          // A discarded write is a permanent loss, so it is stated rather than retried — the row
          // was refused by a constraint or by RLS and would be refused again (`connector.ts`).
          // ADR-002: a silent loss is a bug, a shown-and-explained loss is a design decision.
          onWriteDiscarded: () => report('sync'),
        }),
        // Over a WebSocket, not the SDK's default HTTP stream (#98). On Android `expo/fetch` sent
        // `POST /sync/stream` and never resolved it: no headers, no error, `connecting` until the
        // request was cancelled. The same session over a WebSocket connected in half a second.
        { connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET },
      );
    })();
    return () => {
      cancelled = true;
      void db.disconnect();
    };
  }, [syncing, userId, client, report]);

  /**
   * Whether the sync connection is up, for Settings' Data source row (`data-source.ts`).
   *
   * Read from PowerSync's own status rather than inferred from `connect` having been called: the
   * two came apart for the whole of #98, when `connect` had run and nothing ever connected.
   */
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!syncing || !canSync) {
      setConnected(false);
      return;
    }
    const db = powerSync();
    setConnected(db.currentStatus.connected);
    // A connection the account keeps refusing is stated; ordinary offline is not (#117).
    const watch = watchRefusals(
      () => report('connection'),
      () => clear('connection'),
    );
    return db.registerListener({
      statusChanged: (status) => {
        setConnected(status.connected);
        watch(status);
      },
    });
  }, [syncing, canSync, report, clear]);

  /**
   * Read the device's calendar, and read it again whenever anything changes it.
   *
   * **The subscription is what makes a replicated edit appear without a refresh**, which is the
   * acceptance criterion PowerSync's reactivity is here for — and it covers this device's own
   * writes too, so a save does not need to remember to re-read. The optimistic update in `save`
   * is only there to spare the board a frame; this is what makes it true.
   */
  useEffect(() => {
    if (!syncing) handedOver.current = false;
    if (!synced) {
      setEvents(null);
      setCalendars(NO_CALENDARS);
      setCalendarId(null);
      // A sentence about this account's calendar has no reader once there is no account.
      reportWins(null);
      return;
    }
    const db = powerSync();
    let cancelled = false;
    const refresh = async (): Promise<void> => {
      const read = await readSyncedEvents(db, tz);
      const calendarRows = await readCalendars(db);
      if (cancelled) return;
      setEvents(read.events);
      setCalendars(calendarRows);
      // `readSyncedEvents` also counts the rows it could not place in time. Saying so on screen
      // needs a fourth `NoticeSource` — the three that exist are all "a write did not land", and
      // this is a read that arrived damaged, which wants different words and no Retry. Left for
      // its own change rather than widened here (CLAUDE.md §4).
      //
      // `defaultCalendarId` is null until the calendar row replicates down, a second or two after
      // a first sign-in. The account's own id is that same value (`ensureDefaultCalendar` derives
      // it), so creating an event in that window works rather than failing on a race.
      setCalendarId((await defaultCalendarId(db, userId)) ?? userId);
      // What a provider overwrote since the reader was last told (#210, NFR-9, SSD §6.6). Read
      // on this pass rather than in a subscription of its own because a win's sentence names an
      // event, and this is the pass that has just re-read the events — a separate watcher would
      // state a title the board had not caught up with yet.
      //
      // **Last, and its failure swallowed**, so it changes nothing about the board's own reads:
      // every await above is a query against a database the effect's cleanup may already have
      // closed, and adding one in the middle of them turned a rare race into a reliable one. A
      // read that cannot be made says nothing — the rows are durable, and the next change to the
      // table asks again.
      const wins = await unseenWins(db).catch(() => null);
      if (cancelled) return;
      reportWins(wins === null ? null : { ...wins, acknowledge: () => void acknowledgeWins(db) });
    };
    /**
     * `refresh` is started from two places that cannot await it — the subscription below and the
     * first read after the handover — so a rejection from any of its reads has nowhere to go and
     * escapes the process (#244). It is swallowed here for the same reason `unseenWins` is
     * swallowed above: every await in the pass is a query against a database this effect's own
     * cleanup may already have closed, the rows are durable, and the next change to the table
     * asks again.
     *
     * **A read that genuinely failed is swallowed with it**, which is not the same judgement.
     * Nothing on screen can state it yet — that wants the fourth `NoticeSource` the pass above
     * already named and deferred, since "a read did not arrive" needs different words and no
     * Retry — and an unhandled rejection was never the thing telling anybody either. What it
     * did instead was exit the test run 1 with every test passing, which is why it is going.
     */
    const start = (): void => void refresh().catch(() => undefined);
    // Reminders this phone kept to itself before `0005` go onto their events first (ADR-008), so
    // the first read already has them. A failed move leaves the sidecar for the next launch.
    void moveLocalReminders(db)
      .catch(() => undefined)
      .then(start);
    const dispose = db.onChange({ onChange: start }, { tables: WATCHED });
    return () => {
      cancelled = true;
      dispose();
    };
  }, [synced, syncing, userId, tz, reportWins]);

  /**
   * Move the signed-out calendar into the account, once.
   *
   * **Everything in storage is somebody's.** The app used to open a fresh device on a demo
   * calendar, and the reasoning here was that storage stayed empty until the person wrote to it.
   * It did not survive their first edit, which wrote the whole list — demo events included — so
   * this handed 46 demo events to the account, once per phone signed in. The demo calendar is gone
   * from the app for that reason.
   *
   * Each event crosses under a fresh id: `local-3` is not a uuid and `0001_init.sql`'s `event.id`
   * is, so carrying the old one over would be a row the server refuses. The local copy is emptied
   * only after every write has landed — a failure half way leaves it intact, so the next launch
   * tries again rather than losing what it was moving.
   */
  useEffect(() => {
    if (!syncing || handedOver.current || calendarId === null) return;
    handedOver.current = true;
    const db = powerSync();
    void (async () => {
      try {
        const stored = await readEvents();
        if (stored === null || stored.length === 0) return;
        for (const event of stored) {
          await saveSyncedEvent(
            db,
            { ...event, id: randomUUID() },
            calendarId,
            tz,
            event.exdates,
            event.overrides,
          );
        }
        await writeEvents([]);
      } catch {
        // Left in place on purpose — see above. Nothing is said on screen because nothing was
        // lost and the next launch retries; a banner here would report a failure the person
        // cannot act on.
        handedOver.current = false;
      }
    })();
  }, [syncing, calendarId, tz]);

  /**
   * What the board draws this event in, resolved the way the re-read will resolve it (#252).
   *
   * `readSyncedEvents` joins `calendar` and takes `event.colour ?? calendar.colour`, where
   * `event.colour` is the event's *own* colour and is NULL for one that follows its calendar.
   * The draft hands `save` something different: the colour the editor **opened** on. For an
   * event moved to another calendar those are not the same thing, so the optimistic row carried
   * the colour of the calendar it had just left, and the board drew it until the subscription's
   * re-read landed. On a device, once, that read did not repair it and the event stayed the
   * wrong colour until a force-stop — a board confidently drawing the wrong thing, with nothing
   * saying so (NFR-9), which is the family #202 came from.
   *
   * A calendar that has not replicated yet leaves the draft's own colour standing, which is the
   * same fallback the read makes (`UNREPLICATED_COLOUR`) and is what it was before this.
   */
  const drawnColour = useCallback(
    (event: StoredEvent, target: string): string =>
      event.ownColour ?? calendars.find((it) => it.id === target)?.colour ?? event.colour,
    [calendars],
  );

  const save = useCallback(
    (
      draft: EventDraft,
      exdates?: readonly number[],
      overrides?: readonly OccurrenceOverride[],
    ): StoredEvent => {
      const id = draft.id ?? randomUUID();
      // #308: the list is written only when the edit changed who is on it, compared by address.
      // Otherwise the row keeps what SQLite holds — including a reply that replicated in while
      // the sheet was open, which the draft is older than. Only the organiser changes the list at
      // the provider, and that is this person, so an unchanged list here is the list.
      const before = events?.find((event) => event.id === id)?.invitees ?? [];
      const invited = !sameInvitees(before, draft.invitees);
      const saved: StoredEvent = {
        ...toEvent(draft, id),
        location: draft.location.trim(),
        notes: draft.notes.trim(),
        alerts: [...draft.alerts],
        alarm: draft.alarm,
        ownColour: draft.ownColour,
        tags: normaliseTags(draft.tags),
        rrule: draft.rrule,
        // The draft carries `null` for "whichever the store picks"; `StoredEvent` says the same
        // thing by leaving the key off, so the two are bridged here rather than widened.
        ...(draft.calendarId === null ? {} : { calendarId: draft.calendarId }),
        ...(invited ? { invitees: draft.invitees } : {}),
      };
      // Unreachable in practice: with no calendar this hook hands back either the local store or a
      // store that is not ready yet (below), and neither lets a screen open the editor on this
      // `save`. It is a guard rather than a case.
      if (calendarId === null) return saved;
      // #236: the editor can name a calendar, and an event already in one keeps it. `calendarId`
      // is only the fallback for an event that never had one — a first create before the editor
      // learned which calendars exist. **Or for one whose calendar has since been deleted** (#239),
      // here or on another device while the editor was open: a row naming it would be refused on
      // upload, which is the draft lost. Only once the calendars are known, so a first read that
      // has not landed does not move an event out of a calendar that is still there.
      const gone =
        saved.calendarId !== undefined &&
        calendars.length > 0 &&
        !calendars.some((it) => it.id === saved.calendarId);
      const target = gone ? calendarId : (saved.calendarId ?? calendarId);
      // The row the board holds, which is `saved` with its colour resolved the way the re-read
      // will resolve it. `saveSyncedEvent` writes `ownColour`, not this, so the two never
      // disagree about what lands in SQLite.
      const shown: StoredEvent = {
        ...saved,
        ...(gone ? { calendarId: target } : {}),
        colour: drawnColour(saved, target),
      };
      // Optimistic, so the editor closes onto a board that already has the event. The
      // subscription above replaces this with what SQLite actually holds a moment later —
      // **and this row has to be what that read will produce**, or the board draws something
      // wrong for as long as the gap lasts, and forever if the read never comes (#252).
      setEvents((current) => {
        if (current === null) return current;
        const index = current.findIndex((event) => event.id === shown.id);
        const kept = exdates ?? current[index]?.exdates;
        const changed = overrides ?? current[index]?.overrides;
        // The people come off the save when it changed them, and off the row otherwise (#308).
        const people = invited ? shown.invitees : current[index]?.invitees;
        const organiser = current[index]?.organiser;
        const next = {
          ...shown,
          ...(kept === undefined ? {} : { exdates: [...kept] }),
          ...(changed === undefined ? {} : { overrides: [...changed] }),
          ...(people === undefined || people.length === 0
            ? { invitees: undefined }
            : { invitees: [...people] }),
          ...(organiser === undefined ? {} : { organiser }),
        };
        if (index === -1) return [...current, next];
        return current.map((event, at) => (at === index ? next : event));
      });
      const write = (): Promise<boolean> =>
        saveSyncedEvent(powerSync(), saved, target, tz, exdates, overrides).then(
          () => true,
          () => false,
        );
      void write().then((ok) => (ok ? clear('events') : report('events', write)));
      // The board's row rather than the draft's: the doc above promises a caller can keep
      // editing what it just saved, and handing back a colour the board does not draw is the
      // same defect one call further on.
      return shown;
    },
    [calendarId, calendars, events, tz, report, clear, drawnColour],
  );

  const remove = useCallback(
    (id: string) => {
      setEvents((current) => current?.filter((event) => event.id !== id) ?? current);
      const write = (): Promise<boolean> =>
        removeSyncedEvent(powerSync(), id).then(
          () => true,
          () => false,
        );
      void write().then((ok) => (ok ? clear('events') : report('events', write)));
    },
    [report, clear],
  );

  const clearAll = useCallback(() => {
    setEvents((current) => (current === null ? current : EMPTY));
    const write = (): Promise<boolean> =>
      clearSyncedEvents(powerSync()).then(
        () => true,
        () => false,
      );
    void write().then((ok) => (ok ? clear('events') : report('events', write)));
  }, [report, clear]);

  const updateCalendar = useCallback(
    (id: string, change: Partial<Pick<Calendar, 'colour' | 'visible' | 'name' | 'overlay'>>) => {
      // Optimistic like `save`; the subscription re-reads the calendar and its events' colour.
      setCalendars((current) => current.map((it) => (it.id === id ? { ...it, ...change } : it)));
      // #252 on this path. Re-reading "the calendar *and its events' colour*" is what this used
      // to rely on, and that is the read that may not come — so the events are moved here too,
      // and the pass that follows confirms rather than repairs. Only the ones following this
      // calendar: an own colour replaces its calendar's everywhere else on the board.
      const recoloured = change.colour;
      if (recoloured !== undefined) {
        setEvents(
          (current) =>
            current?.map((event) =>
              event.calendarId === id && event.ownColour === null
                ? { ...event, colour: recoloured }
                : event,
            ) ?? current,
        );
      }
      const write = (): Promise<boolean> =>
        updateSyncedCalendar(powerSync(), id, change).then(
          () => true,
          () => false,
        );
      void write().then((ok) => (ok ? clear('events') : report('events', write)));
    },
    [report, clear],
  );

  const createCalendar = useCallback(
    (name: string, colour: string, overlay = false) => {
      if (userId === null) return null;
      const id = randomUUID();
      // Optimistic like `updateCalendar`, and in `readCalendars`' own order so the new row does
      // not jump when the subscription re-reads it.
      setCalendars((current) =>
        [...current, { id, name, colour, visible: true, writable: true, overlay }].sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        ),
      );
      const write = (): Promise<boolean> =>
        createSyncedCalendar(powerSync(), { id, ownerId: userId, name, colour, overlay }).then(
          () => true,
          () => false,
        );
      void write().then((ok) => (ok ? clear('events') : report('events', write)));
      return id;
    },
    [userId, report, clear],
  );

  const deleteCalendar = useCallback(
    (id: string) => {
      if (!deletableCalendars(calendars, userId).some((it) => it.id === id)) return;
      // Optimistic like `clearAll`: the calendar and its events leave the board together.
      setCalendars((current) => current.filter((it) => it.id !== id));
      setEvents((current) => current?.filter((event) => event.calendarId !== id) ?? current);
      const write = (): Promise<boolean> =>
        deleteSyncedCalendar(powerSync(), id).then(
          () => true,
          () => false,
        );
      void write().then((ok) => (ok ? clear('events') : report('events', write)));
    },
    [calendars, userId, report, clear],
  );

  const find = useCallback((id: string) => events?.find((event) => event.id === id), [events]);

  const reply = useCallback<CalendarStore['reply']>(
    (eventId, email, rsvp, proposal) => {
      const address = email.toLowerCase();
      // Optimistic, like a save: the sheet shows the answer at once, and the read that follows
      // the write produces the same row.
      setEvents(
        (current) =>
          current?.map((event) =>
            event.id !== eventId
              ? event
              : {
                  ...event,
                  invitees: event.invitees?.map((it) =>
                    it.email !== address
                      ? it
                      : {
                          email: it.email,
                          rsvp,
                          ...(proposal === undefined ? {} : { proposed: proposal }),
                        },
                  ),
                },
          ) ?? current,
      );
      const write = (): Promise<boolean> =>
        replySyncedInvitation(powerSync(), eventId, address, rsvp, proposal).then(
          () => true,
          () => false,
        );
      void write().then((ok) => (ok ? clear('events') : report('events', write)));
    },
    [report, clear],
  );

  // Until it is known whether a signed-out device holds an account's calendar, nothing is drawn:
  // drawing the local store first would flash a different calendar before the real one arrives.
  if (deciding) {
    return {
      ready: false,
      source: 'device',
      events: EMPTY,
      calendars: NO_CALENDARS,
      defaultCalendarId: null,
      updateCalendar,
      createCalendar,
      deleteCalendar,
      save,
      remove,
      clear: clearAll,
      find,
      reply,
    };
  }
  if (!synced) return local;
  const source = !syncing ? 'held' : connected ? 'synced' : 'waiting';
  return {
    ready: events !== null,
    source,
    events: events ?? EMPTY,
    calendars,
    // #248: the id `save` would use for a draft carrying none, so the editor can name it.
    defaultCalendarId: calendarId,
    updateCalendar,
    createCalendar,
    deleteCalendar,
    save,
    remove,
    clear: clearAll,
    find,
    reply,
  };
}
