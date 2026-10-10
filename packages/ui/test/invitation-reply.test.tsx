// @vitest-environment jsdom
/**
 * Replying to an invitation from the event sheet (#583, FR-8; shaped through Impeccable with the
 * owner, 2026-10-10): a Your reply strip under the time, Accept · Maybe · Decline, and on Outlook
 * alone a new time proposed from the free times. A reply that didn't go says why (NFR-9).
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { EventEditor } from '../src/calendar/EventEditor';
import { draftFromEvent } from '../src/calendar/event-draft';
import type { Invitation } from '../src/calendar/invitees';

afterEach(cleanup);

const ZAGREB = 'Europe/Zagreb';
/** Thursday 15 October 2026, 10:00–11:00 in Zagreb. */
const START = Date.UTC(2026, 9, 15, 8);
const HOUR = 3_600_000;

const meeting = () =>
  draftFromEvent(
    {
      id: 'e1',
      title: 'Design review',
      startMs: START,
      endMs: START + HOUR,
      allDay: false,
      colour: '#3B82F6',
    },
    ZAGREB,
  );

/** Thursday 13:00, free until 15:00. */
const FREE = [{ startMs: START + 3 * HOUR, endMs: START + 5 * HOUR }];

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    draft: meeting(),
    onChange: vi.fn(),
    onSave: vi.fn(),
    onDismiss: vi.fn(),
    onReply: vi.fn(),
    timeZone: ZAGREB,
    locale: 'en-GB',
    freeSlots: FREE,
    reply: { email: 'maya@gmail.com', rsvp: 'needs_action', canPropose: false } as Invitation,
    ...overrides,
  };
  renderBoard(<EventEditor {...props} />);
  return props;
}

const answers = () => within(screen.getByRole('tablist', { name: 'Your reply' }));

describe('the Your reply strip', () => {
  it('offers the three answers on an invitation, none chosen while it awaits one', () => {
    open();
    const tabs = answers().getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Accept', 'Maybe', 'Decline']);
    expect(tabs.every((tab) => tab.getAttribute('aria-selected') === 'false')).toBe(true);
  });

  it('shows the answer given', () => {
    open({ reply: { email: 'maya@gmail.com', rsvp: 'tentative', canPropose: false } });
    expect(answers().getByRole('tab', { name: 'Maybe' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('sends an answer the moment it is pressed', () => {
    const props = open();
    fireEvent.click(answers().getByRole('tab', { name: 'Decline' }));
    expect(props.onReply).toHaveBeenCalledWith('declined');
  });

  it('is not there on an event that isn’t an invitation', () => {
    open({ reply: undefined });
    expect(screen.queryByRole('tablist', { name: 'Your reply' })).toBeNull();
  });

  it('says why the last reply didn’t go', () => {
    open({
      reply: {
        email: 'maya@gmail.com',
        rsvp: 'accepted',
        canPropose: false,
        error: 'Outlook refused the reply.',
      },
    });
    expect(screen.getByText('Outlook refused the reply.')).toBeTruthy();
  });

  it('offers no Find a time: somebody else’s meeting isn’t this person’s to move', () => {
    open();
    expect(screen.queryByRole('button', { name: /^Find a time/ })).toBeNull();
  });
});

describe('proposing a new time', () => {
  const outlook = { email: 'maya@outlook.com', rsvp: 'needs_action', canPropose: true };

  it('is offered only where the provider takes one', () => {
    open();
    expect(screen.queryByRole('button', { name: /^Propose a new time/ })).toBeNull();
  });

  it('opens the free times, and sends the one chosen as Maybe, keeping the length', () => {
    const props = open({ reply: outlook });
    fireEvent.click(screen.getByRole('button', { name: /^Propose a new time/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Propose a new time, Thu 15 Oct 13:00/ }));
    expect(props.onReply).toHaveBeenCalledWith('tentative', {
      startMs: START + 3 * HOUR,
      endMs: START + 4 * HOUR,
    });
  });

  it('says the time it proposed', () => {
    open({
      reply: {
        ...outlook,
        rsvp: 'tentative',
        proposed: { startMs: START + 3 * HOUR, endMs: START + 4 * HOUR },
      },
    });
    expect(screen.getByText('You proposed Thu 15 Oct 13:00–14:00')).toBeTruthy();
  });

  it('opens on the free times when the radar asked for a new time', () => {
    open({ reply: outlook, proposeOnOpen: true });
    expect(
      screen.getByRole('button', { name: /^Propose a new time, Thu 15 Oct 13:00/ }),
    ).toBeTruthy();
  });
});
