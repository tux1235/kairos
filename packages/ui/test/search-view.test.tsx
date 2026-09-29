// @vitest-environment jsdom
/**
 * The search surface (FR-7).
 *
 * The matching and the ordering are `search.test.ts`'s. What is this view's own is what it does
 * with a list it has already been handed: the two named groups, the two empty states that are
 * not the same state, and the row — which has to say enough to be chosen between without
 * becoming a card.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { SearchView } from '../src/calendar/SearchView';
import type { SearchableEvent } from '../src/calendar/search';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Local Zagreb midnight, 10 September 2026 (CEST). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 11:00 on the 10th. */
const NOW = SEP_10 + 11 * HOUR;

function event(overrides: Partial<SearchableEvent> & { id: string }): SearchableEvent {
  const startMs = overrides.startMs ?? SEP_10 + 14 * HOUR;
  return {
    title: 'Standup',
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    endMs: startMs + HOUR,
    ...overrides,
    startMs,
  };
}

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    query: 'standup',
    onQueryChange: vi.fn(),
    results: [] as readonly SearchableEvent[],
    now: NOW,
    timeZone: ZAGREB,
    locale: 'en-GB',
    onSelect: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<SearchView {...props} />);
  return props;
}

describe('before anything is typed', () => {
  it('names what is searched rather than showing the whole calendar', () => {
    open({ query: '', results: [event({ id: 'a' })] });

    expect(screen.getByText('Search titles, places, notes and tags.')).toBeTruthy();
    // The result it was handed is not drawn: an empty query is a prompt, not a filter.
    expect(screen.queryByRole('button', { name: /Standup/ })).toBeNull();
  });

  it('treats a query of only spaces as no query at all', () => {
    open({ query: '   ', results: [] });

    expect(screen.getByText('Search titles, places, notes and tags.')).toBeTruthy();
  });
});

describe('when nothing matches', () => {
  it('says so in the words that were typed, and what to do next', () => {
    open({ query: 'zzz', results: [] });

    expect(screen.getByText('Nothing matches “zzz”.')).toBeTruthy();
    expect(screen.getByText('Try one word, or part of one.')).toBeTruthy();
  });
});

describe('the two groups', () => {
  const results = [
    event({ id: 'soon', title: 'Standup', startMs: SEP_10 + 14 * HOUR }),
    event({ id: 'later', title: 'Standup', startMs: SEP_10 + DAY }),
    event({ id: 'done', title: 'Standup', startMs: SEP_10 - DAY }),
  ];

  it('names them, so a list that reverses direction halfway down does not read as broken', () => {
    open({ results });

    expect(screen.getByText('Upcoming')).toBeTruthy();
    expect(screen.getByText('Earlier')).toBeTruthy();
  });

  it('counts each one at the head of it', () => {
    open({ results });

    const upcoming = screen.getByText('Upcoming').parentElement;
    const earlier = screen.getByText('Earlier').parentElement;
    expect(upcoming?.textContent).toContain('2');
    expect(earlier?.textContent).toContain('1');
  });

  it('draws no head at all for a half with nothing in it', () => {
    open({ results: [results[2] as SearchableEvent] });

    expect(screen.queryByText('Upcoming')).toBeNull();
    expect(screen.getByText('Earlier')).toBeTruthy();
  });

  it('counts an event that is happening now as still to come', () => {
    open({
      results: [event({ id: 'running', startMs: NOW - HOUR, endMs: NOW + HOUR })],
    });

    expect(screen.getByText('Upcoming')).toBeTruthy();
    expect(screen.queryByText('Earlier')).toBeNull();
  });
});

describe('a result row', () => {
  it('names the event, its day, its time and its place for a screen reader', () => {
    open({
      results: [event({ id: 'a', title: 'Dentist', location: 'Ilica 5' })],
    });

    expect(
      screen.getByRole('button', { name: 'Dentist, Thu 10 Sept, 14:00, Ilica 5' }),
    ).toBeTruthy();
  });

  it('names its tags, and draws them beside the place (FR-13)', () => {
    open({
      results: [event({ id: 'a', title: 'Paper 2', location: 'Hall B', tags: ['Exam', 'Maths'] })],
    });

    expect(
      screen.getByRole('button', {
        name: 'Paper 2, Thu 10 Sept, 14:00, Hall B, tagged Exam, Maths',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Hall B · Exam, Maths')).toBeTruthy();
  });

  it('draws tags alone where there is no place', () => {
    open({ results: [event({ id: 'a', title: 'Paper 2', tags: ['Exam'] })] });

    expect(screen.getByText('Exam')).toBeTruthy();
  });

  it('leaves the place out of the name when there is none, rather than a hanging comma', () => {
    open({ results: [event({ id: 'a', title: 'Dentist' })] });

    expect(screen.getByRole('button', { name: 'Dentist, Thu 10 Sept, 14:00' })).toBeTruthy();
  });

  it('reads an all-day event as all-day instead of the midnight it starts at', () => {
    open({
      results: [event({ id: 'a', title: 'Holiday', allDay: true, startMs: SEP_10 })],
    });

    expect(screen.getByRole('button', { name: /Holiday, Thu 10 Sept, All-day/ })).toBeTruthy();
  });

  it('hands the event back when it is pressed', () => {
    const chosen = event({ id: 'a', title: 'Dentist' });
    const { onSelect } = open({ results: [chosen] });

    fireEvent.click(screen.getByRole('button', { name: /^Dentist/ }));
    expect(onSelect).toHaveBeenCalledWith(chosen);
  });
});

describe('the header', () => {
  it('reports what is typed without holding it', () => {
    const { onQueryChange } = open({ query: '' });

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'dent' } });
    expect(onQueryChange).toHaveBeenCalledWith('dent');
  });

  it('offers a way back to the board', () => {
    const { onDismiss } = open();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('carries the destination as a word, because a destination is never a glyph', () => {
    open();

    // The control that opens this screen is `Search` on the board; the way out of it is `Close`.
    // Neither is a glyph, and this is the assertion that keeps it that way.
    expect(screen.getByRole('button', { name: 'Close' }).textContent).toBe('Close');
  });
});
