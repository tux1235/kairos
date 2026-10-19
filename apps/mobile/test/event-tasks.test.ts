/**
 * An event's tasks (#467, ADR-022): when one is due, where the editor's tasks belong once the
 * event is saved, and what a delete leaves behind.
 *
 * The question that goes wrong is *which occurrence*: a task is keyed by its occurrence's original
 * start, so a moved occurrence keeps it, a whole series moved renames every key, and the week
 * after the clocks change is an hour away from naive arithmetic. Asserted here rather than read
 * off a screen.
 */
import { describe, expect, it } from 'vitest';
import type { EventDraft, EventTaskDraft } from '@kairos/ui';
import {
  carriedBySave,
  editorTasks,
  leftByDelete,
  linkAfterSave,
  linkUnchanged,
  occurrenceTasks,
  resolveTasks,
  standaloneTasks,
  taskChanges,
  withTasks,
} from '../src/event-tasks';
import { applyPlan, openEvent, planSave } from '../src/occurrences';
import type { OpenedEvent } from '../src/occurrences';
import type { StoredEvent } from '../src/calendar-store';
import type { StoredTask } from '../src/task-store';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Tuesday 20 October 2026, 14:00 in Zagreb (CEST, +2). The clocks go back on Sunday the 25th. */
const TUE_20_OCT_1400 = Date.UTC(2026, 9, 20, 12);
/** The next Tuesday, 14:00 in Zagreb, which is CET (+1) by then. */
const TUE_27_OCT_1400 = Date.UTC(2026, 9, 27, 13);

function event(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'lab',
    title: 'Chemistry lab',
    startMs: TUE_20_OCT_1400,
    endMs: TUE_20_OCT_1400 + 2 * HOUR,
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

/** A task linked to `eventId`'s occurrence at `at`, as the store keeps it. */
function linked(id: string, at: number, overrides: Partial<StoredTask> = {}): StoredTask {
  return {
    id,
    title: 'Bring lab coat',
    dueMs: at,
    allDay: false,
    done: false,
    eventId: 'lab',
    occurrenceStartMs: at,
    ...overrides,
  };
}

describe('when an event’s task is due', () => {
  it('is due when its event starts, and moves with it, whatever its key says', () => {
    // The server keeps the key equal to the start; a move made here reaches it later.
    const moved = event({ startMs: TUE_20_OCT_1400 + HOUR });
    const [task] = resolveTasks([linked('t', TUE_20_OCT_1400)], [moved], ZAGREB);
    expect(task).toMatchObject({ dueMs: TUE_20_OCT_1400 + HOUR, eventTitle: 'Chemistry lab' });
  });

  it('is due on its own week of a repeating event, at that week’s wall-clock time', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });
    const [task] = resolveTasks([linked('t', TUE_27_OCT_1400)], [weekly], ZAGREB);
    expect(task?.dueMs).toBe(TUE_27_OCT_1400);
  });

  it('follows its occurrence when that one week was moved', () => {
    const weekly = event({
      rrule: 'FREQ=WEEKLY',
      overrides: [{ at: TUE_27_OCT_1400, patch: { startMs: TUE_27_OCT_1400 + DAY } }],
    });
    const [task] = resolveTasks([linked('t', TUE_27_OCT_1400)], [weekly], ZAGREB);
    expect(task?.dueMs).toBe(TUE_27_OCT_1400 + DAY);
  });

  it('is due on the date of an all-day event, as a date', () => {
    const allDay = event({
      allDay: true,
      startMs: Date.UTC(2026, 9, 19, 22),
      endMs: Date.UTC(2026, 9, 20, 22),
    });
    const [task] = resolveTasks([linked('t', allDay.startMs)], [allDay], ZAGREB);
    expect(task).toMatchObject({ dueMs: allDay.startMs, allDay: true });
  });

  it('is left standalone at its original start when its occurrence cannot be found', () => {
    const cancelled = event({ rrule: 'FREQ=WEEKLY', exdates: [TUE_27_OCT_1400] });
    const stored = linked('t', TUE_27_OCT_1400);
    expect(resolveTasks([stored], [cancelled], ZAGREB)).toEqual([stored]);
    expect(resolveTasks([stored], [], ZAGREB)).toEqual([stored]);
  });

  it('names an untitled event', () => {
    const [task] = resolveTasks([linked('t', TUE_20_OCT_1400)], [event({ title: ' ' })], ZAGREB);
    expect(task?.eventTitle).toBe('Untitled');
  });
});

