// @vitest-environment jsdom
/**
 * `Sheet`'s `onClosed`: the sheet has left the screen, not merely been asked to (#297).
 *
 * iOS will not present a view controller from one that is already presenting, so the system's
 * share sheet opened while a sheet's modal is still up never appears. What waits for the sheet
 * to be gone needs a moment that means gone. iOS (and the web) report it through the modal's
 * own `onDismiss`; Android's `Modal` has none, and its sheet is gone once `visible` is false.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Platform } from 'react-native';
import { renderBoard } from './board';
import { Sheet } from '../src/components/Sheet';

const OS = Platform.OS;

afterEach(() => {
  cleanup();
  Object.defineProperty(Platform, 'OS', { value: OS, configurable: true, writable: true });
});

/** Closes the rendered sheet, the way a screen does: by setting `visible` to false. */
let close = () => {};

function Host({ initial, onClosed }: { initial: boolean; onClosed: () => void }) {
  const [visible, setVisible] = useState(initial);
  close = () => setVisible(false);
  return (
    <Sheet visible={visible} title="EXPORT CALENDAR" onDismiss={() => {}} onClosed={onClosed}>
      {null}
    </Sheet>
  );
}

function renderSheet(visible: boolean, onClosed: () => void) {
  renderBoard(<Host initial={visible} onClosed={onClosed} />);
}

describe('Sheet — onClosed', () => {
  it('fires once the sheet has gone, and not while it is up', async () => {
    let onScreenWhenClosed: boolean | null = null;
    const onClosed = vi.fn(() => {
      onScreenWhenClosed = screen.queryByText('EXPORT CALENDAR') !== null;
    });
    renderSheet(true, onClosed);
    expect(onClosed).not.toHaveBeenCalled();

    await act(async () => close());

    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(onScreenWhenClosed).toBe(false);
  });

  it('fires once on Android, whose Modal reports no dismissal of its own', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true, writable: true });
    const onClosed = vi.fn();
    renderSheet(true, onClosed);

    await act(async () => close());

    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('does not fire for a sheet that was never shown', async () => {
    const onClosed = vi.fn();
    renderSheet(false, onClosed);
    await act(async () => {});
    expect(onClosed).not.toHaveBeenCalled();
  });
});
