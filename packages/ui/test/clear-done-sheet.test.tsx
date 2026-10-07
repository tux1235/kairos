// @vitest-environment jsdom
/**
 * The confirmation in front of clearing the Tasks tab's Done group (#535).
 *
 * Nothing goes without a second, explicit press that names how many. The wiring to the store is
 * `apps/mobile/test/tasks-screen.test.tsx`'s.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { ClearDoneSheet } from '../src/calendar/ClearDoneSheet';
import type { ClearDoneSheetProps } from '../src/calendar/ClearDoneSheet';

afterEach(cleanup);

function renderSheet(overrides: Partial<ClearDoneSheetProps> = {}) {
  const props: ClearDoneSheetProps = {
    visible: true,
    count: 3,
    onConfirm: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<ClearDoneSheet {...props} />);
  return props;
}

describe('ClearDoneSheet', () => {
  it('names how many done tasks the press deletes, and says one task, not one tasks', () => {
    renderSheet();
    expect(screen.getByRole('button', { name: 'Delete 3 tasks' })).toBeTruthy();
    cleanup();

    renderSheet({ count: 1 });
    expect(screen.getByRole('button', { name: 'Delete 1 task' })).toBeTruthy();
  });

  it('deletes only on that press, and Cancel deletes nothing', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete 3 tasks' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });
});
