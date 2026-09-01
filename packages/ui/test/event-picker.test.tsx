// @vitest-environment jsdom
/**
 * The sheet that appears when a touch could have meant more than one event.
 *
 * It exists because the alternative is a calendar that opens the wrong event and never says so.
 * These tests hold the two things that make it worth its own surface: it appears only when the
 * ambiguity is real, and every candidate is reachable and legible enough to tell apart.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { EventPicker } from '../src/calendar/EventPicker';
import type { GridEvent } from '../src/calendar/month-grid';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const MINUTE = 60_000;

function slot(id: string, title: string, fromMinute: number): GridEvent {
  return {
    id,
    title,
    startMs: SEP_10 + fromMinute * MINUTE,
    endMs: SEP_10 + (fromMinute + 15) * MINUTE,
    allDay: false,
    colour: '#10B981',
  };
}

const STANDUP = slot('a', 'Standup', 9 * 60);
const REVIEW = slot('b', 'Review', 9 * 60 + 15);

function open(events: GridEvent[]) {
  const props = {
    events,
    onSelect: vi.fn(),
    onDismiss: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
  };
  renderBoard(<EventPicker {...props} />);
  return props;
}

describe('when it appears', () => {
  it('stays away when the touch was not ambiguous', () => {
    open([STANDUP]);

    expect(screen.queryByRole('button', { name: /Standup/ })).toBeNull();
  });

  it('stays away when nothing was hit at all', () => {
    open([]);

    expect(screen.queryByText(/events here/)).toBeNull();
  });
});

describe('choosing', () => {
  it('offers every candidate with the time that tells them apart', () => {
    open([STANDUP, REVIEW]);

    expect(screen.getByText('2 events here')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Standup, 09:00 to 09:15' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Review, 09:15 to 09:30' })).toBeTruthy();
  });

  it('reports the one that was chosen, not the one nearest the touch', () => {
    const { onSelect } = open([STANDUP, REVIEW]);

    fireEvent.click(screen.getByRole('button', { name: /^Review/ }));
    expect(onSelect).toHaveBeenCalledWith(REVIEW);
  });

  it('can be left without choosing anything', () => {
    const { onDismiss, onSelect } = open([STANDUP, REVIEW]);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onDismiss).toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
