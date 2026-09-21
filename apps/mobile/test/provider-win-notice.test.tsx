// @vitest-environment jsdom
/**
 * The sentence a provider win gets, and the slot it has to share (#165, #210, NFR-9, SSD §6.6).
 *
 * `provider-wins.test.ts` proves *whether* there is something to say, against a real SQLite.
 * What is here is the other half: the words, the one action, and what happens when a write
 * failure and a provider win are outstanding at the same time — there is one strip above the tab
 * bar, and two things wanting it is the case `notices.tsx` has always had to decide rather than
 * stack.
 *
 * The watermark round trip is here too, because AsyncStorage in this harness is
 * `localStorage` and only jsdom has one.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { ThemeProvider } from '@kairos/ui';
import { NoticeHost, NoticeProvider, useNotices } from '../src/notices';
import { SEEN_WINS_KEY, readSeenWins, writeSeenWins } from '../src/provider-wins';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

/** Drives the store the way `calendar-events.ts` does, so the host is exercised through its API. */
function Driver({ run }: { run: (store: ReturnType<typeof useNotices>) => void }) {
  const store = useNotices();
  useEffect(() => run(store), []);
  return null;
}

function show(run: (store: ReturnType<typeof useNotices>) => void) {
  render(
    <ThemeProvider>
      <NoticeProvider>
        <Driver run={run} />
        <NoticeHost />
      </NoticeProvider>
    </ThemeProvider>,
  );
}

/** A win as the store takes it, with a dismissal that records what it was asked to do. */
function win(count: number, title: string, acknowledge = () => undefined) {
  return { count, title, acknowledge };
}

describe('the provider-win notice', () => {
  it('says nothing when nothing has been overwritten', () => {
    show((store) => store.reportWins(null));
    expect(screen.queryByText(/replaced/)).toBeNull();
  });

  it('names the event, when a provider overwrote one', () => {
    show((store) => store.reportWins(win(1, 'Standup')));
    expect(
      screen.getByText('Your change to “Standup” was replaced by the provider’s version.'),
    ).toBeTruthy();
  });

  it('counts them, when a provider overwrote several', () => {
    show((store) => store.reportWins(win(3, 'Retro')));
    expect(
      screen.getByText('Your changes to 3 events were replaced by their providers’ versions.'),
    ).toBeTruthy();
  });

  /** An event can genuinely have no title — the editor allows it, and so does `0001_init.sql`. */
  it('does not print empty quotes for an event with no title', () => {
    show((store) => store.reportWins(win(1, '')));
    expect(
      screen.getByText('Your change to an event was replaced by the provider’s version.'),
    ).toBeTruthy();
  });

  /**
   * Nothing failed and nothing is at risk — the provider's copy is on the board, which is what
   * SSD §6.6 says should happen. Danger ink here would teach the reader that red means "look",
   * and then be wrong most of the times they looked. `Notice`'s own `quiet` is exactly this
   * case: a thing that worked and might not have been wanted.
   */
  it('is stated, not alarmed', () => {
    show((store) => store.reportWins(win(1, 'Standup')));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  /**
   * There is nothing to retry: the provider's version is already the event, and re-sending the
   * local one would be a new edit rather than a repair. The one thing the reader can do is say
   * they have read it — the same action a discarded upload offers, for the same reason.
   */
  it('is dismissed by the reader, and marks the wins read', () => {
    let acknowledged = false;
    show((store) => store.reportWins(win(1, 'Standup', () => void (acknowledged = true))));

    fireEvent.click(screen.getByText('Dismiss'));

    expect(acknowledged).toBe(true);
    expect(screen.queryByText(/replaced/)).toBeNull();
  });

  /**
   * One slot, and the costlier sentence has it. A calendar that did not reach the disk is at
   * risk *now*; a provider win is already settled and is not going anywhere — the row outlives
   * the request by design (ADR-012), so it is still there to state when the failure clears.
   */
  it('waits behind a write that did not land', () => {
    show((store) => {
      store.reportWins(win(1, 'Standup'));
      store.report('events');
    });

    expect(screen.getByText('Your calendar could not be saved to this device.')).toBeTruthy();
    expect(screen.queryByText(/replaced/)).toBeNull();
  });

  it('is stated once the failure clears', () => {
    show((store) => {
      store.reportWins(win(1, 'Standup'));
      store.report('events');
      store.clear('events');
    });

    expect(
      screen.getByText('Your change to “Standup” was replaced by the provider’s version.'),
    ).toBeTruthy();
  });

  /**
   * The other way round from the failure. `say` is for something the reader *just caused* — a
   * sign-in, a connected account — and a win is something that happened to them while they were
   * not looking, which is the one of the two they cannot find out any other way.
   */
  it('outranks a sentence about something that worked', () => {
    show((store) => {
      store.say('Google connected. Its calendars will appear shortly.');
      store.reportWins(win(1, 'Standup'));
    });

    expect(
      screen.getByText('Your change to “Standup” was replaced by the provider’s version.'),
    ).toBeTruthy();
  });
});

describe('the watermark', () => {
  it('is null on a device that has never had one', async () => {
    expect(await readSeenWins()).toBeNull();
  });

  it('round-trips the instant it was given', async () => {
    const ms = Date.parse('2026-09-21T08:00:00.000Z');
    expect(await writeSeenWins(ms)).toBe(true);
    expect(await readSeenWins()).toBe(ms);
  });

  /** A hand-edited or half-written value takes a fresh baseline rather than states every win. */
  it('reads an unusable value as never having had one', async () => {
    localStorage.setItem(SEEN_WINS_KEY, 'whenever');
    expect(await readSeenWins()).toBeNull();
  });
});
