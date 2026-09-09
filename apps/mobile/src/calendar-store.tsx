import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toEvent } from '@kairos/ui';
import type { EventDraft, GridEvent } from '@kairos/ui';
import { fixtureEvents } from './fixtures/calendar';
import { useNotices } from './notices';
import { localId, nextLocalCounter, readEvents, writeEvents } from './event-storage';

/** A grid event plus the FR-3 fields the board does not draw but the editor keeps. */
export interface StoredEvent extends GridEvent {
  location: string;
  notes: string;
  /** When to be told about it (FR-6): signed minutes before `startMs`, per `alerts.ts`. */
  alerts: number[];
  /** Whether those alerts arrive as an alarm rather than a notification (#49). */
  alarm: boolean;
}

export interface CalendarStore {
  /** `false` until the device's copy has been read. Nothing may be saved before it is true. */
  ready: boolean;
  events: StoredEvent[];
  /** Returns the saved event, so a caller can keep editing the thing it just created. */
  save: (draft: EventDraft) => StoredEvent;
  remove: (id: string) => void;
  find: (id: string) => StoredEvent | undefined;
}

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
export function useCalendarEvents(): CalendarStore {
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
      // Nothing stored means a device that has never run this app, not an emptied calendar, so
      // it opens on the fixtures. They are *not* written back: every mutation writes the whole
      // list anyway, so the first edit — a deletion included — is what puts a calendar on this
      // device, and seeding it a moment earlier would only be a write nothing reads.
      const initial = stored ?? seedEvents();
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
    (draft: EventDraft): StoredEvent => {
      const id = draft.id ?? localId(nextCounter.current++);
      const saved: StoredEvent = {
        ...toEvent(draft, id),
        location: draft.location.trim(),
        notes: draft.notes.trim(),
        alerts: [...draft.alerts],
        alarm: draft.alarm,
      };
      commit((current) => {
        const index = current.findIndex((event) => event.id === saved.id);
        if (index === -1) return [...current, saved];
        return current.map((event, at) => (at === index ? saved : event));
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

  const find = useCallback((id: string) => events?.find((event) => event.id === id), [events]);

  return { ready: events !== null, events: events ?? EMPTY, save, remove, find };
}

/** One array rather than a fresh `[]` per render, so a `useMemo` over it is not defeated. */
const EMPTY: StoredEvent[] = [];

/** What a device that has never run Kairos opens on: the fixture calendar, made editable. */
function seedEvents(): StoredEvent[] {
  return fixtureEvents.map((event) => ({
    ...event,
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
  }));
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
