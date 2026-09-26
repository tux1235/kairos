/**
 * A repeating event, drawn as its occurrences (FR-5, #115).
 *
 * The expansion itself is `packages/core`'s and is covered there by the golden files (NFR-3).
 * What is tested here is the part this client owns: which window is expanded, what an
 * occurrence is called so the board can tell it from its series, how an all-day occurrence
 * keeps a whole local day across a DST change, and how an edit made on one occurrence moves the
 * series it belongs to.
 */
import { describe, expect, it } from 'vitest';
import { draftFromEvent } from '@kairos/ui';
import {
  nextOccurrence,
  occurrenceOf,
  occurrenceScopes,
  occurrencesIn,
  openEvent,
  planDelete,
  planSave,
  seriesDraft,
} from '../src/occurrences';
import type { StoredEvent } from '../src/calendar-store';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Monday 19 October 2026, 09:00 in Zagreb (CEST, +2). The clocks go back on Sunday the 25th. */
const MON_19_OCT_0900 = Date.UTC(2026, 9, 19, 7);

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'standup',
    title: 'Standup',
    startMs: MON_19_OCT_0900,
    endMs: MON_19_OCT_0900 + HOUR / 4,
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
    ...overrides,
  };
}

describe('occurrencesIn', () => {
  it('passes an event that does not repeat through untouched', () => {
    const single = event();

    expect(occurrencesIn([single], 0, Date.UTC(2030, 0, 1), ZAGREB)).toEqual([single]);
  });

  it('draws a weekly event once a week, at the same wall-clock time across the DST change', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });

    const drawn = occurrencesIn([weekly], MON_19_OCT_0900, MON_19_OCT_0900 + 21 * DAY, ZAGREB);

    expect(drawn.map((it) => it.startMs)).toEqual([
      Date.UTC(2026, 9, 19, 7), // 09:00 CEST
      Date.UTC(2026, 9, 26, 8), // 09:00 CET — an hour later in UTC, the same on the wall
      Date.UTC(2026, 10, 2, 8),
    ]);
    // Every occurrence keeps the series' length and everything else about it.
    for (const it of drawn) {
      expect(it.endMs - it.startMs).toBe(HOUR / 4);
      expect(it.title).toBe('Standup');
      expect(it.rrule).toBe('FREQ=WEEKLY');
    }
  });

  it('names each occurrence apart from its series and from the others', () => {
    const drawn = occurrencesIn(
      [event({ rrule: 'FREQ=DAILY' })],
      MON_19_OCT_0900,
      MON_19_OCT_0900 + 3 * DAY,
      ZAGREB,
    );

    const ids = drawn.map((it) => it.id);
    expect(new Set(ids).size).toBe(3);
    for (const it of drawn) {
      expect(occurrenceOf(it.id)).toEqual({ seriesId: 'standup', startMs: it.startMs });
    }
  });

  it('reads a plain event id as no occurrence', () => {
    expect(occurrenceOf('standup')).toBeNull();
    expect(occurrenceOf('00000000-0000-4000-8000-000000000202')).toBeNull();
  });

  it('never throws on a rule with no end: the window bounds it', () => {
    const forever = event({ rrule: 'FREQ=DAILY' });
    const from = Date.UTC(2027, 0, 1);

    const drawn = occurrencesIn([forever], from, from + 7 * DAY, ZAGREB);

    expect(drawn).toHaveLength(7);
  });

  it('includes an occurrence that started before the window and is still running', () => {
    // A three-hour overnight block that begins at 23:00 the night before the window opens.
    const overnight = event({
      startMs: Date.UTC(2026, 9, 18, 21),
      endMs: Date.UTC(2026, 9, 19, 0),
      rrule: 'FREQ=DAILY',
    });

    const drawn = occurrencesIn(
      [overnight],
      Date.UTC(2026, 9, 19, 22),
      Date.UTC(2026, 9, 20, 22),
      ZAGREB,
    );

    expect(drawn.map((it) => it.startMs)).toEqual([
      Date.UTC(2026, 9, 19, 21),
      Date.UTC(2026, 9, 20, 21),
    ]);
  });

  it('draws nothing of a series that starts after the window', () => {
    expect(occurrencesIn([event({ rrule: 'FREQ=WEEKLY' })], 0, MON_19_OCT_0900, ZAGREB)).toEqual(
      [],
    );
  });

  it('honours the rule as written, not only the presets', () => {
    const drawn = occurrencesIn(
      [event({ rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3' })],
      MON_19_OCT_0900,
      MON_19_OCT_0900 + 30 * DAY,
      ZAGREB,
    );

    expect(drawn.map((it) => it.startMs)).toEqual([
      Date.UTC(2026, 9, 19, 7),
      Date.UTC(2026, 9, 21, 7),
      Date.UTC(2026, 9, 26, 8),
    ]);
  });

  it('keeps an all-day occurrence a whole local day, 25 hours on the day the clocks go back', () => {
    const allDay = event({
      startMs: Date.UTC(2026, 9, 23, 22), // Sat 24 Oct, local midnight
      endMs: Date.UTC(2026, 9, 24, 22),
      allDay: true,
      rrule: 'FREQ=DAILY',
    });

    const drawn = occurrencesIn(
      [allDay],
      Date.UTC(2026, 9, 23, 22),
      Date.UTC(2026, 9, 26, 23),
      ZAGREB,
    );

    expect(drawn.map((it) => [it.startMs, it.endMs])).toEqual([
      [Date.UTC(2026, 9, 23, 22), Date.UTC(2026, 9, 24, 22)],
      [Date.UTC(2026, 9, 24, 22), Date.UTC(2026, 9, 25, 23)],
      [Date.UTC(2026, 9, 25, 23), Date.UTC(2026, 9, 26, 23)],
    ]);
  });

  it('leaves out an occurrence that was cancelled, and only that one (#116)', () => {
    const second = Date.UTC(2026, 9, 26, 8); // Mon 26 Oct, 09:00 CET — after the clocks went back
    const weekly = event({ rrule: 'FREQ=WEEKLY', exdates: [second] });

    const drawn = occurrencesIn([weekly], MON_19_OCT_0900, MON_19_OCT_0900 + 21 * DAY, ZAGREB);

    expect(drawn.map((it) => it.startMs)).toEqual([MON_19_OCT_0900, Date.UTC(2026, 10, 2, 8)]);
  });

  describe('an occurrence changed on its own (ADR-008 decision 3)', () => {
    const second = Date.UTC(2026, 9, 26, 8); // Mon 26 Oct, 09:00 CET
    const window = [MON_19_OCT_0900, MON_19_OCT_0900 + 21 * DAY] as const;

    it('is drawn with its changes, and inherits everything else from the series', () => {
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        location: 'Room 4',
        overrides: [{ at: second, patch: { title: 'Standup, short', endMs: second + HOUR / 12 } }],
      });

      const drawn = occurrencesIn([weekly], ...window, ZAGREB);

      expect(drawn[1]).toMatchObject({
        // Still named for the occurrence it replaces, so opening it finds its series.
        id: `standup@${second}`,
        title: 'Standup, short',
        startMs: second,
        endMs: second + HOUR / 12,
        location: 'Room 4',
      });
      expect(drawn[0]?.title).toBe('Standup');
    });

    it('is drawn where it was moved to, in order, and not where it was', () => {
      const thursday = second + 3 * DAY;
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: second, patch: { startMs: thursday, endMs: thursday + HOUR / 4 } }],
      });

      const drawn = occurrencesIn([weekly], ...window, ZAGREB);

      expect(drawn.map((it) => it.startMs)).toEqual([
        MON_19_OCT_0900,
        thursday,
        Date.UTC(2026, 10, 2, 8),
      ]);
    });

    it('is drawn in a window its series would not reach, once moved into it', () => {
      // Monday's occurrence moved to Wednesday; the window is Tuesday to Thursday.
      const wednesday = second + 2 * DAY;
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: second, patch: { startMs: wednesday, endMs: wednesday + HOUR / 4 } }],
      });

      const drawn = occurrencesIn([weekly], second + DAY, second + 3 * DAY, ZAGREB);

      expect(drawn.map((it) => it.id)).toEqual([`standup@${second}`]);
      expect(drawn[0]?.startMs).toBe(wednesday);
    });

    it('is not drawn in the window it was moved out of', () => {
      const wednesday = second + 2 * DAY;
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: second, patch: { startMs: wednesday, endMs: wednesday + HOUR / 4 } }],
      });

      expect(occurrencesIn([weekly], second, second + DAY, ZAGREB)).toEqual([]);
    });

    it('is ignored when it names no occurrence the rule makes', () => {
      // A Tuesday is not a weekly-on-Monday occurrence; drawing it would invent an appointment.
      const tuesday = second + DAY;
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: tuesday, patch: { title: 'Nothing' } }],
      });

      const drawn = occurrencesIn([weekly], ...window, ZAGREB);

      expect(drawn.map((it) => it.title)).toEqual(['Standup', 'Standup', 'Standup']);
    });
  });

  it('draws a rule the engine cannot read as the event it was stored as, rather than dropping it', () => {
    // FREQ=HOURLY is refused by `parseRRule`. Hiding the appointment would be the worse failure.
    const unreadable = event({ rrule: 'FREQ=HOURLY' });

    expect(occurrencesIn([unreadable], 0, Date.UTC(2030, 0, 1), ZAGREB)).toEqual([unreadable]);
  });
});