describe('the tasks the editor opens with', () => {
  const tasks = [
    linked('this-week', TUE_20_OCT_1400),
    linked('next-week', TUE_27_OCT_1400),
    { id: 'other', title: 'Lab report', dueMs: null, allDay: false, done: false },
  ];

  it('are the opened occurrence’s own, for a repeating event', () => {
    const ids = occurrenceTasks(tasks, 'lab', TUE_27_OCT_1400).map((it) => it.id);
    expect(ids).toEqual(['next-week']);
  });

  it('are all of an event’s, when it does not repeat', () => {
    expect(occurrenceTasks(tasks, 'lab', null).map((it) => it.id)).toEqual([
      'this-week',
      'next-week',
    ]);
  });
});

/** The board's save: the plan carried out against a store that hands back what it saved. */
function carry(opened: OpenedEvent, scope: 'this' | 'following' | 'all', stored: StoredEvent[]) {
  const find = (id: string) => stored.find((it) => it.id === id);
  const series = opened.draft.id === null ? null : (find(opened.draft.id) ?? null);
  const saved = applyPlan(
    {
      save: (draft: EventDraft) =>
        event({ ...draft, id: draft.id ?? 'new', calendarId: draft.calendarId ?? undefined }),
      remove: () => undefined,
    },
    planSave(opened, scope, find, ZAGREB),
  );
  return { series, saved };
}

function save(opened: OpenedEvent, scope: 'this' | 'following' | 'all', stored: StoredEvent[]) {
  const { series, saved } = carry(opened, scope, stored);
  return linkAfterSave(opened, scope, series, saved);
}

describe('where the editor’s tasks belong once the event is saved', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY' });
  const nextWeek = openEvent(
    {
      ...weekly,
      id: `lab@${TUE_27_OCT_1400}`,
      startMs: TUE_27_OCT_1400,
      endMs: TUE_27_OCT_1400 + 2 * HOUR,
    },
    (id) => (id === 'lab' ? weekly : undefined),
  );

  it('belongs to a new event at its start', () => {
    const fresh = { draft: { ...nextWeek.draft, id: null, rrule: null }, occurrenceStartMs: null };
    expect(save(fresh, 'all', [])).toEqual({ eventId: 'new', occurrenceStartMs: TUE_27_OCT_1400 });
  });

  it('keeps an occurrence’s original start when only that one is moved', () => {
    const moved = {
      ...nextWeek,
      draft: {
        ...nextWeek.draft,
        startMs: TUE_27_OCT_1400 + HOUR,
        endMs: TUE_27_OCT_1400 + 3 * HOUR,
      },
    };
    expect(save(moved, 'this', [weekly])).toEqual({
      eventId: 'lab',
      occurrenceStartMs: TUE_27_OCT_1400,
    });
  });

  it('moves the key by what the series moved by, when all of it is moved', () => {
    const moved = {
      ...nextWeek,
      draft: {
        ...nextWeek.draft,
        startMs: TUE_27_OCT_1400 + HOUR,
        endMs: TUE_27_OCT_1400 + 3 * HOUR,
      },
    };
    expect(save(moved, 'all', [weekly])).toEqual({
      eventId: 'lab',
      occurrenceStartMs: TUE_27_OCT_1400 + HOUR,
    });
  });

  it('is the first occurrence of the new series, for this and following', () => {
    const moved = {
      ...nextWeek,
      draft: {
        ...nextWeek.draft,
        startMs: TUE_27_OCT_1400 + HOUR,
        endMs: TUE_27_OCT_1400 + 3 * HOUR,
      },
    };
    expect(save(moved, 'following', [weekly])).toEqual({
      eventId: 'new',
      occurrenceStartMs: TUE_27_OCT_1400 + HOUR,
    });
  });

  it('is the event’s start once it stops repeating', () => {
    const once = { ...nextWeek, draft: { ...nextWeek.draft, rrule: null } };
    expect(save(once, 'all', [weekly])).toEqual({
      eventId: 'lab',
      occurrenceStartMs: TUE_27_OCT_1400,
    });
  });
});

