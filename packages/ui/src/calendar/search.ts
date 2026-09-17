/**
 * Searching the calendar (FR-7) — local, offline, over what is already in memory.
 *
 * No index and no library. FR-7 asks for *fast local full-text search*, and the whole calendar
 * is an array the board already holds: a linear scan over a few hundred events is a fraction of
 * a frame, and an index would be a second copy of the truth to keep honest for no measurable
 * gain. Revisit when the store stops being one array — ADR-002's SQLite has its own FTS, and
 * that is the point to use it rather than to have pre-empted it.
 *
 * **Attendees are named in FR-7 and are not searched, because the client does not hold them.**
 * `StoredEvent` is a `GridEvent` plus location and notes; participants live in Dev B's
 * `participant` table and have never reached the device. This is a gap to close when they do,
 * not a decision — recorded in PROJECT.md rather than worked around here.
 */
import type { GridEvent } from './month-grid';

/** What search needs of an event: what the board draws, plus the fields the editor keeps. */
export interface SearchableEvent extends GridEvent {
  location?: string;
  notes?: string;
  /** FR-13: a tag is a word the event was filed under, so it is found like one. */
  tags?: readonly string[];
}

/**
 * Diacritics the query and the calendar are both folded through.
 *
 * NFD splits most accented Latin letters into a base and a combining mark, which a single regex
 * then strips — but it is a decomposition, not a transliteration, so the letters that are their
 * own entry in Unicode survive it whole. Croatian has two of them and the team dogfooding this
 * writes Croatian, so `đ` is the difference between finding "Đurđevac" and not.
 */
const STANDALONE = /[đĐłŁøØ]/g;
const STANDALONE_FOLD: Record<string, string> = { đ: 'd', Đ: 'd', ł: 'l', Ł: 'l', ø: 'o', Ø: 'o' };
const COMBINING = /[\u0300-\u036f]/g;

/** Lower-cased and stripped of accents, so "cevapi" and "Ćevapi" meet in the middle. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(STANDALONE, (letter) => STANDALONE_FOLD[letter] ?? letter)
    .normalize('NFD')
    .replace(COMBINING, '');
}

/**
 * Has this event finished?
 *
 * The one place the line between "still to come" and "earlier" is drawn, so the ordering below
 * and the headings the surface puts over the two groups cannot disagree about where it falls.
 * An event that has started and not finished has not finished: the user is not looking back at
 * it, and a search that filed a meeting they are sitting in under "earlier" would be wrong in
 * the one case they can check by looking up.
 */
export function hasEnded(event: SearchableEvent, now: number): boolean {
  return event.endMs <= now;
}

/**
 * The events matching every word of `query`, ordered for the question that was asked.
 *
 * **Every word must match, but any field may match it.** "standup room" is one event described
 * from two of its fields, not an event whose title contains both — which is how people describe
 * the thing they are looking for rather than how they would write a filter.
 *
 * **What is still to come comes first, soonest first; the past follows, most recent first.**
 * "When is the dentist" is a question about the next one, and a plain chronological list answers
 * it with an appointment that already happened. An event that has started and not finished
 * counts as still to come: the user is not looking back at it.
 *
 * A blank query finds nothing rather than everything, so the surface can show a prompt instead
 * of making the first keystroke look like a filter of a list nobody asked to see.
 */
export function searchEvents<T extends SearchableEvent>(
  events: readonly T[],
  query: string,
  now: number,
): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const matched = events.filter((event) => {
    const haystack = fold(
      `${event.title} ${event.location ?? ''} ${event.notes ?? ''} ${(event.tags ?? []).join(' ')}`,
    );
    return words.every((word) => haystack.includes(word));
  });

  return matched.sort((a, b) => {
    const aPast = hasEnded(a, now);
    const bPast = hasEnded(b, now);
    if (aPast !== bPast) return aPast ? 1 : -1;
    // Ascending in the future, descending in the past: both mean "nearest to now first".
    return aPast ? b.startMs - a.startMs : a.startMs - b.startMs;
  });
}