describe('nextOccurrence', () => {
  it('is the event itself when it does not repeat', () => {
    const single = event();

    expect(nextOccurrence(single, Date.UTC(2027, 0, 1), ZAGREB)).toBe(single);
  });

  it('is the first occurrence still to come, for search to list', () => {
    const now = Date.UTC(2026, 10, 4, 12); // Wednesday 4 November

    const next = nextOccurrence(event({ rrule: 'FREQ=WEEKLY' }), now, ZAGREB);

    expect(next.startMs).toBe(Date.UTC(2026, 10, 9, 8));
    expect(occurrenceOf(next.id)?.seriesId).toBe('standup');
  });

  it('skips a cancelled occurrence', () => {
    const now = Date.UTC(2026, 10, 4, 12);
    const next = nextOccurrence(
      event({ rrule: 'FREQ=WEEKLY', exdates: [Date.UTC(2026, 10, 9, 8)] }),
      now,
      ZAGREB,
    );

    expect(next.startMs).toBe(Date.UTC(2026, 10, 16, 8));
  });

  it('is the occurrence as it was changed on its own, for search to list', () => {
    const now = Date.UTC(2026, 10, 4, 12);
    const at = Date.UTC(2026, 10, 9, 8);
    const next = nextOccurrence(
      event({ rrule: 'FREQ=WEEKLY', overrides: [{ at, patch: { title: 'Standup, remote' } }] }),
      now,
      ZAGREB,
    );

    expect(next).toMatchObject({ startMs: at, title: 'Standup, remote' });
  });

  it('is the series as stored once every occurrence is over', () => {
    const ended = event({ rrule: 'FREQ=DAILY;COUNT=2' });

    expect(nextOccurrence(ended, Date.UTC(2027, 0, 1), ZAGREB)).toBe(ended);
  });
});