describe('what the editor’s Save writes', () => {
  const link = { eventId: 'lab', occurrenceStartMs: TUE_27_OCT_1400 };
  const before = [
    linked('coat', TUE_27_OCT_1400),
    linked('goggles', TUE_27_OCT_1400, { title: 'Goggles' }),
  ];
  let next = 0;
  const newId = () => `id-${++next}`;

  it('adds the new ones on the occurrence, ticks and removes the rest, and leaves the others', () => {
    const edited: EventTaskDraft[] = [
      { id: 'coat', title: 'Bring lab coat', done: true },
      { id: null, title: 'Print worksheet', done: false },
    ];
    expect(taskChanges(before, edited, link, newId)).toEqual({
      put: [
        {
          id: 'id-1',
          title: 'Print worksheet',
          dueMs: TUE_27_OCT_1400,
          allDay: false,
          done: false,
          eventId: 'lab',
          occurrenceStartMs: TUE_27_OCT_1400,
        },
      ],
      done: [{ id: 'coat', done: true }],
      remove: ['goggles'],
    });
  });

  it('writes nothing for tasks left as they were', () => {
    expect(taskChanges(before, editorTasks(before), link, newId)).toEqual({
      put: [],
      done: [],
      remove: [],
    });
  });

  it('moves the existing ones with their occurrence', () => {
    const moved = { eventId: 'lab', occurrenceStartMs: TUE_27_OCT_1400 + HOUR };
    const changes = taskChanges(before, editorTasks(before), moved, newId);
    expect(changes.put.map((it) => [it.id, it.occurrenceStartMs])).toEqual([
      ['coat', TUE_27_OCT_1400 + HOUR],
      ['goggles', TUE_27_OCT_1400 + HOUR],
    ]);
  });
});

describe('what a delete leaves behind', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY' });
  const tasks = resolveTasks(
    [
      linked('this-week', TUE_20_OCT_1400),
      linked('next-week', TUE_27_OCT_1400, { done: true }),
      { id: 'other', title: 'Lab report', dueMs: null, allDay: false, done: false },
    ],
    [weekly],
    ZAGREB,
  );
  const opened: OpenedEvent = {
    draft: { ...openEvent(weekly, () => weekly).draft },
    occurrenceStartMs: TUE_27_OCT_1400,
  };

  it('leaves the deleted occurrence’s tasks standalone, due when it was, ticks kept', () => {
    expect(leftByDelete(tasks, opened, 'this')).toEqual([
      {
        id: 'next-week',
        title: 'Bring lab coat',
        dueMs: TUE_27_OCT_1400,
        allDay: false,
        done: true,
      },
    ]);
  });

  it('keeps a task’s notes when its occurrence goes (#762)', () => {
    const noted = resolveTasks(
      [linked('next-week', TUE_27_OCT_1400, { notes: 'Goggles\nLab coat' })],
      [weekly],
      ZAGREB,
    );
    expect(leftByDelete(noted, opened, 'this')[0]?.notes).toBe('Goggles\nLab coat');
  });

  it('leaves every occurrence’s tasks when the whole event goes', () => {
    expect(leftByDelete(tasks, opened, 'all').map((it) => it.id)).toEqual([
      'this-week',
      'next-week',
    ]);
  });

  it('leaves this and later occurrences’ tasks for this and following', () => {
    expect(leftByDelete(tasks, opened, 'following').map((it) => it.id)).toEqual(['next-week']);
  });

  it('leaves nothing for an event never saved', () => {
    const fresh = { draft: { ...opened.draft, id: null }, occurrenceStartMs: null };
    expect(leftByDelete(tasks, fresh, 'all')).toEqual([]);
  });
});

