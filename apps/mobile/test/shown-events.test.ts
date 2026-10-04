/**
 * Which events the views draw once a calendar can be hidden (FR-13).
 *
 * Views and search leave a hidden calendar's events out; the store and the reminder planner keep
 * them, so hiding a calendar never silences an alert (the owner's call, 2026-09-16).
 */
import { describe, expect, it } from 'vitest';
import { overlayToggles, ownEvents, shownEvents, withOverlays } from '../src/calendar-store';
import type { Calendar, StoredEvent } from '../src/calendar-store';

function event(id: string, calendarId?: string): StoredEvent {
  return {
    id,
    ...(calendarId === undefined ? {} : { calendarId }),
    title: id,
    startMs: Date.UTC(2026, 8, 16, 9),
    endMs: Date.UTC(2026, 8, 16, 10),
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
  };
}

function calendar(id: string, visible: boolean): Calendar {
  return { id, name: id, colour: '#3B82F6', visible, writable: true };
}

describe('shownEvents', () => {
  it('leaves out the events of a hidden calendar', () => {
    const events = [event('work-1', 'work'), event('home-1', 'home'), event('work-2', 'work')];

    const shown = shownEvents(events, [calendar('work', false), calendar('home', true)]);

    expect(shown.map((it) => it.id)).toEqual(['home-1']);
  });

  it('draws an event whose calendar has not replicated yet', () => {
    // The same trade `readSyncedEvents` makes: an appointment nobody can see is the worse mistake.
    const shown = shownEvents([event('e1', 'not-here-yet')], [calendar('home', true)]);

    expect(shown.map((it) => it.id)).toEqual(['e1']);
  });

  it('draws a device calendar, whose events belong to no calendar row', () => {
    const events = [event('local-1')];

    expect(shownEvents(events, [])).toBe(events);
  });

  it('hands back the same array when nothing is hidden, so a memo over it holds', () => {
    const events = [event('e1', 'home')];

    expect(shownEvents(events, [calendar('home', true)])).toBe(events);
  });
});

describe('overlays (D-3, #470)', () => {
  const feed: Calendar = {
    ...calendar('school', true),
    name: 'Gimnazija',
    colour: '#0D9488',
    overlay: true,
  };

  it('marks a feed’s events with their overlay, and leaves the person’s own alone', () => {
    const events = withOverlays(
      [event('maths', 'school'), event('standup', 'home')],
      [feed, calendar('home', true)],
    );

    expect(events.map((it) => it.overlay?.name)).toEqual(['Gimnazija', undefined]);
    expect(ownEvents(events).map((it) => it.id)).toEqual(['standup']);
  });

  it('hands back the same arrays when there are no overlays, so a memo over them holds', () => {
    const events = [event('standup', 'home')];

    expect(withOverlays(events, [calendar('home', true)])).toBe(events);
    expect(ownEvents(events)).toBe(events);
  });

  it('offers every overlay on the board, hidden ones too, by name, with a failing feed said', () => {
    const toggles = overlayToggles([
      { ...feed, id: 'rota', name: 'Rota', visible: false },
      { ...feed, feedFailed: true },
      calendar('home', true),
    ]);

    expect(toggles).toEqual([
      { id: 'school', name: 'Gimnazija', colour: '#0D9488', shown: true, failed: true },
      { id: 'rota', name: 'Rota', colour: '#0D9488', shown: false },
    ]);
  });
});