describe('openEvent', () => {
  it('opens an occurrence changed on its own with its own fields, not the series’', () => {
    // The grid draws only title and times, so the rest is looked up — on the occurrence.
    const at = Date.UTC(2026, 9, 26, 8);
    const series = event({
      rrule: 'FREQ=WEEKLY',
      location: 'Room 4',
      alerts: [10],
      overrides: [{ at, patch: { location: 'Online', notes: 'link in chat', alerts: [5] } }],
    });
    const [tapped] = occurrencesIn([series], at, at + DAY, ZAGREB);

    const opened = openEvent(tapped!, (id) => (id === series.id ? series : undefined));

    expect(opened.occurrenceStartMs).toBe(at);
    expect(opened.draft).toMatchObject({
      id: 'standup',
      location: 'Online',
      notes: 'link in chat',
      alerts: [5],
    });
  });

  it('opens an occurrence with its series’ own colour and tags (FR-13)', () => {
    const at = Date.UTC(2026, 9, 26, 8);
    const series = event({ rrule: 'FREQ=WEEKLY', ownColour: '#15803D', tags: ['Team'] });
    const [tapped] = occurrencesIn([series], at, at + DAY, ZAGREB);

    const opened = openEvent(tapped!, (id) => (id === series.id ? series : undefined));

    expect(opened.draft).toMatchObject({ ownColour: '#15803D', tags: ['Team'] });
  });

  it('opens an occurrence with its series’ invitees (FR-8, #308)', () => {
    const at = Date.UTC(2026, 9, 26, 8);
    const invitees = [{ email: 'ana@example.com', rsvp: 'accepted' as const }];
    const series = event({ rrule: 'FREQ=WEEKLY', invitees });
    const [tapped] = occurrencesIn([series], at, at + DAY, ZAGREB);

    const opened = openEvent(tapped!, (id) => (id === series.id ? series : undefined));

    expect(opened.draft.invitees).toEqual(invitees);
  });
});

