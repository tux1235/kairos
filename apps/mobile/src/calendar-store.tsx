/**
 * The shell's one calendar: the shapes it is made of, and the context every screen reads it from.
 *
 * **Where the events actually live is `calendar-events.ts`**, which has a `.web.ts` sibling —
 * the native build reads and writes the device's SQLite through PowerSync
 * ([#69](https://github.com/tux1235/kairos/issues/69)), the web target stays on AsyncStorage.
 * Both satisfy `CalendarStore` below, so nothing above this file knows or cares which it got.
 */
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { compareOverlays } from '@kairos/ui';
import type { EventDraft, GridEvent, Invitee, OverlayToggle, Rsvp } from '@kairos/ui';
import { useCalendarEvents } from './calendar-events';

/**
 * The colour a new event is drawn in: the default calendar's, until FR-13's per-calendar colour
 * (P3) gives it one of its own. It used to be read off the demo calendar's `personal` entry.
 */
export const NEW_EVENT_COLOUR = '#3B82F6';

/** A grid event plus the FR-3 fields the board does not draw but the editor keeps. */
export interface StoredEvent extends GridEvent {
  /** The calendar it belongs to. Absent on a device's own calendar, which has no calendar rows. */
  calendarId?: string;
  location: string;
  notes: string;
  /** When to be told about it (FR-6): signed minutes before `startMs`, per `alerts.ts`. */
  alerts: number[];
  /** Whether those alerts arrive as an alarm rather than a notification (#49). */
  alarm: boolean;
  /**
   * The colour chosen for the event itself (FR-13, ADR-010), or `null` for its calendar's. `colour`
   * is what the board draws either way. It belongs to the series, never to one occurrence.
   */
  ownColour: string | null;
  /** The names it is filed under (ADR-010), as `normaliseTags` keeps them. The series', like `ownColour`. */
  tags: string[];
  /**
   * How it repeats (FR-5): an RRULE value, or `null`. A repeating event is stored **once**, as its
   * series; the board draws its occurrences through `occurrences.ts`.
   */
  rrule: string | null;
  /**
   * The starts of occurrences cancelled one at a time (FR-5's EXDATE, #116), as UTC instants.
   * Absent means none. Only a series has any; the board leaves each one out.
   */
  exdates?: number[];
  /**
   * Occurrences changed one at a time (ADR-008 decision 3, #153). Absent means none; only a series
   * has any, and the board draws each in place of the occurrence it names.
   */
  overrides?: OccurrenceOverride[];
  /**
   * Who it invites (FR-8, #308), less its organiser, from the replicated `participant` rows.
   * Absent on a read means nobody; absent on a save means **leave the rows as they are**, the
   * same promise `exdates` makes — only a save that changed the list writes it.
   */
  invitees?: Invitee[];
  /** The organiser's address, when the provider named one (#161). Absent means none. */
  organiser?: string;
}

/** The fields one occurrence may differ from its series in — only those that do (ADR-008). */
export type OccurrencePatch = Partial<
  Pick<
    StoredEvent,
    'title' | 'startMs' | 'endMs' | 'allDay' | 'location' | 'notes' | 'alerts' | 'alarm'
  >
>;

/** One occurrence as changed: `at` is the start the rule gave it (RFC 5545's RECURRENCE-ID). */
export interface OccurrenceOverride {
  at: number;
  patch: OccurrencePatch;
}

/**
 * Where the board's calendar is coming from, for Settings to say (`data-source.ts`).
 *
 * `device`: this device's own calendar and nobody's account. `synced` / `waiting`: an account's,
 * signed in, with the sync connection up or not. `held`: an account's, kept after signing out (#106).
 */
export type DataSource = 'device' | 'synced' | 'waiting' | 'held';

/** One of an account's calendars (FR-13): what Settings lists and lets a person change. */
export interface Calendar {
  id: string;
  name: string;
  colour: string;
  /** Whether the views draw its events. Its reminders fire either way. */
  visible: boolean;
  /**
   * Whether events may be written to it (#236). False for a mirrored calendar the provider only
   * lets us read — the editor does not offer one as a target.
   */
  writable: boolean;
  /** The connected account it mirrors (#165), absent for the account's own calendars. */
  connectionId?: string;
  /**
   * Present, and true, when it is a subscribed feed whose last refresh failed (#160). The server
   * keeps the feed's last good events, so the calendar still draws; this says they may be stale.
   */
  feedFailed?: true;
  /**
   * True when it is an overlay (D-3, #470): somebody else's schedule — drawn as a track beside
   * the person's own events, never a clash or busy time. Any calendar can be one (#655, ADR-033).
   */
  overlay?: boolean;
}

/**
 * The events the views and search draw: all of them, less a hidden calendar's.
 *
 * **Only the views filter.** The store and the reminder planner keep a hidden calendar's events,
 * because hiding a calendar tidies the board and must not silence an alert (the owner's call,
 * 2026-09-16). An event whose calendar has not replicated yet is drawn, as `readSyncedEvents`
 * draws it. The same array comes back when nothing is hidden, so a memo over it holds.
 */
export function shownEvents(events: StoredEvent[], calendars: readonly Calendar[]): StoredEvent[] {
  const hidden = new Set(calendars.filter((it) => !it.visible).map((it) => it.id));
  if (hidden.size === 0) return events;
  return events.filter((event) => event.calendarId === undefined || !hidden.has(event.calendarId));
}

/**
 * The events with each overlay's marked as its (D-3, #470), for the views to draw as tracks.
 *
 * An event whose calendar has not replicated yet stays the person's own, as it stays drawn. The
 * same array comes back when there are no overlays, so a memo over it holds.
 */
