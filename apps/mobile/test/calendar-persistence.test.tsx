// @vitest-environment jsdom
/**
 * What survives closing the app (FR-3, NFR-2).
 *
 * `event-editor.test.tsx` proves the edit loop inside one session. This file proves the only
 * thing that made it useful: that a second session opens on the first one's calendar. Every
 * test therefore does its work, unmounts the whole screen, mounts it again, and asserts on what
 * came back — never on the store, and never on what is in storage, because a calendar that
 * writes correctly and reads back nothing is exactly as broken as one that never wrote.
 *
 * The device between the two mounts is `window.localStorage`, which is what AsyncStorage is on
 * the web target this harness runs (`test/setup.ts` empties it between tests). The native
 * targets take AsyncStorage's own native backend behind the same interface — a difference this
 * suite cannot see, and one more line for the P2 device pass (NFR-1).
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarScreen from '../app/(app)/index';
import { EVENTS_KEY, parseStoredEvents } from '../src/event-storage';
import { renderScreenReady } from './screen';
import { seedDemoCalendar } from './fixtures/calendar';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb, the fixture's home zone. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

/** The blocks currently drawn on the board, by their accessible name. */
function blockNames(): string[] {
  return screen
    .queryAllByRole('button')
    .map((node) => node.getAttribute('aria-label') ?? '')
    .filter((label) => / – /.test(label));
}

function titleInput(): HTMLInputElement {
  return screen.getByLabelText('Title') as HTMLInputElement;
}

/** Close the app and open it again. The device keeps whatever the last session left on it. */
async function relaunch() {
  cleanup();
  await renderScreenReady(<CalendarScreen />, DESKTOP);
}

describe('across a relaunch', () => {
  it('opens on an empty calendar the first time a device runs Kairos', async () => {
    expect(localStorage.getItem(EVENTS_KEY)).toBeNull();

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(blockNames()).toHaveLength(0);
  });

  /**
   * The demo calendar used to open on a fresh device and was written to storage by its first
   * edit, so signing in then handed all 46 demo events to the account as though they had been
   * typed — once per phone, which is how an account signed in on two of them had every one twice.
   */
  it('stores only what the person made on a fresh device', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'Dentist' } });
    press('Save');

    const stored = parseStoredEvents(localStorage.getItem(EVENTS_KEY)) ?? [];
    expect(stored.map((event) => event.title)).toEqual(['Dentist']);
  });

  it('keeps an event that was created', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'Dentist' } });
    press('Save');

    await relaunch();

    expect(blockNames().some((name) => name.startsWith('Dentist'))).toBe(true);
  });

  it('keeps a rename, rather than restoring the name it had', async () => {
    seedDemoCalendar();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Coffee with Ana/);
    fireEvent.change(titleInput(), { target: { value: 'Coffee with Ana — moved' } });
    press('Save');

    await relaunch();

    expect(blockNames().some((name) => name.startsWith('Coffee with Ana — moved'))).toBe(true);
    expect(blockNames().some((name) => name.startsWith('Coffee with Ana,'))).toBe(false);
  });

  it('keeps the location and notes the grid never draws', async () => {
    seedDemoCalendar();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Coffee with Ana/);
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Kaffeine' } });
    // On the editor's Notes pop-up (#697).
    press(/^Notes, /);
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), {
      target: { value: 'Bring the book' },
    });
    press('Done');
    press('Save');

    await relaunch();
    press(/^Coffee with Ana/);

    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Kaffeine');
    expect(screen.getByRole('button', { name: 'Notes, Bring the book' })).toBeTruthy();
  });

  /**
   * A deletion is the one edit with nothing left on screen to show it worked, so it is the one
   * most likely to be silently undone on the next launch. It is not: the delete writes the
   * remaining list.
   */
  it('keeps a deleted event deleted', async () => {
    seedDemoCalendar();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Coffee with Ana/);
    press('Delete event');

    await relaunch();

    expect(blockNames().some((name) => name.startsWith('Coffee with Ana'))).toBe(false);
  });

  /**
   * An emptied calendar stays empty. `readEvents` answers `[]` for it, and nothing puts events back.
   */
  it('does not refill a calendar that was emptied', async () => {
    localStorage.setItem(EVENTS_KEY, '[]');

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(blockNames()).toHaveLength(0);
  });

  /**
   * The id counter used to live only in memory, which was correct while the events did too.
   * Restarting it at 1 on a device that already holds `local-1` makes the next save land on top
   * of an unrelated event instead of beside it — silently, and only ever after a relaunch.
   */
  it('does not mint an id a stored event already has', async () => {
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'First' } });
    press('Save');

    await relaunch();
    press('New event');
    fireEvent.change(titleInput(), { target: { value: 'Second' } });
    press('Save');

    expect(blockNames().some((name) => name.startsWith('First'))).toBe(true);
    expect(blockNames().some((name) => name.startsWith('Second'))).toBe(true);
  });
});

