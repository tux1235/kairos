import { useCallback, useRef, useState } from 'react';
import { toEvent } from '@kairos/ui';
import type { EventDraft, GridEvent } from '@kairos/ui';
import { fixtureEvents } from './fixtures/calendar';

/** A grid event plus the FR-3 fields the board does not draw but the editor keeps. */
export interface StoredEvent extends GridEvent {
  location: string;
  notes: string;
}

export interface CalendarStore {
  events: StoredEvent[];
  /** Returns the saved event, so a caller can keep editing the thing it just created. */
  save: (draft: EventDraft) => StoredEvent;
  remove: (id: string) => void;
  find: (id: string) => StoredEvent | undefined;
}

/**
 * The client's events, in memory.
 *
 * **Nothing here persists.** Kairos has no client data layer yet: the board renders a fixture
 * that hand-copies the `@kairos/db` seed, and `services/api` is across the stream seam
 * (CLAUDE.md §1), so Dev A cannot give the editor somewhere to write. Edits therefore live for
 * as long as the app does and are gone on reload.
 *
 * That is a deliberate stopping point rather than an oversight, and it is the reason this file
 * exists at all: putting the mutation behind one small interface — `save`, `remove`, `find` —
 * means the screen is already written against a store rather than against an array, and the
 * offline-first queue NFR-2 actually calls for replaces the body of this hook without touching
 * the screen above it.
 */
export function useCalendarEvents(): CalendarStore {
  const [events, setEvents] = useState<StoredEvent[]>(() =>
    fixtureEvents.map((event) => ({ ...event, location: '', notes: '' })),
  );
  // Local ids, not UUIDs: these events exist only in this process, and minting an identifier
  // that looks like a database key would invite someone to treat it as one.
  const nextId = useRef(1);

  const save = useCallback((draft: EventDraft): StoredEvent => {
    const id = draft.id ?? `local-${nextId.current++}`;
    const saved: StoredEvent = {
      ...toEvent(draft, id),
      location: draft.location.trim(),
      notes: draft.notes.trim(),
    };
    setEvents((current) => {
      const index = current.findIndex((event) => event.id === saved.id);
      if (index === -1) return [...current, saved];
      return current.map((event, at) => (at === index ? saved : event));
    });
    return saved;
  }, []);

  const remove = useCallback((id: string) => {
    setEvents((current) => current.filter((event) => event.id !== id));
  }, []);

  const find = useCallback((id: string) => events.find((event) => event.id === id), [events]);

  return { events, save, remove, find };
}
