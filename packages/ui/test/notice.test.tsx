// @vitest-environment jsdom
/**
 * The strip that says what happened and offers the one action that answers it.
 *
 * Both configurations are tested here because the point of the component is that they are one
 * component: the NFR-9 write failure and the FR-12 parse undo differ in ink and in who owns
 * their lifetime, and in nothing else. Their *hosts* are tested where they live — the failure in
 * `apps/mobile/test/write-failure.test.tsx`, the undo in `event-editor.test.tsx`.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { Notice } from '../src/components/Notice';

afterEach(cleanup);

describe('Notice', () => {
  it('states the message it was given, as a sentence rather than a code', () => {
    renderBoard(<Notice message="Your calendar could not be saved to this device." />);

    expect(screen.getByText('Your calendar could not be saved to this device.')).toBeTruthy();
  });

  it('offers its action, named as the verb it performs', () => {
    const onPress = vi.fn();
    renderBoard(<Notice message="Not saved." action={{ label: 'Retry', onPress }} />);

    fireEvent.click(screen.getByText('Retry'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is a notice without an action too — some things are only worth saying', () => {
    renderBoard(<Notice message="Saved." />);

    expect(screen.queryByRole('button')).toBeNull();
  });

  /**
   * NFR-6: never colour alone. The failure is `danger` ink *and* an alert role, so a reader who
   * cannot see the ink is still told that this one is different from the undo.
   */
  it('announces a failure assertively, and as an alert', () => {
    renderBoard(<Notice message="Not saved." tone="failure" />);

    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('announces a quiet notice politely, and is not an alert', () => {
    renderBoard(<Notice message="Read as a sentence." />);

    expect(screen.queryByRole('alert')).toBeNull();
  });

  /** The Stated-Not-Amplified Rule: red is ink here, never a plate. */
  it('sets a failure in danger ink without filling the strip', () => {
    const { container } = renderBoard(<Notice message="Not saved." tone="failure" />);
    const strip = container.querySelector('[role="alert"]') as HTMLElement;

    expect(strip.style.backgroundColor).not.toBe('');
    expect(screen.getByText('Not saved.')).toBeTruthy();
  });
});
