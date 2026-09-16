// @vitest-environment jsdom
/**
 * The confirmation in front of clearing the whole calendar.
 *
 * It is the one action in the product that deletes everything at once, so what is asserted is
 * that nothing happens without a second, explicit press — and that the sheet says, before that
 * press, how many events go and where from. The wiring to the store is
 * `apps/mobile/test/settings-screen.test.tsx`'s.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { day, renderBoard, rgb } from './board';
import { ClearCalendarSheet } from '../src/components/ClearCalendarSheet';
import type { ClearCalendarSheetProps } from '../src/components/ClearCalendarSheet';

afterEach(cleanup);

function renderSheet(overrides: Partial<ClearCalendarSheetProps> = {}) {
  const props: ClearCalendarSheetProps = {
    visible: true,
    count: 46,
    reach: 'device',
    onConfirm: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<ClearCalendarSheet {...props} />);
  return props;
}

describe('ClearCalendarSheet', () => {
  it('names how many events the press deletes', () => {
    renderSheet();

    expect(screen.getByRole('button', { name: 'Delete 46 events' })).toBeTruthy();
  });

  it('says one event, not one events', () => {
    renderSheet({ count: 1 });

    expect(screen.getByRole('button', { name: 'Delete 1 event' })).toBeTruthy();
  });

  it('deletes only on that press, and Cancel deletes nothing', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete 46 events' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('is a ruled danger control, not a filled red plate', () => {
    renderSheet();

    const action = screen.getByRole('button', { name: 'Delete 46 events' });
    expect(getComputedStyle(action).borderTopColor).toBe(rgb(day.danger));
  });

  it.each([
    ['device', 'This deletes every event on this phone. It cannot be undone.'],
    ['browser', 'This deletes every event in this browser. It cannot be undone.'],
    [
      'account',
      'This deletes every event in your account, on every device signed in to it. It cannot be undone.',
    ],
    [
      'held',
      'This deletes every event on this phone now, and from the account the next time it signs in here. It cannot be undone.',
    ],
  ] as const)('says where the events go from, for a calendar that is %s', (reach, sentence) => {
    renderSheet({ reach });

    expect(screen.getByText(sentence)).toBeTruthy();
  });
});