describe('the series’ other tasks, on a save from one occurrence', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY' });
  const TUE_3_NOV_1400 = TUE_27_OCT_1400 + 7 * DAY;
  const opened = openEvent(
    {
      ...weekly,
      id: `lab@${TUE_27_OCT_1400}`,
      startMs: TUE_27_OCT_1400,
      endMs: TUE_27_OCT_1400 + 2 * HOUR,
    },
    (id) => (id === 'lab' ? weekly : undefined),
  );
  const later = {
    ...opened,
    draft: { ...opened.draft, startMs: TUE_27_OCT_1400 + HOUR, endMs: TUE_27_OCT_1400 + 3 * HOUR },
  };
  const tasks = [
    linked('first', TUE_20_OCT_1400),
    linked('opened', TUE_27_OCT_1400),
    linked('next', TUE_3_NOV_1400),
  ];
  const skip = new Set(['opened']);
  const moved = (scope: 'this' | 'following' | 'all') => {
    const { series, saved } = carry(later, scope, [weekly]);
    return carriedBySave(tasks, later, scope, series, saved, skip).map((it) => [
      it.id,
      it.eventId,
      it.occurrenceStartMs,
    ]);
  };

  it('moves every week’s tasks with the series, for all events', () => {
    expect(moved('all')).toEqual([
      ['first', 'lab', TUE_20_OCT_1400 + HOUR],
      ['next', 'lab', TUE_3_NOV_1400 + HOUR],
    ]);
  });

  it('gives the later weeks’ tasks to the new series, for this and following', () => {
    expect(moved('following')).toEqual([['next', 'new', TUE_3_NOV_1400 + HOUR]]);
  });

  it('moves nothing for this event alone', () => {
    expect(moved('this')).toEqual([]);
  });
});

describe('a save that changed only the tasks', () => {
  it('keeps them on the occurrence where it is, without saving the event', () => {
    const weekly = event({ rrule: 'FREQ=WEEKLY' });
    expect(
      linkUnchanged({
        draft: openEvent(weekly, () => weekly).draft,
        occurrenceStartMs: TUE_27_OCT_1400,
      }),
    ).toEqual({
      eventId: 'lab',
      occurrenceStartMs: TUE_27_OCT_1400,
    });
    expect(
      linkUnchanged({ draft: openEvent(event(), () => event()).draft, occurrenceStartMs: null }),
    ).toEqual({
      eventId: 'lab',
      occurrenceStartMs: TUE_20_OCT_1400,
    });
  });
});

describe('an event’s tasks on the board', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY' });
  const resolved = resolveTasks(
    [
      linked('this-week', TUE_20_OCT_1400),
      linked('next-week', TUE_27_OCT_1400),
      { id: 'other', title: 'Lab report', dueMs: null, allDay: false, done: false },
      // Its occurrence was cancelled, so it is drawn on its own.
      linked('gone', TUE_27_OCT_1400 + 7 * DAY),
    ],
    [{ ...weekly, exdates: [TUE_27_OCT_1400 + 7 * DAY] }],
    ZAGREB,
  );

  it('go inside their own occurrence and no other', () => {
    const drawn = withTasks(
      [
        { id: `lab@${TUE_20_OCT_1400}`, title: 'Chemistry lab' },
        { id: `lab@${TUE_27_OCT_1400}`, title: 'Chemistry lab' },
      ],
      resolved,
    );
    expect(
      drawn.map((it) => (it as { tasks?: StoredTask[] }).tasks?.map((task) => task.id)),
    ).toEqual([['this-week'], ['next-week']]);
  });

  it('go inside an event that does not repeat, by its own id', () => {
    const [drawn] = withTasks(
      [{ id: 'lab' }],
      resolveTasks([linked('t', TUE_20_OCT_1400)], [event()], ZAGREB),
    );
    expect((drawn as { tasks?: StoredTask[] }).tasks?.map((task) => task.id)).toEqual(['t']);
  });

  it('leave the day’s own list to the standalone ones and those whose occurrence is gone', () => {
    expect(standaloneTasks(resolved).map((it) => it.id)).toEqual(['other', 'gone']);
  });

  it('pass an event with none through as it is', () => {
    const plain = { id: 'standup' };
    expect(withTasks([plain], resolved)[0]).toBe(plain);
  });
});
