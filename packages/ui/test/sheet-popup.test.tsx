// @vitest-environment jsdom
/**
 * `Sheet`'s pop-up (#657): a picker or a question as a card in the middle of the screen, over the
 * sheet blurred by the app's `BackdropBlur` — or, with none registered, over the dimmed scrim.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { Sheet } from '../src/components/Sheet';
import { setBackdropBlur } from '../src/components/backdrop';
import type { BackdropBlur } from '../src/components/backdrop';
import { Text } from '../src/components/Text';
import { PickerPlane } from '../src/calendar/EventEditor';

afterEach(() => {
  cleanup();
  setBackdropBlur(null);
});

function sheet(plane: boolean, onPlaneClose = vi.fn(), onDismiss = vi.fn()) {
  renderBoard(
    <Sheet
      visible
      title="New event"
      onDismiss={onDismiss}
      plane={plane ? <Text>Start time</Text> : undefined}
      onPlaneClose={onPlaneClose}
    >
      <Text>The form</Text>
    </Sheet>,
  );
  return { onPlaneClose, onDismiss };
}

describe('Sheet', () => {
  it('is a dialog named by its title, which a screen reader says as it opens (#734)', () => {
    sheet(false);

    expect(screen.getByRole('dialog', { name: 'New event' })).toBeTruthy();
  });
});

describe('Sheet — the pop-up', () => {
  it('is a modal card over the form, which it hides from a screen reader', () => {
    sheet(true);

    const card = screen.getByTestId('sheet-plane');
    expect(card.getAttribute('aria-modal')).toBe('true');
    expect(card.textContent).toContain('Start time');
    expect(screen.getByTestId('sheet-content').contains(card)).toBe(false);
    expect(screen.getByTestId('sheet-root').getAttribute('aria-hidden')).toBe('true');
  });

  it('says its name when it opens, as the sheet says its own (#734)', () => {
    renderBoard(
      <Sheet
        visible
        title="New event"
        onDismiss={vi.fn()}
        plane={
          <PickerPlane title="Start time" onDone={vi.fn()}>
            <Text>The wheel</Text>
          </PickerPlane>
        }
      >
        <Text>The form</Text>
      </Sheet>,
    );

    expect(screen.getByTestId('sheet-plane')).toBe(
      screen.getByRole('dialog', { name: 'Start time' }),
    );
  });

  it('is not there, and hides nothing, until there is something to pop up', () => {
    sheet(false);

    expect(screen.queryByTestId('sheet-plane')).toBeNull();
    expect(screen.getByTestId('sheet-root').getAttribute('aria-hidden')).not.toBe('true');
  });

  it('closes itself, not the sheet, on a tap outside it', () => {
    const { onPlaneClose, onDismiss } = sheet(true);

    // The sheet's own scrim is behind the pop-up, so the one Close in reach is the pop-up's.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onPlaneClose).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('blurs the sheet with the app’s blur, pointed at the sheet, when one is registered', () => {
    const targets: { current: unknown }[] = [];
    const blur: BackdropBlur = {
      Target: (props) => <View {...props} />,
      View: ({ target }) => {
        targets.push(target);
        return <View testID="backdrop-blur" />;
      },
    };
    setBackdropBlur(blur);
    sheet(true);

    expect(screen.getByTestId('backdrop-blur')).toBeTruthy();
    expect(targets.at(-1)?.current).toBe(screen.getByTestId('sheet-root'));
  });

  it('stands on the scrim alone where there is no blur', () => {
    sheet(true);
    expect(screen.queryByTestId('backdrop-blur')).toBeNull();
  });
});