describe('seriesDraft — an edit made on one occurrence', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY' });
  const third = Date.UTC(2026, 10, 2, 8); // Mon 2 Nov, 09:00 CET

  function opened(startMs: number) {
    return draftFromEvent(
      { ...weekly, startMs, endMs: startMs + HOUR / 4 },
      '',
      '',
      [],
      false,
      weekly.rrule,
    );
  }

  it('saves nothing new about the time when only the title changed', () => {
    const edited = { ...opened(third), id: 'standup', title: 'Team standup' };

    const saved = seriesDraft(edited, third, weekly);

    expect(saved.startMs).toBe(weekly.startMs);
    expect(saved.endMs).toBe(weekly.endMs);
    expect(saved.title).toBe('Team standup');
  });

  it('moves the whole series by what the occurrence was moved by', () => {
    const edited = {
      ...opened(third),
      id: 'standup',
      startMs: third + HOUR,
      endMs: third + 1.5 * HOUR,
    };

    const saved = seriesDraft(edited, third, weekly);

    expect(saved.startMs).toBe(weekly.startMs + HOUR);
    expect(saved.endMs - saved.startMs).toBe(HOUR / 2);
  });

  it('saves the event where it was shown once it stops repeating', () => {
    const edited = { ...opened(third), id: 'standup', rrule: null };

    const saved = seriesDraft(edited, third, weekly);

    expect(saved.startMs).toBe(third);
    expect(saved.rrule).toBeNull();
  });
});

/**
 * Which occurrences an edit or a delete applies to (#116).
 *
 * The weekly standup runs Mondays at 09:00 in Zagreb from 19 October, and the clocks go back on
 * the 25th — so every split below falls either side of a DST change, where an occurrence's UTC
 * instant moves by an hour and its wall-clock time must not.
 */
