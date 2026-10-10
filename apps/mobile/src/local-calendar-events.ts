/**
 * The device's events in AsyncStorage — the store a signed-out phone and the web target use.
 *
 * **This is the original `useCalendarEvents`, moved rather than rewritten.** It was the whole
 * store until PowerSync arrived ([#69](https://github.com/tux1235/kairos/issues/69)); it is now
 * one of two, and which one runs is decided in `calendar-events.ts` (native) and
 * `calendar-events.web.ts` (web). Nothing about its behaviour changed in the move, which is why
 * the tests that covered it still do.
 *
 * It stays because FR-1's anonymous local-only mode is first-class: a phone with no Supabase
 * project configured, or nobody signed in, still has a calendar, and that calendar cannot depend
 * on a sync engine with nothing to sync to. `calendar-events.ts` hands what is here over to the
 * synced store once somebody signs in, so nothing written in this mode is stranded.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { normaliseTags, toEvent } from '@kairos/ui';
import type { EventDraft } from '@kairos/ui';
import { useNotices } from './notices';
import { localId, nextLocalCounter, readEvents, writeEvents } from './event-storage';
import type { Calendar, CalendarStore, OccurrenceOverride, StoredEvent } from './calendar-store';

/**
 * The client's events, on the device (FR-3, NFR-2).
 *
 * The interface is the one this hook has always had — `save`, `remove`, `find` — and only the
 * body changed: it reads the device's copy on mount and writes the whole list back on every
 * change. `event-storage.ts` says why that is device storage and not `POST /v1/events`.
 *
 * **`ready` is a correctness gate, not a spinner.** The read is asynchronous on every target,
 * so there is a window between first render and the events arriving. Anything saved inside that
 * window would be overwritten by the read landing on top of it — the one failure a calendar
 * cannot have. The screen renders nothing until the read is in, which makes the window
 * unreachable rather than merely unlikely, and costs a frame that a cold start spends loading
 * the bundle anyway.
 */
export function useLocalCalendarEvents(): CalendarStore {
  const [events, setEvents] = useState<StoredEvent[] | null>(null);
  const nextCounter = useRef(1);
  const { report, clear } = useNotices();
  // The list as it stands, for a retry to write. A ref rather than the `events` state because a
  // retry pressed a minute later must send what the board holds *then*, not what a closure
  // captured at the moment the write failed.
  const latest = useRef<StoredEvent[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readEvents().then((stored) => {
      if (cancelled) return;
      // Nothing stored means a device that has never run this app: an empty calendar. It used to
      // open on a demo calendar, which the first edit wrote to storage as though it were the
      // person's — and signing in then handed all of it to their account, once per phone.
      const initial = stored ?? [];
      nextCounter.current = nextLocalCounter(initial);
      setEvents(initial);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Apply a change and persist the result.
   *
   * The write is fired off rather than awaited, because `save` answers the editor synchronously
   * and the board redraws from state, not from storage. The list is small enough that writing
   * all of it is cheaper than tracking which part changed.
   *
   * It writes from inside the updater, which is ordinarily the wrong place for a side effect.
   * It is here because the updater is the only place that has both the current list and the
   * next one, and the alternative — an effect watching `events` — cannot tell a change from the
   * first read landing, so it would write back everything it had just read. Two calls in one
   * tick still compose correctly, and a repeated call writes the same bytes.
   */
  const commit = useCallback(
    (change: (current: StoredEvent[]) => StoredEvent[]) => {
      setEvents((current) => {
        if (current === null) return current;
        const next = change(current);
        // NFR-9: the write says whether it landed, and a failure is stated rather than warned to
        // a console nobody on a phone can see. The retry writes `latest.current` — what the
        // store holds when the button is pressed — because the user may have deleted the very
        // event that failed in between, and writing `next` back would resurrect it.
        latest.current = next;
        void writeEvents(next).then((ok) => {
          if (ok) clear('events');
          else report('events', () => writeEvents(latest.current ?? next));
        });
        return next;
      });
    },
    [report, clear],
  );

  const save = useCallback(
    (
      draft: EventDraft,
      exdates?: readonly number[],
      overrides?: readonly OccurrenceOverride[],
    ): StoredEvent => {
      const id = draft.id ?? localId(nextCounter.current++);
      const saved: StoredEvent = {
        ...toEvent(draft, id),
        location: draft.location.trim(),
        notes: draft.notes.trim(),
        alerts: [...draft.alerts],
        alarm: draft.alarm,
        ownColour: draft.ownColour,
        tags: normaliseTags(draft.tags),
        rrule: draft.rrule,
      };
      commit((current) => {
        const index = current.findIndex((event) => event.id === saved.id);
        // An edit keeps the occurrences cancelled or changed on the series unless it says otherwise
        // (#116, ADR-008).
        const kept = exdates ?? current[index]?.exdates;
        const changed = overrides ?? current[index]?.overrides;
        const next = {
          ...saved,
          ...(kept === undefined ? {} : { exdates: [...kept] }),
          ...(changed === undefined ? {} : { overrides: [...changed] }),
        };
        if (index === -1) return [...current, next];
        return current.map((event, at) => (at === index ? next : event));
      });
      return saved;
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      commit((current) => current.filter((event) => event.id !== id));
    },
    [commit],
  );

  // `[]` rather than removing the key, so it reads back as an emptied calendar (`readEvents`).
  const clearAll = useCallback(() => commit(() => []), [commit]);

  const find = useCallback((id: string) => events?.find((event) => event.id === id), [events]);

  return {
    ready: events !== null,
    source: 'device',
    events: events ?? EMPTY,
    // A device's own calendar has no calendar rows, so there is nothing to colour or hide (FR-13),
    // nothing to choose between, and so no default to name (#248).
    calendars: NO_CALENDARS,
    defaultCalendarId: null,
    updateCalendar: ignoreCalendarChange,
    createCalendar: ignoreCalendarChange,
    deleteCalendar: ignoreCalendarChange,
    save,
    remove,
    clear: clearAll,
    find,
    // Nobody invites a calendar that lives only on this device.
    reply: ignoreReply,
  };
}

function ignoreReply(): void {}

const NO_CALENDARS: Calendar[] = [];

function ignoreCalendarChange(): void {}

/** One array rather than a fresh `[]` per render, so a `useMemo` over it is not defeated. */
const EMPTY: StoredEvent[] = [];