export function withOverlays(events: StoredEvent[], calendars: readonly Calendar[]): StoredEvent[] {
  const overlays = new Map(
    calendars
      .filter((it) => it.overlay)
      .map((it) => [it.id, { id: it.id, name: it.name, colour: it.colour }]),
  );
  if (overlays.size === 0) return events;
  return events.map((event) => {
    const overlay = event.calendarId === undefined ? undefined : overlays.get(event.calendarId);
    return overlay === undefined ? event : { ...event, overlay };
  });
}

/** The person's own events: less every overlay's, which are context and never a clash (#470). */
export function ownEvents(events: StoredEvent[]): StoredEvent[] {
  return events.some((event) => event.overlay !== undefined)
    ? events.filter((event) => event.overlay === undefined)
    : events;
}

/** The board's row of overlays (#470): every one, shown or hidden, in the lanes' order. */
export function overlayToggles(calendars: readonly Calendar[]): OverlayToggle[] {
  return calendars
    .filter((it) => it.overlay)
    .map((it) => ({
      id: it.id,
      name: it.name,
      colour: it.colour,
      shown: it.visible,
      ...(it.feedFailed ? { failed: true } : {}),
    }))
    .sort(compareOverlays);
}

/**
 * The calendars a person may delete from here (#239): the ones they made.
 *
 * **Not a mirrored calendar**, which leaves with its account (#212) — deleting it here would come
 * back on the next discovery or diverge from the provider. **Not the account's own Personal**,
 * whose id is the account's (`ensureDefaultCalendar`): sign-in upserts it again on every session
 * and token refresh, so deleting it would only empty it and bring it back.
 */
export function deletableCalendars(
  calendars: readonly Calendar[],
  accountId: string | null,
): Calendar[] {
  return calendars.filter((it) => it.connectionId === undefined && it.id !== accountId);
}

export interface CalendarStore {
  /** `false` until the device's copy has been read. Nothing may be saved before it is true. */
  ready: boolean;
  source: DataSource;
  events: StoredEvent[];
  /** The account's calendars, by name. Empty for a device's own calendar, which has no rows. */
  calendars: Calendar[];
  /**
   * The calendar a new event goes to when the editor names none (#248).
   *
   * The editor is handed the calendars to offer, but not which one a save would fall back to —
   * so its `Calendar` row read the literal word `Default` and its picker highlighted nothing,
   * while the event landed in a real calendar all the same. This is that calendar, so the two
   * surfaces can say it. `null` until the rows replicate, and on a device with no calendar rows
   * at all, where the row is not drawn anyway.
   */
  defaultCalendarId: string | null;
  /**
   * Change a calendar's colour, whether the views draw it, or — for one made in the app, #385 —
   * its name. Queued for the account like any write.
   */
  updateCalendar: (
    id: string,
    change: Partial<Pick<Calendar, 'colour' | 'visible' | 'name' | 'overlay'>>,
  ) => void;
  /**
   * Make a calendar of this account's own (#236, FR-2). Queued like any other write; the
   * subscription replaces the optimistic row with what SQLite holds a moment later.
   *
   * A signed-out device has no calendar rows at all, so this does nothing there — Settings only
   * offers it when signed in, the same condition import/export is under.
   *
   * `overlay` makes it one from the start (#655): Import's new overlay calendar. Returns the new
   * calendar's id, or `null` where nothing was made.
   */
  createCalendar: (name: string, colour: string, overlay?: boolean) => string | null;
  /**
   * Delete a calendar and every event in it (#239, FR-2). Settings asks first and names the count;
   * this does not. Only a calendar `deletableCalendars` offers is deleted — anything else is left
   * alone rather than refused, because nothing on screen can ask for it.
   */
  deleteCalendar: (id: string) => void;
  /**
   * Returns the saved event, so a caller can keep editing the thing it just created.
   *
   * `exdates`, when given, replaces the event's cancelled occurrences; left out, they are kept as
   * stored — an ordinary edit must not bring back an occurrence somebody cancelled. `overrides`
   * is the same for the occurrences changed one at a time (ADR-008).
   */
  save: (
    draft: EventDraft,
    exdates?: readonly number[],
    overrides?: readonly OccurrenceOverride[],
  ) => StoredEvent;
  remove: (id: string) => void;
  /** Delete every event. Settings asks first (`ClearCalendarSheet`); this does not. */
  clear: () => void;
  find: (id: string) => StoredEvent | undefined;
  /**
   * Answer an invitation as `email`, this account's address on it (#583): accept, maybe or
   * decline, with a new time where the provider takes one. The whole series, for now.
   */
  reply: (
    eventId: string,
    email: string,
    rsvp: Exclude<Rsvp, 'needs_action'>,
    proposal?: { startMs: number; endMs: number },
  ) => void;
}

const CalendarStoreContext = createContext<CalendarStore | null>(null);

/**
 * One calendar for the whole shell.
 *
 * The hook above holds the device's events in React state, so two screens calling it hold two
 * copies — and the moment the second one saves, the first is showing something that is no longer
 * on the device. That became reachable when search grew an editor of its own: edit an event from
 * a result, come back to the board, and the board would still be drawing the old one until it
 * remounted. Reading the same store through a context is the smallest fix that makes the bug
 * unreachable rather than merely unlikely.
 */
export function CalendarStoreProvider({ children }: { children: ReactNode }) {
  const store = useCalendarEvents();
  return <CalendarStoreContext.Provider value={store}>{children}</CalendarStoreContext.Provider>;
}

/** The shell's calendar. Throws outside the provider, because there is no sensible empty one. */
export function useCalendarStore(): CalendarStore {
  const store = useContext(CalendarStoreContext);
  if (store === null) throw new Error('useCalendarStore outside CalendarStoreProvider');
  return store;
}