describe('alerts across a relaunch (FR-6)', () => {
  it('keeps the alerts the grid never draws', async () => {
    seedDemoCalendar();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Coffee with Ana/);
    press('Alerts, None');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 30 minutes before' }));
    press('Done');
    press('Save');

    await relaunch();
    press(/^Coffee with Ana/);

    expect(screen.getByRole('button', { name: 'Alerts, 30 minutes before' })).toBeTruthy();
  });

  /**
   * The upgrade case, and the one that could have cost somebody their calendar.
   *
   * Every event stored before FR-6 has no `alerts` field. `parseStoredEvents` discards a blob
   * whole when a field is missing — which is right for a `startMs` that arrived as a string and
   * catastrophic for a field this build has only just invented — so a missing `alerts` is read
   * as none rather than as a broken event.
   */
  it('reads a calendar written before alerts existed, instead of throwing it away', async () => {
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([
        {
          id: 'old-1',
          title: 'Written before FR-6',
          startMs: NOW + 3_600_000,
          endMs: NOW + 5_400_000,
          allDay: false,
          colour: '#3B82F6',
          location: '',
          notes: '',
        },
      ]),
    );

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(blockNames().some((name) => name.startsWith('Written before FR-6'))).toBe(true);
    press(/^Written before FR-6/);
    expect(screen.getByRole('button', { name: 'Alerts, None' })).toBeTruthy();
  });

  /**
   * `alarm` (#49) is the second field to arrive after the key was minted, and it takes the same
   * treatment: absent means a notification, which is what every event written before it got.
   * Requiring it would have wiped the calendar of every dogfooding phone at the moment it
   * shipped — the one failure NFR-2 cannot have.
   */
  it('reads an event written before alarms as an ordinary notification', async () => {
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify([
        {
          id: 'old-2',
          title: 'Written before alarms',
          startMs: NOW + 3_600_000,
          endMs: NOW + 5_400_000,
          allDay: false,
          colour: '#3B82F6',
          location: '',
          notes: '',
          alerts: [10],
        },
      ]),
    );

    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Written before alarms/);

    expect(screen.getByRole('button', { name: 'Alerts, 10 minutes before' })).toBeTruthy();
  });

  it('reads an event written before repeating events as one that does not repeat (FR-5)', () => {
    // The third field to arrive after the key was minted, and it takes the same treatment.
    const read = parseStoredEvents(
      JSON.stringify([
        {
          id: 'old-3',
          title: 'Written before Repeat',
          startMs: NOW,
          endMs: NOW + 1_800_000,
          allDay: false,
          colour: '#3B82F6',
          location: '',
          notes: '',
        },
        {
          id: 'new-1',
          title: 'Weekly',
          startMs: NOW,
          endMs: NOW + 1_800_000,
          allDay: false,
          colour: '#3B82F6',
          location: '',
          notes: '',
          rrule: 'FREQ=WEEKLY',
        },
      ]),
    );

    expect(read?.map((event) => event.rrule)).toEqual([null, 'FREQ=WEEKLY']);
  });

  it('keeps the occurrences cancelled one at a time, and reads none where there are none (#116)', () => {
    const base = {
      title: 'Weekly',
      startMs: NOW,
      endMs: NOW + 1_800_000,
      allDay: false,
      colour: '#3B82F6',
      location: '',
      notes: '',
      rrule: 'FREQ=WEEKLY',
    };
    const read = parseStoredEvents(
      JSON.stringify([
        { ...base, id: 'a', exdates: [NOW + 7 * 86_400_000, 'not a time'] },
        { ...base, id: 'b' },
      ]),
    );

    expect(read?.map((event) => event.exdates)).toEqual([[NOW + 7 * 86_400_000], undefined]);
  });

  it('keeps the occurrences changed one at a time, and drops what cannot be one (ADR-008)', () => {
    const base = {
      title: 'Weekly',
      startMs: NOW,
      endMs: NOW + 1_800_000,
      allDay: false,
      colour: '#3B82F6',
      location: '',
      notes: '',
      rrule: 'FREQ=WEEKLY',
    };
    const week = NOW + 7 * 86_400_000;
    const read = parseStoredEvents(
      JSON.stringify([
        {
          ...base,
          id: 'a',
          overrides: [
            { at: week, patch: { title: 'Moved', startMs: week + 3_600_000, alerts: [5, 'x'] } },
            { at: 'not a time', patch: { title: 'Lost' } },
            { at: week + 7 * 86_400_000, patch: { title: 42, notes: 'kept' } },
          ],
        },
        { ...base, id: 'b' },
      ]),
    );

    // A field of the wrong type is dropped from its patch; an unreadable key drops the change.
    expect(read?.map((event) => event.overrides)).toEqual([
      [
        { at: week, patch: { title: 'Moved', startMs: week + 3_600_000, alerts: [5] } },
        { at: week + 7 * 86_400_000, patch: { notes: 'kept' } },
      ],
      undefined,
    ]);
  });

  it('reads an event written before its own colour and tags as its calendar’s colour and none (FR-13)', () => {
    const base = {
      title: 'Exam',
      startMs: NOW,
      endMs: NOW + 1_800_000,
      allDay: false,
      colour: '#3B82F6',
      location: '',
      notes: '',
    };
    const read = parseStoredEvents(
      JSON.stringify([
        { ...base, id: 'old' },
        { ...base, id: 'coloured', ownColour: '#15803D', tags: [' Maths ', 'maths', 7, 'Paper 2'] },
        { ...base, id: 'not a colour', ownColour: 'green', tags: 'Maths' },
      ]),
    );

    // A colour that is not one, and tags that are not a list, are dropped; the event is kept.
    expect(read?.map((event) => [event.ownColour, event.tags])).toEqual([
      [null, []],
      ['#15803D', ['Maths', 'Paper 2']],
      [null, []],
    ]);
  });

  it('keeps an event’s own colour and tags through an edit that does not touch them (FR-13)', async () => {
    // The editor has no control for either yet, so an edit must carry them rather than drop them.
    seedDemoCalendar();
    const stored = parseStoredEvents(localStorage.getItem(EVENTS_KEY)) ?? [];
    localStorage.setItem(
      EVENTS_KEY,
      JSON.stringify(
        stored.map((event) =>
          event.title === 'Coffee with Ana'
            ? { ...event, colour: '#15803D', ownColour: '#15803D', tags: ['Mentoring'] }
            : event,
        ),
      ),
    );
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Coffee with Ana/);
    fireEvent.change(titleInput(), { target: { value: 'Coffee with Ana, moved' } });
    press('Save');

    await relaunch();

    const saved = (parseStoredEvents(localStorage.getItem(EVENTS_KEY)) ?? []).find(
      (event) => event.title === 'Coffee with Ana, moved',
    );
    expect(saved).toMatchObject({ colour: '#15803D', ownColour: '#15803D', tags: ['Mentoring'] });
  });

  it('keeps an alarm across a relaunch, and not merely for the session', async () => {
    // Rendered as a platform that delivers alarms, because that is the only one whose editor
    // draws the switch (#49) — the harness is a browser and answers `false` left to itself.
    seedDemoCalendar();
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, undefined, true);
    press(/^Coffee with Ana/);
    fireEvent.click(screen.getByRole('button', { name: /^Alerts, / }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 10 minutes before' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Alarm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    cleanup();
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, undefined, true);
    press(/^Coffee with Ana/);

    expect(screen.getByRole('button', { name: 'Alerts, Alarm, 10 minutes before' })).toBeTruthy();
  });

  it('keeps that alarm when the same event is edited where alarms do not exist', async () => {
    // The iPhone case, and the reason `canAlarm` hides the control rather than clearing the flag:
    // an event carrying an alarm set on Android must still carry it after being opened, edited
    // and saved on a platform whose editor has no alarm switch at all.
    seedDemoCalendar();
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, undefined, true);
    press(/^Coffee with Ana/);
    fireEvent.click(screen.getByRole('button', { name: /^Alerts, / }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alerts, 10 minutes before' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Alarm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    cleanup();
    await renderScreenReady(<CalendarScreen />, DESKTOP);
    press(/^Coffee with Ana/);
    // No alarm switch here, and the reading does not name one either.
    expect(screen.getByRole('button', { name: 'Alerts, 10 minutes before' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    cleanup();
    await renderScreenReady(<CalendarScreen />, DESKTOP, undefined, undefined, undefined, true);
    press(/^Coffee with Ana/);

    expect(screen.getByRole('button', { name: 'Alerts, Alarm, 10 minutes before' })).toBeTruthy();
  });
});

describe('a device holding something that is not a calendar', () => {
  /**
   * Storage is JSON somebody else's code wrote — an older build, or a hand-edited
   * `localStorage` on the web target. Anything that is not a whole list of events is discarded
   * and the calendar opens empty: a half-read calendar is worse than an empty one, because the
   * half that is missing is invisible.
   */
  it.each([
    ['not JSON at all', '{oh no'],
    ['JSON that is not a list', '{"events":[]}'],
    ['events missing a field the editor needs', '[{"id":"x","title":"x","startMs":1,"endMs":2}]'],
    ['an event whose times arrived as strings', '[{"id":"x","title":"x","startMs":"1"}]'],
  ])('opens empty rather than half-read on %s', async (_name, raw) => {
    localStorage.setItem(EVENTS_KEY, raw);

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(blockNames()).toHaveLength(0);
  });
});
