// @vitest-environment jsdom
/**
 * The invitee plane's rows (FR-8, #308), on the one point jsdom can see that Android can't live
 * without: **choosing someone updates the rows in place rather than moving one.**
 *
 * Choosing a person lists them first, and when each row was keyed by its address React moved that
 * row's native view to the top in the same commit that gave it the loaded member's wash. On Android
 * (RN 0.86, #308's device check) that crashed the app outright — `IllegalArgumentException` from
 * `LinearGradient.nativeCreate` in `BackgroundImageDrawable`. `TagList`, whose rows never move, draws
 * the same wash fine. Rows keyed by position stay where they are and only change what they say.
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { InviteeList } from '../src/calendar/InviteeList';
import type { Invitee } from '../src/calendar/invitees';
import { ThemeProvider } from '../src/theme';
import { renderBoard } from './board';

afterEach(cleanup);

const KNOWN = ['ana@example.com', 'ben@example.com'];

function list(value: Invitee[]) {
  return <InviteeList label="Invitees" value={value} known={KNOWN} onChange={() => {}} />;
}

it('keeps its rows where they are when someone further down is chosen', () => {
  const { rerender } = renderBoard(list([]));
  const before = screen.getAllByRole('checkbox');

  rerender(
    <ThemeProvider initial="light" systemScheme="light">
      {list([{ email: 'ben@example.com', rsvp: 'needs_action' }])}
    </ThemeProvider>,
  );
  const after = screen.getAllByRole('checkbox');

  expect(after.map((node) => node.getAttribute('aria-label'))).toEqual([
    'Invitees, ben@example.com, awaiting',
    'Invitees, ana@example.com',
  ]);
  expect(after[0]).toBe(before[0]);
  expect(after[1]).toBe(before[1]);
});
