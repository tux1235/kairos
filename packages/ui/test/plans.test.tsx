// @vitest-environment jsdom
/**
 * The paywall's own parts (#717): the offer where a limit is met, as a sheet and as a pop-up in
 * a sheet, the words each limit says, and the plans list. The wiring is `apps/mobile`'s
 * (`plans-screen.test.tsx`).
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { DisplaySheet } from '../src/calendar/DisplaySheet';
import { OfferSheet, type OfferSheetProps } from '../src/plans/Offer';
import { PlanList } from '../src/plans/PlanList';
import {
  FREE_TIME_OFFER,
  RADAR_OFFER,
  accountsOffer,
  peopleOffer,
  planReading,
} from '../src/plans/plans';

afterEach(cleanup);

function renderOffer(overrides: Partial<OfferSheetProps> = {}) {
  const props: OfferSheetProps = {
    visible: true,
    offer: accountsOffer(2),
    onSeePlans: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<OfferSheet {...props} />);
  return props;
}

describe('the offers', () => {
  it('name the limit the server set, and the plan that lifts it', () => {
    expect(accountsOffer(2)).toEqual({
      title: 'More than 2 accounts',
      sentence: 'Free connects 2 calendar accounts. Personal connects as many as you have.',
    });
    expect(peopleOffer('free', 10).title).toBe('More than 10 people');
    expect(peopleOffer('free', 10).sentence).toMatch(/^Free schedules up to 10 people/);
    // Past Personal's own limit, the plan that lifts it is Organisation.
    expect(peopleOffer('personal', 25).sentence).toMatch(/^Personal schedules up to 25 people/);
    expect(peopleOffer('personal', 25).sentence).toMatch(/Organisation/);
  });

  it('say which plan a device feature comes with', () => {
    expect(FREE_TIME_OFFER.title).toBe('Free time is Personal');
    expect(RADAR_OFFER.title).toBe('The radar is Personal');
  });
});

describe('OfferSheet', () => {
  it('says what was met, and goes to the plans only on See plans', () => {
    const props = renderOffer();
    expect(screen.getByText('More than 2 accounts')).toBeTruthy();
    expect(screen.getByText(/Personal connects as many as you have/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onSeePlans).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'See plans' }));
    expect(props.onSeePlans).toHaveBeenCalledTimes(1);
  });

  it('draws nothing while closed', () => {
    renderOffer({ visible: false });
    expect(screen.queryByText('More than 2 accounts')).toBeNull();
  });
});

describe('DisplaySheet with free time locked', () => {
  function renderDisplay(freeTimeLocked: boolean) {
    const props = {
      onFreeTimeChange: vi.fn(),
      onSeePlans: vi.fn(),
    };
    renderBoard(
      <DisplaySheet
        visible
        overlays={[]}
        onToggleOverlay={vi.fn()}
        freeTime={false}
        onFreeTimeChange={props.onFreeTimeChange}
        freeTimeLocked={freeTimeLocked}
        onSeePlans={props.onSeePlans}
        density="compact"
        onDensityChange={vi.fn()}
        doneTasks="show"
        onDoneTasksChange={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    return props;
  }

  it('offers Personal on a pop-up in place of turning free time on', () => {
    const props = renderDisplay(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Free time' }));
    expect(props.onFreeTimeChange).not.toHaveBeenCalled();
    expect(screen.getByText(/finds a time for an event too/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'See plans' }));
    expect(props.onSeePlans).toHaveBeenCalledTimes(1);
  });

  it('closes the pop-up on Not now, with free time still off', () => {
    const props = renderDisplay(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Free time' }));
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/finds a time for an event too/)).toBeNull();
    expect(props.onFreeTimeChange).not.toHaveBeenCalled();
  });

  it('turns free time on as before when it isn’t locked', () => {
    const props = renderDisplay(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Free time' }));
    expect(props.onFreeTimeChange).toHaveBeenCalledWith(true);
  });
});

describe('PlanList', () => {
  it('lists Free, Personal and Organisation, and marks the caller’s', () => {
    renderBoard(<PlanList tier="personal" />);
    for (const name of ['Free', 'Personal', 'Organisation']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    expect(screen.getAllByText('Your plan')).toHaveLength(1);
    // §9.3, said where it is true for everyone.
    expect(screen.getByText(/Answering links, subscribing to feeds and exporting/)).toBeTruthy();
  });

  it('marks Personal for Lifetime and Organisation for Institution', () => {
    renderBoard(<PlanList tier="lifetime" />);
    expect(screen.getByLabelText('Personal, your plan')).toBeTruthy();
    cleanup();
    renderBoard(<PlanList tier="institution" />);
    expect(screen.getByLabelText('Organisation, your plan')).toBeTruthy();
  });
});

describe('planReading', () => {
  const zone = 'Europe/Zagreb';
  it('reads the plan, and when it renews or ends', () => {
    expect(
      planReading({ tier: 'free', renews_at: null, ends_at: null, group_id: null }, zone),
    ).toBe('Free');
    expect(
      planReading(
        { tier: 'personal', renews_at: '2026-11-03T09:00:00Z', ends_at: null, group_id: null },
        zone,
        'en-GB',
      ),
    ).toBe('Personal · renews 3 Nov');
    expect(
      planReading(
        { tier: 'personal', renews_at: null, ends_at: '2026-11-03T09:00:00Z', group_id: null },
        zone,
        'en-GB',
      ),
    ).toBe('Personal · ends 3 Nov');
    expect(
      planReading({ tier: 'organisation', renews_at: null, ends_at: null, group_id: 'g1' }, zone),
    ).toBe('Organisation · through a group');
  });
});
