/**
 * What the event being edited overlaps (FR-2, #165).
 *
 * **The answer comes from `packages/core`'s `detectConflicts`**, which is Dev C's and decides what
 * an overlap is — touching does not count, and an all-day event is never in one (ADR-008). What
 * this file owns is the question: the draft on screen against **the occurrences the board would
 * draw** (`occurrencesIn`), rather than against the stored series.
 *
 * That is the difference `detectSeriesConflicts` cannot make yet. It expands a series itself and
 * says so in its own header: it knows nothing about ADR-008's overrides, so it would report a
 * cancelled week as a clash and miss a week moved on to the hour being edited. `occurrences.ts`
 * already applies both, so the client asks the pair-finder directly with what it has.
 *
 * **An event never clashes with itself.** Every occurrence of the series being edited is left out,
 * including the one the sheet was opened on — which is still stored at its old time while the
 * times are being changed, and would otherwise be reported as an overlap with the very edit being
 * made. The cost is that moving one week of a series on top of another week of the same series is
 * not reported; the sheet cannot tell which occurrence it holds, and a false clash on every edit
 * is the worse of the two.
 */
import { detectConflicts } from '@kairos/core';
import type { Clash, EventDraft } from '@kairos/ui';
import { occurrencesIn } from './occurrences';
import { occurrenceOf } from './occurrences';
import type { StoredEvent } from './calendar-store';

/**
 * The events `draft` overlaps, nearest first — what the editor's strip says.
 *
 * `events` is the board's own list, so a hidden calendar's events are not reported: hiding a
 * calendar takes it out of the views and search, and a strip naming an event the reader cannot see
 * would be the one place it came back.
 */
export function clashesWith(
  draft: EventDraft,
  events: readonly StoredEvent[],
  timeZone: string,
): Clash[] {
  // An all-day event is in no conflict at all (ADR-008 decision 2 leaves it to free/busy), so
  // there is nothing to ask about one — and nothing to ask it against.
  if (draft.allDay || draft.endMs <= draft.startMs) return [];

  const others = occurrencesIn(events, draft.startMs, draft.endMs, timeZone).filter(
    (event) => seriesIdOf(event.id) !== draft.id,
  );
  const byId = new Map(others.map((event) => [event.id, event]));
  const DRAFT = '';

  return detectConflicts([
    { id: DRAFT, startMs: draft.startMs, endMs: draft.endMs, allDay: false, busyStatus: 'busy' },
    ...others.map((event) => ({
      id: event.id,
      startMs: event.startMs,
      endMs: event.endMs,
      allDay: event.allDay,
      busyStatus: 'busy' as const,
    })),
  ])
    .filter((conflict) => conflict.eventA === DRAFT || conflict.eventB === DRAFT)
    .map((conflict) => byId.get(conflict.eventA === DRAFT ? conflict.eventB : conflict.eventA))
    .filter((event): event is StoredEvent => event !== undefined)
    .map((event) => ({ title: event.title, startMs: event.startMs, endMs: event.endMs }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

/** The series an occurrence belongs to, or the event's own id. */
function seriesIdOf(id: string): string {
  return occurrenceOf(id)?.seriesId ?? id;
}
