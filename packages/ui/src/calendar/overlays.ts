/**
 * Overlays (D-3, #470): somebody else's schedule laid over your own — a school timetable, a
 * rota, the holidays. Context, not commitment.
 *
 * An overlay is a **subscribed feed**: a read-only calendar with its own colour, shown or hidden
 * like any calendar (owner, 2026-10-04). Nothing new is stored; the app marks an event with the
 * overlay it came from, and the views draw it as a track rather than as one of the person's own
 * members. View logic, like the builders that use it — no zone questions are asked here.
 */
import type { GridEvent } from './month-grid';

/** The schedule an event belongs to, when it is not the person's own. */
export interface Overlay {
  /** The calendar's id. */
  id: string;
  /** The person's name for it — `Gimnazija`, `Holidays`. Said wherever the track is. */
  name: string;
  /** Its calendar's colour, drawn as a mark and never as a ground (The Borrowed Colour Rule). */
  colour: string;
}

/**
 * One overlay's events on one day, summarised: what a month cell and an agenda day draw instead
 * of every lesson, because a school feed would otherwise fill each weekday with seven of them and
 * push the person's own bookings behind `+N more`.
 */
export interface OverlayDay<T extends GridEvent = GridEvent> {
  overlay: Overlay;
  /** The day's events from it, in the day's order. Never empty. */
  events: T[];
}

/** One order for overlays everywhere, so a track keeps its place from day to day: by name, then id. */
export function compareOverlays(a: Overlay, b: Overlay): number {
  const byName = a.name.localeCompare(b.name);
  return byName !== 0 ? byName : a.id.localeCompare(b.id);
}

/**
 * Split a day's events into the person's own and the overlays', each overlay's kept together.
 *
 * The input order is kept within each part, so a caller that sorted the day has its own events
 * and each overlay's events still sorted.
 */
export function splitOverlays<T extends GridEvent>(
  events: readonly T[],
): { own: T[]; overlays: OverlayDay<T>[] } {
  const own: T[] = [];
  const byId = new Map<string, OverlayDay<T>>();
  for (const event of events) {
    if (event.overlay === undefined) {
      own.push(event);
      continue;
    }
    const day = byId.get(event.overlay.id);
    if (day === undefined) byId.set(event.overlay.id, { overlay: event.overlay, events: [event] });
    else day.events.push(event);
  }
  return {
    own,
    overlays: [...byId.values()].sort((a, b) => compareOverlays(a.overlay, b.overlay)),
  };
}

/**
 * What a summary line reads: the event's own title when the overlay has one thing that day (a
 * holiday is `Christmas Day`, not `Holidays 1`), and the overlay's name when it has several.
 */
export function overlayDayTitle(day: OverlayDay): string {
  return day.events.length === 1 ? (day.events[0] as GridEvent).title : day.overlay.name;
}

/** The summary's name for a screen reader: the overlay, then what it holds that day. */
export function overlayDayLabel(day: OverlayDay): string {
  const count = day.events.length;
  return count === 1
    ? `${day.overlay.name}: ${(day.events[0] as GridEvent).title}`
    : `${day.overlay.name}: ${count} events`;
}