describe('editing or deleting one occurrence', () => {
  const MON_26_OCT = Date.UTC(2026, 9, 26, 8); // 09:00 CET
  const MON_2_NOV = Date.UTC(2026, 10, 2, 8);
  const MON_9_NOV = Date.UTC(2026, 10, 9, 8);
  const WINDOW_END = MON_19_OCT_0900 + 28 * DAY;

  function openedOn(series: StoredEvent, startMs: number, changes: Partial<StoredEvent> = {}) {
    const shown = { ...series, startMs, endMs: startMs + HOUR / 4, ...changes };
    return {
      draft: draftFromEvent(
        { ...shown, id: series.id },
        shown.location,
        shown.notes,
        shown.alerts,
        shown.alarm,
        shown.rrule,
        shown.ownColour,
        shown.tags,
      ),
      occurrenceStartMs: startMs,
    };
  }

  /** The store as it would stand after a plan was applied to it. */
  function applied(stored: StoredEvent[], plan: ReturnType<typeof planSave>): StoredEvent[] {
    let next = stored.filter((it) => !plan.removes.includes(it.id));
    plan.saves.forEach(({ draft, exdates, overrides }, index) => {
      const id = draft.id ?? `new-${index}`;
      const existing = next.find((it) => it.id === id);
      const saved: StoredEvent = {
        ...draft,
        id,
        calendarId: draft.calendarId ?? undefined,
        exdates: exdates ?? existing?.exdates ?? [],
        overrides: overrides ?? existing?.overrides ?? [],
      };
      next =
        existing === undefined ? [...next, saved] : next.map((it) => (it.id === id ? saved : it));
    });
    return next;
  }

  function starts(events: StoredEvent[]): number[] {
    return occurrencesIn(events, MON_19_OCT_0900, WINDOW_END, ZAGREB)
      .map((it) => it.startMs)
      .sort((a, b) => a - b);
  }

  describe('occurrenceScopes', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });
    const find = (id: string) => (id === weekly.id ? weekly : undefined);

    it('offers all three on a later occurrence', () => {
      const opened = openedOn(weekly, MON_2_NOV);

      expect(occurrenceScopes(opened, opened.draft, find, ZAGREB)).toEqual({
        save: ['this', 'following', 'all'],
        remove: ['this', 'following', 'all'],
      });
    });

    it('does not offer "this and following" on the first, where it means all of them', () => {
      const opened = openedOn(weekly, MON_19_OCT_0900);

      expect(occurrenceScopes(opened, opened.draft, find, ZAGREB)).toEqual({
        save: ['this', 'all'],
        remove: ['this', 'all'],
      });
    });

    it('does not offer "this event" for a change to how it repeats', () => {
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, rrule: 'FREQ=DAILY' };

      expect(occurrenceScopes(opened, edited, find, ZAGREB).save).toEqual(['following', 'all']);
    });

    it('does not ask about a change to only the colour or tags, which belong to the series (ADR-010)', () => {
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, ownColour: '#15803D', tags: ['Team'] };

      expect(occurrenceScopes(opened, edited, find, ZAGREB)).toEqual({
        save: ['all'],
        remove: ['this', 'following', 'all'],
      });
    });

    it('does not ask about a change to only who is invited, which belongs to the series (#308)', () => {
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = {
        ...opened.draft,
        invitees: [{ email: 'ana@example.com', rsvp: 'needs_action' as const }],
      };

      expect(occurrenceScopes(opened, edited, find, ZAGREB).save).toEqual(['all']);
    });

    it('still asks when the colour changed along with something that is the week’s own', () => {
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, ownColour: '#15803D', title: 'Standup, late' };

      expect(occurrenceScopes(opened, edited, find, ZAGREB).save).toEqual([
        'this',
        'following',
        'all',
      ]);
    });

    it('has nothing to ask about an event that does not repeat', () => {
      const single = event();
      const opened = { draft: draftFromEvent(single), occurrenceStartMs: null };

      expect(occurrenceScopes(opened, opened.draft, () => single, ZAGREB)).toEqual({
        save: ['all'],
        remove: ['all'],
      });
    });
  });

  describe('saving', () => {
    it('"this event" saves what changed as an override on the series, and nothing else (ADR-008)', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY' });
      const opened = openedOn(weekly, MON_26_OCT);
      const edited = {
        ...opened.draft,
        title: 'Standup, late',
        startMs: MON_26_OCT + HOUR,
        endMs: MON_26_OCT + 1.25 * HOUR,
      };

      const plan = planSave({ ...opened, draft: edited }, 'this', () => weekly, ZAGREB);

      // One save, of the series as stored: no cancellation and no event of its own, so deleting
      // the series takes this week with it.
      expect(plan.removes).toEqual([]);
      expect(plan.saves).toHaveLength(1);
      expect(plan.saves[0]).toMatchObject({
        draft: { id: 'standup', title: 'Standup', startMs: MON_19_OCT_0900, rrule: 'FREQ=WEEKLY' },
        overrides: [
          {
            at: MON_26_OCT,
            patch: {
              title: 'Standup, late',
              startMs: MON_26_OCT + HOUR,
              endMs: MON_26_OCT + 1.25 * HOUR,
            },
          },
        ],
      });
      expect(plan.saves[0]?.exdates).toBeUndefined();
      // Only the 26th moved, and every other Monday stayed at 09:00 on the wall.
      expect(starts(applied([weekly], plan))).toEqual([
        MON_19_OCT_0900,
        MON_26_OCT + HOUR,
        MON_2_NOV,
        MON_9_NOV,
      ]);
    });

    it('"this event" again on a changed week replaces its change, and leaves other weeks alone', () => {
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [
          { at: MON_26_OCT, patch: { title: 'Standup, late' } },
          { at: MON_9_NOV, patch: { location: 'Room 9' } },
        ],
      });
      const opened = openedOn(weekly, MON_26_OCT, { title: 'Standup, late' });
      const edited = { ...opened.draft, title: 'Standup', notes: 'agenda first' };

      const plan = planSave({ ...opened, draft: edited }, 'this', () => weekly, ZAGREB);

      // The title is back to the series', so it is inherited again rather than stored twice.
      expect(plan.saves[0]?.overrides).toEqual([
        { at: MON_9_NOV, patch: { location: 'Room 9' } },
        { at: MON_26_OCT, patch: { notes: 'agenda first' } },
      ]);
    });

    it('"this event" that puts a week back as it was removes its override', () => {
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: MON_26_OCT, patch: { title: 'Standup, late' } }],
      });
      const opened = openedOn(weekly, MON_26_OCT, { title: 'Standup, late' });

      const plan = planSave(
        { ...opened, draft: { ...opened.draft, title: 'Standup' } },
        'this',
        () => weekly,
        ZAGREB,
      );

      // An empty override is one `0005` refuses, and it would mean nothing anyway.
      expect(plan.saves[0]?.overrides).toEqual([]);
    });

    it('"this event" puts a new colour or tags on the series, which they belong to (ADR-010)', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY', tags: ['Team'] });
      const opened = openedOn(weekly, MON_26_OCT);
      const edited = { ...opened.draft, ownColour: '#15803D', tags: ['Team', 'Online'] };

      const plan = planSave({ ...opened, draft: edited }, 'this', () => weekly, ZAGREB);

      expect(plan.saves).toHaveLength(1);
      expect(plan.saves[0]?.draft).toMatchObject({
        id: 'standup',
        ownColour: '#15803D',
        tags: ['Team', 'Online'],
      });
      // Neither is an override field, so the week itself is not changed.
      expect(plan.saves[0]?.overrides).toEqual([]);
    });

    it('"this event" puts who is invited on the series, which invites them to every week (#308)', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY' });
      const opened = openedOn(weekly, MON_26_OCT);
      const invitees = [{ email: 'ana@example.com', rsvp: 'needs_action' as const }];
      const edited = { ...opened.draft, title: 'Standup, late', invitees };

      const plan = planSave({ ...opened, draft: edited }, 'this', () => weekly, ZAGREB);

      expect(plan.saves[0]?.draft).toMatchObject({ id: 'standup', invitees });
    });

    it('"this event" keeps the series’ colour and tags when the edit is to something else', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY', ownColour: '#15803D', tags: ['Team'] });
      const opened = openedOn(weekly, MON_26_OCT);

      const plan = planSave(
        { ...opened, draft: { ...opened.draft, title: 'Standup, late' } },
        'this',
        () => weekly,
        ZAGREB,
      );

      expect(plan.saves[0]?.draft).toMatchObject({ ownColour: '#15803D', tags: ['Team'] });
    });

    it('"this and following" gives the new colour to the new series, and the old keeps its own', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY', ownColour: '#15803D', tags: ['Team'] });
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, ownColour: null, tags: [] };

      const plan = planSave({ ...opened, draft: edited }, 'following', () => weekly, ZAGREB);

      expect(plan.saves[0]?.draft).toMatchObject({ ownColour: '#15803D', tags: ['Team'] });
      expect(plan.saves[1]?.draft).toMatchObject({ ownColour: null, tags: [] });
    });

    it('"this and following" ends the series before the occurrence and starts a new one from it', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY' });
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, startMs: MON_2_NOV + HOUR, endMs: MON_2_NOV + 1.25 * HOUR };

      const plan = planSave({ ...opened, draft: edited }, 'following', () => weekly, ZAGREB);

      expect(plan.saves[0]?.draft).toMatchObject({
        id: 'standup',
        startMs: MON_19_OCT_0900,
        rrule: 'FREQ=WEEKLY;UNTIL=20261102T075959Z',
      });
      expect(plan.saves[1]?.draft).toMatchObject({
        id: null,
        startMs: MON_2_NOV + HOUR,
        rrule: 'FREQ=WEEKLY',
      });
      // Weeks one and two unchanged — including the one after the clocks went back — and the
      // third on at 10:00.
      expect(starts(applied([weekly], plan))).toEqual([
        MON_19_OCT_0900,
        MON_26_OCT,
        MON_2_NOV + HOUR,
        MON_9_NOV + HOUR,
      ]);
    });

    it('"this and following" shares a COUNT between the two series', () => {
      const counted = event({ rrule: 'FREQ=WEEKLY;COUNT=4' });
      const opened = openedOn(counted, MON_2_NOV);

      const plan = planSave(opened, 'following', () => counted, ZAGREB);

      expect(plan.saves[0]?.draft.rrule).toBe('FREQ=WEEKLY;UNTIL=20261102T075959Z');
      expect(plan.saves[1]?.draft.rrule).toBe('FREQ=WEEKLY;COUNT=2');
      expect(starts(applied([counted], plan))).toEqual([
        MON_19_OCT_0900,
        MON_26_OCT,
        MON_2_NOV,
        MON_9_NOV,
      ]);
    });

    it('"this and following" takes the cancellations after the split to the new series, moved with it', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY', exdates: [MON_26_OCT, MON_9_NOV] });
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, startMs: MON_2_NOV + HOUR, endMs: MON_2_NOV + 1.25 * HOUR };

      const plan = planSave({ ...opened, draft: edited }, 'following', () => weekly, ZAGREB);

      expect(plan.saves[0]?.exdates).toEqual([MON_26_OCT]);
      expect(plan.saves[1]?.exdates).toEqual([MON_9_NOV + HOUR]);
      expect(starts(applied([weekly], plan))).toEqual([MON_19_OCT_0900, MON_2_NOV + HOUR]);
    });

    it('"all events" moves the series, and its cancellations with it', () => {
      const weekly = event({ rrule: 'FREQ=WEEKLY', exdates: [MON_26_OCT] });
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, startMs: MON_2_NOV + HOUR, endMs: MON_2_NOV + 1.25 * HOUR };

      const plan = planSave({ ...opened, draft: edited }, 'all', () => weekly, ZAGREB);

      expect(plan.saves).toEqual([
        { draft: seriesDraft(edited, MON_2_NOV, weekly), exdates: [MON_26_OCT + HOUR] },
      ]);
      expect(starts(applied([weekly], plan))).toEqual([
        MON_19_OCT_0900 + HOUR,
        MON_2_NOV + HOUR,
        MON_9_NOV + HOUR,
      ]);
    });

    it('"all events" from an occurrence moved on its own moves the series by the edit alone', () => {
      // 2 Nov was moved to Wednesday on another device. Renaming it for all events must not drag
      // every week two days along with it.
      const wednesday = MON_2_NOV + 2 * DAY;
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: MON_2_NOV, patch: { startMs: wednesday, endMs: wednesday + HOUR / 4 } }],
      });
      const opened = openedOn(weekly, MON_2_NOV, {
        startMs: wednesday,
        endMs: wednesday + HOUR / 4,
      });
      const edited = { ...opened.draft, title: 'Standup, renamed' };

      const plan = planSave({ ...opened, draft: edited }, 'all', () => weekly, ZAGREB);

      expect(plan.saves[0]?.draft).toMatchObject({
        title: 'Standup, renamed',
        startMs: MON_19_OCT_0900,
        endMs: MON_19_OCT_0900 + HOUR / 4,
      });
    });

    it('"this and following" from an occurrence moved on its own starts the new series on the rule', () => {
      const wednesday = MON_2_NOV + 2 * DAY;
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: MON_2_NOV, patch: { startMs: wednesday, endMs: wednesday + HOUR / 4 } }],
      });
      const opened = openedOn(weekly, MON_2_NOV, {
        startMs: wednesday,
        endMs: wednesday + HOUR / 4,
      });
      const edited = { ...opened.draft, startMs: wednesday + HOUR, endMs: wednesday + 1.25 * HOUR };

      const plan = planSave({ ...opened, draft: edited }, 'following', () => weekly, ZAGREB);

      // Mondays, an hour later — what the edit did — not Wednesdays.
      expect(plan.saves[1]?.draft).toMatchObject({
        startMs: MON_2_NOV + HOUR,
        endMs: MON_2_NOV + 1.25 * HOUR,
      });
    });

    it('"this and following" takes the changed weeks after the split to the new series', () => {
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [
          { at: MON_26_OCT, patch: { title: 'Before' } },
          { at: MON_2_NOV, patch: { title: 'The one opened' } },
          { at: MON_9_NOV, patch: { title: 'After' } },
        ],
      });
      const opened = openedOn(weekly, MON_2_NOV, { title: 'The one opened' });
      const edited = { ...opened.draft, startMs: MON_2_NOV + HOUR, endMs: MON_2_NOV + 1.25 * HOUR };

      const plan = planSave({ ...opened, draft: edited }, 'following', () => weekly, ZAGREB);

      expect(plan.saves[0]?.overrides).toEqual([{ at: MON_26_OCT, patch: { title: 'Before' } }]);
      // Keyed where the new series puts that week; the opened week's own change is the edit now.
      expect(plan.saves[1]?.overrides).toEqual([
        { at: MON_9_NOV + HOUR, patch: { title: 'After' } },
      ]);
    });

    it('"all events" moves each changed week’s key with the series, so it still matches', () => {
      const weekly = event({
        rrule: 'FREQ=WEEKLY',
        overrides: [{ at: MON_26_OCT, patch: { title: 'Standup, late' } }],
      });
      const opened = openedOn(weekly, MON_2_NOV);
      const edited = { ...opened.draft, startMs: MON_2_NOV + HOUR, endMs: MON_2_NOV + 1.25 * HOUR };

      const plan = planSave({ ...opened, draft: edited }, 'all', () => weekly, ZAGREB);

      expect(plan.saves[0]?.overrides).toEqual([
        { at: MON_26_OCT + HOUR, patch: { title: 'Standup, late' } },
      ]);
      const drawn = occurrencesIn(applied([weekly], plan), MON_19_OCT_0900, WINDOW_END, ZAGREB);
      expect(drawn.map((it) => it.title)).toEqual([
        'Standup',
        'Standup, late',
        'Standup',
        'Standup',
      ]);
    });

    it('saves an event that does not repeat as it is', () => {
      const single = event();
      const opened = {
        draft: { ...draftFromEvent(single), title: 'Retro' },
        occurrenceStartMs: null,
      };

      expect(planSave(opened, 'all', () => single, ZAGREB)).toEqual({
        saves: [{ draft: opened.draft }],
        removes: [],
      });
    });
  });

  describe('deleting', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });

    it('"this event" cancels only that occurrence', () => {
      const plan = planDelete(openedOn(weekly, MON_26_OCT), 'this', () => weekly);

      expect(plan.removes).toEqual([]);
      expect(starts(applied([weekly], plan))).toEqual([MON_19_OCT_0900, MON_2_NOV, MON_9_NOV]);
    });

    it('"this event" on a changed week cancels it and drops its change', () => {
      // `0005`: a row is cancelled or changed, never both.
      const changed = { ...weekly, overrides: [{ at: MON_26_OCT, patch: { title: 'Late' } }] };

      const plan = planDelete(openedOn(changed, MON_26_OCT), 'this', () => changed);

      expect(plan.saves[0]).toMatchObject({ exdates: [MON_26_OCT], overrides: [] });
    });

    it('"this and following" drops the changes from the split on', () => {
      const changed = {
        ...weekly,
        overrides: [
          { at: MON_26_OCT, patch: { title: 'Kept' } },
          { at: MON_9_NOV, patch: { title: 'Gone' } },
        ],
      };

      const plan = planDelete(openedOn(changed, MON_2_NOV), 'following', () => changed);

      expect(plan.saves[0]?.overrides).toEqual([{ at: MON_26_OCT, patch: { title: 'Kept' } }]);
    });

    it('"this and following" ends the series before it', () => {
      const plan = planDelete(openedOn(weekly, MON_2_NOV), 'following', () => weekly);

      expect(plan.removes).toEqual([]);
      expect(starts(applied([weekly], plan))).toEqual([MON_19_OCT_0900, MON_26_OCT]);
    });

    it('"this and following" from the first occurrence deletes the series', () => {
      const plan = planDelete(openedOn(weekly, MON_19_OCT_0900), 'following', () => weekly);

      expect(plan).toEqual({ saves: [], removes: ['standup'] });
    });

    it('"all events" deletes the series', () => {
      expect(planDelete(openedOn(weekly, MON_2_NOV), 'all', () => weekly)).toEqual({
        saves: [],
        removes: ['standup'],
      });
    });
  });
});
